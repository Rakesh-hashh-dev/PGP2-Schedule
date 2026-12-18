import { describe, it, expect } from "vitest";
import { enqueueMark, pendingMarks, pendingCount, flushQueue, overlayPending, queuedCount } from "./attendanceQueue.js";

function mem() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

describe("attendanceQueue", () => {
  it("keeps only the latest op per key", () => {
    const s = mem();
    enqueueMark("u", "k1", "present", s);
    enqueueMark("u", "k1", null, s);
    enqueueMark("u", "k2", "absent", s);
    expect(pendingMarks("u", s)).toEqual({ k1: null, k2: "absent" });
    expect(pendingCount("u", s)).toBe(2);
    expect(queuedCount(s)).toBe(2);
  });
  it("drops another user's leftovers", () => {
    const s = mem();
    enqueueMark("a", "k1", "present", s);
    enqueueMark("b", "k2", "absent", s);
    expect(pendingMarks("a", s)).toEqual({});
    expect(pendingMarks("b", s)).toEqual({ k2: "absent" });
  });
  it("clears on success, keeps on failure, is idempotent", async () => {
    const s = mem();
    enqueueMark("u", "k1", "present", s);
    expect(await flushQueue("u", async () => false, s)).toBe(false);
    expect(pendingCount("u", s)).toBe(1);
    const sent = [];
    expect(await flushQueue("u", async (_u, ops) => { sent.push(ops); return true; }, s)).toBe(true);
    expect(pendingCount("u", s)).toBe(0);
    expect(await flushQueue("u", async () => { throw new Error("no"); }, s)).toBe(true); // empty → nothing to send
    expect(sent).toHaveLength(1);
  });
  it("keeps ops changed during an in-flight flush", async () => {
    const s = mem();
    enqueueMark("u", "k1", "present", s);
    await flushQueue("u", async () => { enqueueMark("u", "k1", "absent", s); return true; }, s);
    expect(pendingMarks("u", s)).toEqual({ k1: "absent" });
  });
  it("swallows a throwing sender", async () => {
    const s = mem();
    enqueueMark("u", "k1", "present", s);
    expect(await flushQueue("u", async () => { throw new Error("net"); }, s)).toBe(false);
    expect(pendingCount("u", s)).toBe(1);
  });
  it("does not clear the new account’s identical mark when an old request completes", async () => {
    const storage = mem();
    let acknowledge;
    enqueueMark("old", "same-session", "present", storage);
    const sent = flushQueue("old", () => new Promise(resolve => { acknowledge = resolve; }), storage);
    enqueueMark("new", "same-session", "present", storage);
    acknowledge(true);
    await sent;
    expect(pendingMarks("new", storage)).toEqual({ "same-session": "present" });
  });
  it("overlays pending ops on remote", () => {
    expect(overlayPending({ a: "present", b: "absent" }, { a: null, c: "present" })).toEqual({ b: "absent", c: "present" });
  });
});
