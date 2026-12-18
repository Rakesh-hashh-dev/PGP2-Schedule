import { describe, expect, it } from "vitest";
import {
  FOCUS_DAILY_CAP, FOCUS_KEY, cancelFocus, completeFocus, fmtRemaining,
  focusStatus, loadFocus, saveFocus, startFocus,
} from "./focusTimer.js";
import { keyFor, XP } from "./pet.js";

const memory = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
const at = (iso) => new Date(iso);

describe("focus timer", () => {
  it("runs for 25 minutes and is done exactly at the end", () => {
    const t0 = at("2026-12-08T10:00:00");
    const s = startFocus(loadFocus(t0, memory()), t0);
    expect(focusStatus(s, at("2026-12-08T10:10:00"))).toMatchObject({ running: true, done: false, remainingMs: 15 * 60_000 });
    expect(focusStatus(s, at("2026-12-08T10:25:00"))).toMatchObject({ running: false, done: true });
  });

  it("does not complete early, and a cancelled session never pays", () => {
    const t0 = at("2026-12-08T10:00:00");
    const s = startFocus(loadFocus(t0, memory()), t0);
    expect(completeFocus(s, at("2026-12-08T10:24:59")).session).toBeNull();
    const cancelled = cancelFocus(s);
    expect(focusStatus(cancelled, at("2026-12-08T11:00:00")).done).toBe(false);
    expect(completeFocus(cancelled, at("2026-12-08T11:00:00")).session).toBeNull();
  });

  it("numbers sessions per day and stops paying after the daily cap", () => {
    let s = loadFocus(at("2026-12-08T09:00:00"), memory());
    const sessions = [];
    for (let i = 0; i < FOCUS_DAILY_CAP + 1; i++) {
      const start = at(`2026-12-08T${String(9 + i).padStart(2, "0")}:00:00`);
      s = startFocus(s, start);
      const r = completeFocus(s, new Date(start.getTime() + 25 * 60_000));
      s = r.state; sessions.push(r.session);
    }
    expect(sessions).toEqual([1, 2, 3, 4, null]);
    expect(s.completed).toBe(5);
  });

  it("credits a session that finished while the app was closed, and survives a reload", () => {
    const store = memory();
    const t0 = at("2026-12-08T10:00:00");
    saveFocus(startFocus(loadFocus(t0, store), t0), store);
    const reopened = loadFocus(at("2026-12-08T13:00:00"), store);
    const r = completeFocus(reopened, at("2026-12-08T13:00:00"));
    expect(r).toMatchObject({ day: "2026-12-08", session: 1 });
    expect(JSON.parse(store.m.get(FOCUS_KEY)).endAt).toBe(t0.getTime() + 25 * 60_000);
  });

  it("resets the counter on a new day but credits a cross-midnight session to the day it ended", () => {
    const store = memory();
    saveFocus({ endAt: null, startedAt: null, day: "2026-12-08", completed: 4 }, store);
    expect(loadFocus(at("2026-12-09T08:00:00"), store).completed).toBe(0);
    const t0 = at("2026-12-08T23:50:00");
    const s = startFocus({ endAt: null, startedAt: null, day: "2026-12-08", completed: 4 }, t0);
    const r = completeFocus(s, at("2026-12-09T00:20:00"));
    expect(r).toMatchObject({ day: "2026-12-09", session: 1 });
  });

  it("formats the countdown and maps to a guard-friendly pet ledger key", () => {
    expect(fmtRemaining(25 * 60_000)).toBe("25:00");
    expect(fmtRemaining(61_500)).toBe("01:02");
    expect(keyFor.focus("2026-12-08", 3)).toBe("focus:2026-12-08:3");
    expect(keyFor.focus("2026-12-08", 3)).toMatch(/^focus:\d{4}-\d{2}-\d{2}:[1-4]$/); // pet_ledger_guard rule
    expect(XP.focus * 3).toBeLessThanOrEqual(60); // guard cap at the 3x admin XP rate
  });

  it("treats corrupt storage as a fresh timer", () => {
    const store = memory();
    store.setItem(FOCUS_KEY, "{not json");
    expect(loadFocus(at("2026-12-08T10:00:00"), store)).toEqual({ endAt: null, startedAt: null, day: "2026-12-08", completed: 0 });
  });
});
