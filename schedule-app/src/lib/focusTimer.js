// Focus timer — a 25-minute study session that pays companion XP when it runs
// to the end. State lives in localStorage as an absolute end time, so the
// session survives tab switches, reloads and the phone sleeping; a session that
// finished while the app was closed is still credited on the next open.
//
// Shape: { endAt: number|null, startedAt: number|null, day: "YYYY-MM-DD", completed: number }
// `completed` counts finished sessions for `day` (resets on a new local day).

import { ymd } from "./datetime.js";

export const FOCUS_KEY = "pgp2.focus-timer";
export const FOCUS_MINUTES = 25;
/** Sessions per local day that pay XP (more are allowed, they just don't pay). */
export const FOCUS_DAILY_CAP = 4;

const empty = (now) => ({ endAt: null, startedAt: null, day: ymd(now), completed: 0 });

export function loadFocus(now = new Date(), storage = globalThis.localStorage) {
  try {
    const s = JSON.parse(storage?.getItem(FOCUS_KEY));
    if (s && typeof s === "object") {
      const out = {
        endAt: Number.isFinite(s.endAt) ? s.endAt : null,
        startedAt: Number.isFinite(s.startedAt) ? s.startedAt : null,
        day: typeof s.day === "string" ? s.day : ymd(now),
        completed: Number.isInteger(s.completed) && s.completed > 0 ? s.completed : 0,
      };
      // A new day resets the counter, but keeps a session still running across midnight.
      return out.day === ymd(now) ? out : { ...out, day: ymd(now), completed: 0 };
    }
  } catch { /* corrupt → fresh */ }
  return empty(now);
}

export function saveFocus(state, storage = globalThis.localStorage) {
  try { storage?.setItem(FOCUS_KEY, JSON.stringify(state)); } catch { /* quota / private mode */ }
}

export function startFocus(state, now = new Date(), minutes = FOCUS_MINUTES) {
  const t = now.getTime();
  return { ...state, startedAt: t, endAt: t + minutes * 60_000 };
}

export function cancelFocus(state) {
  return { ...state, startedAt: null, endAt: null };
}

/** { running, done, remainingMs } — `done` = the end time has passed and is unclaimed. */
export function focusStatus(state, now = new Date()) {
  if (!state?.endAt) return { running: false, done: false, remainingMs: 0 };
  const remainingMs = Math.max(0, state.endAt - now.getTime());
  return { running: remainingMs > 0, done: remainingMs === 0, remainingMs };
}

/**
 * Close a finished session. Returns the new state and, if it pays XP, the
 * 1-based session number for today (used in the pet ledger key), else null.
 * The session is credited to the day it ENDED on.
 */
export function completeFocus(state, now = new Date()) {
  if (!focusStatus(state, now).done) return { state, session: null };
  const day = ymd(new Date(state.endAt));
  const completed = (state.day === day ? state.completed : 0) + 1;
  const next = { endAt: null, startedAt: null, day, completed };
  return { state: next, day, session: completed <= FOCUS_DAILY_CAP ? completed : null };
}

export function fmtRemaining(ms) {
  const total = Math.ceil(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
