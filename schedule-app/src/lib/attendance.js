import { supabase } from "./supabase.js";
import { isExamSession, sessionKey } from "./attendanceSession.js";
import { enqueueMark, flushQueue, pendingMarks, overlayPending } from "./attendanceQueue.js";

const KEY = "pgp2.attendance";

export { sessionKey, isExamSession };

/**
 * Skip-budget math for one course — single source of truth shared by the
 * Attendance panel and the Timeline "what if I skip" hint.
 * Skip allowance is credit-based: 1.5-credit courses get 2 skips, 3-credit
 * courses get 4. Other credit values fall back to the percentage rule (80%
 * minimum attendance, 90% for zero-credit courses) over ALL scheduled
 * sessions; pct is computed over marked sessions only.
 */
const SKIPS_BY_CREDIT = { 1.5: 2, 3: 4 };

export function attendanceCourseSessions(allClasses, code, section) {
  return allClasses.filter(c => c.type === "class" && !isExamSession(c) && c.code === code
    && (c.section === "Single" || c.section === "All" || c.section === section));
}

export function courseSkipStats(allClasses, code, section, attendance, { zeroCredit = false, credits = null } = {}) {
  const sessions = attendanceCourseSessions(allClasses, code, section);
  const totalScheduled = sessions.length;
  let present = 0, absent = 0;
  sessions.forEach((s) => {
    const st = attendance[sessionKey(s)];
    if (st === "present") present++;
    else if (st === "absent") absent++;
  });
  const cr = credits == null || credits === "" ? null : parseFloat(credits);
  const fixedSkips = cr != null && !Number.isNaN(cr) ? SKIPS_BY_CREDIT[cr] : undefined;
  let totalAllowedSkips;
  if (fixedSkips !== undefined) {
    totalAllowedSkips = Math.min(fixedSkips, totalScheduled);
  } else {
    const minPct = zeroCredit || cr === 0 ? 0.90 : 0.80;
    const minAttend = Math.ceil(totalScheduled * minPct);
    totalAllowedSkips = Math.max(0, totalScheduled - minAttend);
  }
  const skipsRemaining = Math.max(0, totalAllowedSkips - absent);
  const penaltyHit = absent > totalAllowedSkips;
  const marked = present + absent;
  const pct = marked > 0 ? Math.round((present / marked) * 100) : null;
  // Projection if one more session is marked absent
  const pctIfSkip = Math.round((present / (marked + 1)) * 100);
  return { totalScheduled, totalAllowedSkips, skipsRemaining, penaltyHit, present, absent, pct, pctIfSkip };
}

export function loadAttendance() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

export function saveAttendance(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
}

// Sends queued ops (key → status | null) to the cloud. Resolves true only if
// every write was confirmed (supabase-js returns { error } instead of throwing).
async function sendOps(userId, ops) {
  const upserts = [];
  const deletes = [];
  for (const [session_key, status] of Object.entries(ops)) {
    if (status === null) deletes.push(session_key);
    else upserts.push({ user_id: userId, session_key, status });
  }
  if (upserts.length) {
    const { error } = await supabase.from("attendance").upsert(upserts, { onConflict: "user_id,session_key" });
    if (error) return false;
  }
  if (deletes.length) {
    const { error } = await supabase.from("attendance").delete().eq("user_id", userId).in("session_key", deletes);
    if (error) return false;
  }
  return true;
}

/** Replay marks queued while offline / after a failed write. Safe to call any time. */
export function flushPendingMarks(userId) {
  return flushQueue(userId, sendOps);
}

export async function syncAttendanceFromCloud(userId) {
  const local = loadAttendance();
  if (!userId) return local;
  // Replay queued marks first so a pull can't resurrect a mark deleted offline.
  await flushPendingMarks(userId);
  const { data, error } = await supabase.from("attendance").select("session_key,status").eq("user_id", userId);
  if (error || !data) return local;
  const pending = pendingMarks(userId);
  const remote = {};
  data.forEach((r) => { remote[r.session_key] = r.status; });

  const localOnly = Object.entries(local).filter(([k]) => !(k in remote) && !(k in pending));
  if (localOnly.length) {
    await supabase.from("attendance").upsert(
      localOnly.map(([session_key, status]) => ({ user_id: userId, session_key, status })),
      { onConflict: "user_id,session_key" }
    );
    localOnly.forEach(([k, v]) => { remote[k] = v; });
  }
  const merged = overlayPending(remote, pending);
  saveAttendance(merged);
  return merged;
}

export async function pushMark(userId, key, status) {
  if (!userId) return;
  enqueueMark(userId, key, status);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return; // flushed on "online"
  await flushPendingMarks(userId);
}

/** Flush the queue whenever connectivity returns. Idempotent; call once per signed-in session. */
export function startAttendanceQueueSync(userId) {
  if (!userId || typeof window === "undefined") return () => {};
  const run = () => { flushPendingMarks(userId); };
  window.addEventListener("online", run);
  run(); // on app start
  return () => window.removeEventListener("online", run);
}

export async function pushMarksBatch(userId, updates) {
  if (!userId || !updates) return;
  const rows = Object.entries(updates)
    .filter(([, status]) => status === "present" || status === "absent")
    .map(([session_key, status]) => ({ user_id: userId, session_key, status }));
  if (!rows.length) return;
  rows.forEach((r) => enqueueMark(userId, r.session_key, r.status));
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  await flushPendingMarks(userId);
}
