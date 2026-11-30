/**
 * Schedule Conflict Detector
 * Detects time/room overlap between proposed overrides and existing timetable classes.
 */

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
