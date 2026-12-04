import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("./supabase.js", () => ({ supabase: { from: mocks.from } }));
import { activeStatus, activeAway, isAwayNow, fmtStatusUntil, statusUntil, loadMyStatus, setMyStatus, loadMyAway, setMyAway, fetchFriendPresence, fetchFriendStatuses } from "./status.js";

function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 9, 12, 0, 0)); vi.stubGlobal("localStorage", memoryStorage()); mocks.from.mockReset(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("status expiry", () => {
  it("activeStatus drops expired, textless and malformed statuses", () => {
    const future = new Date(Date.now() + 60000).toISOString(), past = new Date(Date.now() - 1).toISOString();
    expect(activeStatus({ text: "Chai", until: future })).toMatchObject({ text: "Chai" });
    expect(activeStatus({ text: "Chai", until: past })).toBeNull();
    expect(activeStatus({ until: future })).toBeNull();
    expect(activeStatus({ text: "x" })).toBeNull();
    expect(activeStatus(null)).toBeNull();
  });
  it("statusUntil adds minutes or runs to local end-of-day", () => {
    expect(new Date(statusUntil(30)).getTime() - Date.now()).toBe(30 * 60000);
    const eod = new Date(statusUntil(null));
    expect([eod.getDate(), eod.getHours(), eod.getMinutes()]).toEqual([9, 23, 59]);
  });
  it("fmtStatusUntil renders 12-hour times incl. noon and midnight", () => {
    expect(fmtStatusUntil(new Date(2026, 10, 9, 0, 5).toISOString())).toBe("12:05 am");
    expect(fmtStatusUntil(new Date(2026, 10, 9, 12, 0).toISOString())).toBe("12:00 pm");
    expect(fmtStatusUntil(new Date(2026, 10, 9, 15, 7).toISOString())).toBe("3:07 pm");
  });
  it("loadMyStatus ignores expired or corrupt storage", () => {
    localStorage.setItem("pgp2.my-status", JSON.stringify({ text: "Old", until: new Date(Date.now() - 5).toISOString() }));
    expect(loadMyStatus()).toBeNull();
    localStorage.setItem("pgp2.my-status", "{bad");
    expect(loadMyStatus()).toBeNull();
  });
});

describe("away window", () => {
  it("is current through its last day and stale afterwards", () => {
    expect(activeAway({ from: "2026-11-08", to: "2026-11-09" })).not.toBeNull();
    expect(activeAway({ from: "2026-11-01", to: "2026-11-08" })).toBeNull();
    expect(activeAway({ from: "2026-11-01" })).toBeNull();
  });
  it("isAwayNow is false for a future window and true inside one", () => {
    expect(isAwayNow({ from: "2026-11-10", to: "2026-11-12" })).toBe(false);
    expect(isAwayNow({ from: "2026-11-09", to: "2026-11-12" })).toBe(true);
    expect(isAwayNow(null)).toBe(false);
  });
});

describe("persistence", () => {
  it("setMyStatus writes locally then merges _status into the profile blob, clearing removes it", async () => {
    const update = vi.fn(() => ({ eq: async () => ({}) }));
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ single: async () => ({ data: { courses: { SCA: "A", _status: { text: "old" } } } }) }) }), update });
    const status = { id: "chai", text: "Chai", emoji: "x", until: new Date(Date.now() + 60000).toISOString() };
    await setMyStatus("u1", status);
    expect(loadMyStatus()).toMatchObject({ text: "Chai" });
    expect(update).toHaveBeenLastCalledWith({ courses: { SCA: "A", _status: status } });
    await setMyStatus("u1", null);
    expect(loadMyStatus()).toBeNull();
    expect(update).toHaveBeenLastCalledWith({ courses: { SCA: "A" } });
  });
  it("skips the cloud when signed out or the profile row is missing", async () => {
    await setMyAway(null, { from: "2026-11-09", to: "2026-11-10" });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(loadMyAway()).toMatchObject({ to: "2026-11-10" });
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }), update: vi.fn() });
    await setMyAway("u1", null);
    expect(mocks.from.mock.results[0].value.update).not.toHaveBeenCalled();
  });
  it("cloud failures are swallowed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.from.mockImplementation(() => { throw new Error("down"); });
    await expect(setMyStatus("u1", { text: "x", until: new Date(Date.now() + 1000).toISOString() })).resolves.toBeUndefined();
  });
});

describe("friend presence fetches", () => {
  const rows = (data, error = null) => mocks.from.mockReturnValue({ select: () => ({ in: async () => ({ data, error }) }) });
  it("keeps only active statuses/away and omits empty friends", async () => {
    const future = new Date(Date.now() + 60000).toISOString(), past = new Date(Date.now() - 60000).toISOString();
    rows([
      { user_id: "a", status: { text: "Chai", until: future }, away: null },
      { user_id: "b", status: { text: "Old", until: past }, away: null },
      { user_id: "c", status: null, away: { from: "2026-11-09", to: "2026-11-11" } },
    ]);
    const map = await fetchFriendPresence(["a", "b", "c"]);
    expect(Object.keys(map)).toEqual(["a", "c"]);
    expect(map.c.away.to).toBe("2026-11-11");
  });
  it("returns {} for no ids, query errors and exceptions without querying", async () => {
    expect(await fetchFriendPresence([null])).toEqual({});
    expect(mocks.from).not.toHaveBeenCalled();
    rows(null, { message: "x" });
    expect(await fetchFriendStatuses(["a"])).toEqual({});
    mocks.from.mockImplementation(() => { throw new Error("x"); });
    expect(await fetchFriendStatuses(["a"])).toEqual({});
  });
});
