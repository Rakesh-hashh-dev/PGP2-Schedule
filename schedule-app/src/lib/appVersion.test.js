import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const rpc = vi.fn();
vi.mock("./supabase.js", () => ({ supabase: { rpc: (...args) => rpc(...args) } }));

let store;
let reportAppVersion;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T06:00:00Z"));
  vi.stubEnv("DEV", false);
  vi.stubGlobal("__APP_VERSION__", "1.0.0+aaaaaaa");
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
  });
  rpc.mockReset().mockResolvedValue({ error: null });
  ({ reportAppVersion } = await import("./appVersion.js"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// A fresh module stands in for a page reload: only localStorage survives.
async function reload() {
  vi.resetModules();
  ({ reportAppVersion } = await import("./appVersion.js"));
}

describe("reportAppVersion", () => {
  it("reports once per IST day, per version and per user", async () => {
    await reportAppVersion("u1");
    await reload();
    await reportAppVersion("u1");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("record_app_version", { p_version: "1.0.0+aaaaaaa" });

    await reportAppVersion("u2");
    expect(rpc).toHaveBeenCalledTimes(2);

    vi.stubGlobal("__APP_VERSION__", "1.0.1+bbbbbbb");
    await reportAppVersion("u1");
    expect(rpc).toHaveBeenCalledTimes(3);

    vi.setSystemTime(new Date("2026-12-24T18:31:00Z")); // 00:01 IST next day
    await reportAppVersion("u1");
    expect(rpc).toHaveBeenCalledTimes(4);
  });

  it("does not send twice while a report is in flight", async () => {
    await Promise.all([reportAppVersion("u1"), reportAppVersion("u1")]);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("retries after an error or a thrown request, without throwing", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "missing function" } });
    rpc.mockRejectedValueOnce(new Error("offline"));
    await expect(reportAppVersion("u1")).resolves.toBeUndefined();
    await expect(reportAppVersion("u1")).resolves.toBeUndefined();
    expect(store.size).toBe(0);
    await reportAppVersion("u1");
    await reportAppVersion("u1");
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("tolerates blocked storage", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    });
    await reportAppVersion("u1");
    await reportAppVersion("u1");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("stays quiet when signed out, in dev, on localhost and on previews", async () => {
    await reportAppVersion(null);
    for (const hostname of ["localhost", "127.0.0.1", "app-git-x.vercel.app"]) {
      vi.stubGlobal("location", { hostname });
      await reportAppVersion("u1");
    }
    vi.stubGlobal("location", { hostname: "pgp2.termflow.tech" });
    vi.stubEnv("DEV", true);
    await reportAppVersion("u1");
    expect(rpc).not.toHaveBeenCalled();
  });
});
