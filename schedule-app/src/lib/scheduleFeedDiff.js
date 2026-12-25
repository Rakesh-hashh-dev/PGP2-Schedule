import { classEnd, classStart } from './bulkChanges.js';

/**
 * Computes a dry-run diff between the currently loaded `CLASSES` snapshot and an
 * incoming feed array before triggering a global refresh.
 */

function sessionKey(c) {
  return `${c.date || ""}|${c.code || ""}|${classStart(c)}|${c.section || ""}`;
}

export function diffScheduleFeeds(currentClasses = [], incomingClasses = []) {
  const curMap = new Map();
  for (const c of currentClasses) {
    if (!c || c.type === "break") continue;
    curMap.set(sessionKey(c), c);
  }

  const incMap = new Map();
  for (const c of incomingClasses) {
    if (!c || c.type === "break") continue;
    incMap.set(sessionKey(c), c);
  }

  const added = [];
  const removed = [];
  const modified = [];

  for (const [k, inc] of incMap.entries()) {
    const cur = curMap.get(k);
    if (!cur) {
      added.push(inc);
      continue;
    }
    const changes = [];
    if ((cur.room || "") !== (inc.room || "")) changes.push(`Room ${cur.room || "—"} → ${inc.room || "—"}`);
    if (classEnd(cur) !== classEnd(inc)) changes.push(`End ${classEnd(cur) || "—"} → ${classEnd(inc) || "—"}`);
    if ((cur.faculty || "") !== (inc.faculty || "")) changes.push(`Faculty ${cur.faculty || "—"} → ${inc.faculty || "—"}`);
    if (changes.length > 0) {
      modified.push({ current: cur, incoming: inc, changes });
    }
  }

  for (const [k, cur] of curMap.entries()) {
    if (!incMap.has(k)) {
      removed.push(cur);
    }
  }

  return { added, removed, modified };
}
