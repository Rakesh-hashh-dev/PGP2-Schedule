import { describe, it, expect, vi } from "vitest";
import { cleanupPushForSignOut, withPushCleanup } from "./signOutCleanup.js";

describe("signOutCleanup", () => {
  it("unsubscribes before signing out", async () => {
    const order = [];
    const out = withPushCleanup(async () => { order.push("signout"); }, { unsubscribe: async () => { order.push("unsub"); } });
    await out();
    expect(order).toEqual(["unsub", "signout"]);
  });
  it("still signs out when unsubscribe throws", async () => {
    const signOut = vi.fn();
    await withPushCleanup(signOut, { unsubscribe: async () => { throw new Error("x"); } })();
    expect(signOut).toHaveBeenCalled();
  });
  it("does not hang on a stuck unsubscribe", async () => {
    const ok = await cleanupPushForSignOut({ unsubscribe: () => new Promise(() => {}), timeoutMs: 20 });
    expect(ok).toBe(true);
  });
});
