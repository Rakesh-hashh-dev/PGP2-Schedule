// Placements — a local-first application tracker for students.
//
// STORAGE: localStorage key `pgp2.placements` (also in USER_SCOPED_KEYS so it is
// wiped when a different user signs in on a shared device). Not yet synced to
// the profile row; the shape below is deliberately flat/JSON-safe so a future
// sync (profile.courses._placements, or the Placement Tracker's Supabase table)
// can adopt it unchanged.
//
// SCHEMA (version 1)
//   store        { v: 1, items: Application[] }
//   Application  {
//     id          string   local unique id ("pl_<base36 time>_<rand>")
//     company     string   required, <= 80 chars
//     role        string   <= 80 chars, may be ""
//     stage       one of STAGES: Applied | Shortlisted | Test | Interview | Offer | Rejected
//     deadline    "YYYY-MM-DD" | ""   next action date (application close, test, interview…)
//     deadlineNote string  what the deadline is for, <= 80 chars, may be ""
//     links       { label: string, url: string }[]   http(s)/mailto only (see safeUrl.js)
//     notes       string   free text, <= 2000 chars
//     source      "manual" | "tracker"   who created it
//     externalId  string | null   id in the Placement Tracker (Gmail-sync) project;
//                                 the merge key for mergeTrackerItems()
//     createdAt / updatedAt   ISO timestamps
//   }
//
// TRACKER LINK (future): the tracker pushes Application-shaped rows (source
// "tracker", stable externalId, usually company/role/stage/deadline/links). Call
// mergeTrackerItems(local, incoming): rows are matched on externalId; tracker
// values win for company/role/stage/deadline/links, while the student's own
// notes are never overwritten. Unmatched local rows are kept.
import { safeUrl } from "./safeUrl.js";

export const STORAGE_KEY = "pgp2.placements";
export const STAGES = ["Applied", "Shortlisted", "Test", "Interview", "Offer", "Rejected"];
// Stages that are finished: they stop surfacing as upcoming work.
const CLOSED = new Set(["Offer", "Rejected"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const clip = (value, max) => String(value ?? "").trim().slice(0, max);

export function newId(now = Date.now(), rand = Math.random) {
  return `pl_${now.toString(36)}_${Math.floor(rand() * 36 ** 4).toString(36).padStart(4, "0")}`;
}

function cleanLinks(links) {
  if (!Array.isArray(links)) return [];
  return links
    .map(l => ({ label: clip(l?.label, 40), url: safeUrl(l?.url) || "" }))
    .filter(l => l.url)
    .slice(0, 8);
}

/** Coerce any object into a valid Application, or null if it has no company. */
export function normalizeApplication(raw, now = new Date().toISOString()) {
  const company = clip(raw?.company, 80);
  if (!company) return null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : newId(),
    company,
    role: clip(raw.role, 80),
    stage: STAGES.includes(raw.stage) ? raw.stage : "Applied",
    deadline: ISO_DATE.test(raw.deadline || "") ? raw.deadline : "",
    deadlineNote: clip(raw.deadlineNote, 80),
    links: cleanLinks(raw.links),
    notes: clip(raw.notes, 2000),
    source: raw.source === "tracker" ? "tracker" : "manual",
    externalId: raw.externalId ? String(raw.externalId) : null,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  };
}

export function loadPlacements(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "null");
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    return items.map(i => normalizeApplication(i)).filter(Boolean);
  } catch {
    return [];
  }
}

export function savePlacements(items, storage = globalThis.localStorage) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, items })); } catch { /* quota / private mode */ }
}

export function isOpen(app) { return !CLOSED.has(app.stage); }

/** Whole days from todayISO to dateISO (negative = past). Both "YYYY-MM-DD". */
export function daysBetween(todayISO, dateISO) {
  return Math.round((Date.parse(`${dateISO}T00:00:00Z`) - Date.parse(`${todayISO}T00:00:00Z`)) / 86400000);
}

/**
 * Open applications with a deadline from `todayISO` to `todayISO + withinDays`,
 * soonest first. Overdue (past) deadlines on open applications are returned
 * too, flagged `overdue`, so a missed date is not silently hidden.
 */
export function upcomingDeadlines(items, todayISO, withinDays = 14) {
  return items
    .filter(a => isOpen(a) && a.deadline)
    .map(a => ({ app: a, days: daysBetween(todayISO, a.deadline) }))
    .filter(x => x.days <= withinDays)
    .map(x => ({ ...x, overdue: x.days < 0 }))
    .sort((a, b) => a.days - b.days || a.app.company.localeCompare(b.app.company));
}

export function stageCounts(items) {
  const counts = Object.fromEntries(STAGES.map(s => [s, 0]));
  for (const a of items) counts[a.stage] = (counts[a.stage] || 0) + 1;
  return counts;
}

/** Merge rows from the Placement Tracker into local items (see TRACKER LINK above). */
export function mergeTrackerItems(local, incoming, now = new Date().toISOString()) {
  const result = [...local];
  const byExternal = new Map(result.map((a, i) => [a.externalId, i]).filter(([k]) => k));
  for (const row of incoming || []) {
    const next = normalizeApplication({ ...row, source: "tracker" }, now);
    if (!next || !next.externalId) continue;
    const at = byExternal.get(next.externalId);
    if (at === undefined) {
      byExternal.set(next.externalId, result.length);
      result.push(next);
    } else {
      const cur = result[at];
      result[at] = { ...cur, company: next.company, role: next.role || cur.role, stage: next.stage,
        deadline: next.deadline || cur.deadline, deadlineNote: next.deadlineNote || cur.deadlineNote,
        links: next.links.length ? next.links : cur.links, source: "tracker", updatedAt: now };
    }
  }
  return result;
}
