// Placements — a local-first application tracker for students.
//
// Local storage is cleared by the app when the signed-in account changes.
// Placements backup keeps the same application shape in a separate private table.
//
//   store        { v, items: Application[], ...backupState }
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
  return readPlacementStore(storage).items;
}

const emptyPlacementStore = () => ({ v: 2, items: [], owner: null, enabled: false, versions: {}, pending: {}, conflicts: {} });

export function readPlacementStore(storage = globalThis.localStorage, owner) {
  const empty = emptyPlacementStore();
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "null");
    const previousUser = storage.getItem("pgp2.last-user-id");
    if (parsed?.owner && parsed.owner !== (owner === undefined ? previousUser : owner)) return empty;
    if (owner && previousUser && previousUser !== owner) return empty;
    const items = Array.isArray(parsed?.items) ? parsed.items.map(i => normalizeApplication(i)).filter(Boolean) : [];
    if (parsed?.v !== 2) return { ...empty, items };
    return {
      ...empty,
      items,
      owner: parsed.owner || null,
      enabled: parsed.enabled === true,
      versions: storedMap(parsed.versions),
      pending: storedMap(parsed.pending),
      conflicts: storedMap(parsed.conflicts),
    };
  } catch {
    return empty;
  }
}

function storedMap(value) {
  return Object.assign(Object.create(null), value && typeof value === "object" && !Array.isArray(value) ? value : {});
}

export function savePlacements(items, storage = globalThis.localStorage) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify({ ...readPlacementStore(storage), items })); } catch { /* quota / private mode */ }
}

const updateItem = (items, id, item) => item
  ? items.some(existing => existing.id === id) ? items.map(existing => existing.id === id ? item : existing) : [item, ...items]
  : items.filter(existing => existing.id !== id);

function pendingChange(store, id, item, operationId) {
  return { id, item, operationId, expectedVersion: Object.hasOwn(store.versions, id) ? store.versions[id] : 0 };
}

export function enablePlacementBackup(store, owner, makeOperationId) {
  if (store.enabled || !owner) return store;
  return {
    ...store,
    owner,
    enabled: true,
    pending: Object.fromEntries(store.items.map(item => [item.id, pendingChange(store, item.id, item, makeOperationId())])),
  };
}

export function editPlacement(store, id, item, operationId, expectedVersion) {
  const items = updateItem(store.items, id, item);
  return store.enabled
    ? { ...store, items, pending: { ...store.pending, [id]: {
      ...pendingChange(store, id, item, operationId),
      ...(expectedVersion == null ? {} : { expectedVersion }),
    } } }
    : { ...store, items };
}

export function resolvePlacementConflict(store, id, keepLocal, operationId) {
  if (!Object.hasOwn(store.conflicts, id)) return store;
  const remote = store.conflicts[id];
  const pending = { ...store.pending };
  const conflicts = { ...store.conflicts };
  delete conflicts[id];
  if (keepLocal && Object.hasOwn(pending, id)) pending[id] = { ...pending[id], expectedVersion: remote.version, operationId };
  else delete pending[id];
  return {
    ...store, pending, conflicts,
    items: keepLocal ? store.items : updateItem(store.items, id, remote.item),
    versions: { ...store.versions, [id]: remote.version },
  };
}

export function placementSyncBatch(store) {
  return Object.values(store.pending).filter(change => !Object.hasOwn(store.conflicts, change.id)).slice(0, 100);
}

export function reconcilePlacementBackup(store, response, sent) {
  if (!Array.isArray(response?.items) || !Array.isArray(response?.results)) throw new Error("Backup returned no usable result.");
  const pending = { ...store.pending };
  const versions = storedMap(store.versions);
  const conflicts = storedMap(store.conflicts);
  const sentByOperation = new Map(sent.map(change => [change.operationId, change]));
  const remoteRows = response.items.map(row => ({
    ...row, item: row.item ? normalizeApplication({ ...row.item, id: row.id }) : null,
  }));
  const remoteById = new Map(remoteRows.map(row => [row.id, row]));
  let items = store.items;
  for (const result of response.results) {
    const change = sentByOperation.get(result.operationId);
    const current = Object.hasOwn(pending, result.id) ? pending[result.id] : null;
    if (change?.id !== result.id || !current || !Number.isSafeInteger(result.version)) continue;
    const remote = remoteById.get(result.id);
    if (result.status === "applied" && current.operationId === result.operationId) {
      delete pending[result.id];
    } else if (result.status === "applied" && current.expectedVersion === change.expectedVersion) {
      // Acknowledge the request without losing a newer local edit made while it was in flight.
      pending[result.id] = { ...current, expectedVersion: result.version };
    } else if (result.status === "conflict") {
      conflicts[result.id] = remote || { id: result.id, item: null, version: result.version };
    }
  }
  for (const { id, item, version } of remoteRows) {
    const known = Object.hasOwn(versions, id) ? versions[id] : 0;
    if (!Number.isSafeInteger(version) || version < known) continue;
    versions[id] = version;
    if (Object.hasOwn(conflicts, id)) {
      conflicts[id] = { id, item, version };
    } else if (!Object.hasOwn(pending, id)) {
      items = updateItem(items, id, item);
    }
  }
  return { ...store, items, versions, pending, conflicts };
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
