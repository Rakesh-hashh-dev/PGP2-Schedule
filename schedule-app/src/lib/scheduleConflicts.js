/**
 * Schedule Conflict Detector
 * Detects time/room overlap between proposed overrides and existing timetable classes.
 */
import { lookupOverride } from './overrides.js';

function toMinutes(t) {
  if (!t) return 0;
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function detectConflicts(override, classes = []) {
  if (!override?.date || !override?.room || !override?.start || !override?.end) return [];
  const oStart = toMinutes(override.start);
  const oEnd = toMinutes(override.end);
  const oRoom = (override.room || "").trim().toLowerCase();

  return classes.filter(c => {
    if (c.date !== override.date) return false;
    if ((c.room || "").trim().toLowerCase() !== oRoom) return false;
    if (c.code === override.code && c.section === override.section) return false;
    const cStart = toMinutes(c.startTime || c.start);
    const cEnd = toMinutes(c.endTime || c.end);
    // Overlap condition: startA < endB && startB < endA
    return oStart < cEnd && cStart < oEnd;
  });
}

/**
 * Cross-checks exam / BidFlow slots against regular classes (including staged
 * classOverrides) on the same date for time overlap in the same room or section.
 */
export function detectCrossScheduleClashes(classes = [], classOverrides = {}) {
  const effective = [];
  for (const c of classes) {
    if (!c || !c.date || c.type === "break") continue;
    const dayOvr = classOverrides?.[c.date] || {};
    const exactKey = `${c.code || ""}|${c.startTime || ""}|${c.section || ""}`;
    const ovr = lookupOverride(dayOvr, c) || dayOvr[exactKey] || null;
    if (ovr?.cancelled || ovr?.type === "cancelled") continue;
    effective.push({
      ...c,
      startTime: ovr?.start || c.startTime || c.start || "",
      endTime: ovr?.end || c.endTime || c.end || "",
      room: ovr?.room || c.room || "",
    });
  }

  const special = effective.filter((c) => c.type === "exam" || c.type === "bidflow");
  const regular = effective.filter((c) => c.type !== "exam" && c.type !== "bidflow");
  const clashes = [];

  for (const s of special) {
    const sStart = toMinutes(s.startTime);
    const sEnd = toMinutes(s.endTime);
    if (!sStart || !sEnd) continue;
    const sRoom = (s.room || "").trim().toLowerCase();

    for (const r of regular) {
      if (r.date !== s.date) continue;
      const rStart = toMinutes(r.startTime);
      const rEnd = toMinutes(r.endTime);
      if (!rStart || !rEnd || !(sStart < rEnd && rStart < sEnd)) continue;

      const rRoom = (r.room || "").trim().toLowerCase();
      const sameRoom = sRoom && rRoom && sRoom === rRoom;
      const sameSection = !s.section || !r.section || s.section === r.section;
      if (!sameRoom && !sameSection) continue;

      clashes.push({
        date: s.date,
        special: s,
        regular: r,
        reason: sameRoom ? `Same room (${s.room})` : `Section ${r.section || "All"} time overlap`,
      });
    }
  }

  return clashes;
}
