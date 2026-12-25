// Bulk timetable edits. Each returns a new map of class changes and leaves the old one alone.
// They store only what changed, never a class type: a type would turn an exam into a normal class.
import { classOverrideKey, lookupOverride } from './overrides.js';

const real = c => c && c.type !== 'break';
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Timetable rows use start/end. Older saved copies used startTime/endTime.
export const classStart = c => c?.start || c?.startTime || '';
export const classEnd = c => c?.end || c?.endTime || '';

export function shiftTime(time, minutes) {
  const [h, m] = String(time || '').split(':').map(Number);
  if (!time || Number.isNaN(h) || Number.isNaN(m)) return time;
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function change(overrides, classes, patch, stamp) {
  const next = { ...overrides };
  for (const c of classes) {
    const existing = lookupOverride(overrides?.[c.date], c) || {};
    next[c.date] = { ...next[c.date], [classOverrideKey(c)]: { ...existing, ...patch(c, existing), ...stamp } };
  }
  return next;
}

export const sessionsToShift = (classes, code, from) => classes.filter(c => real(c) && c.code === code && c.date >= from);
export function shiftSessions(overrides, sessions, minutes, stamp) {
  return change(overrides, sessions, (c, existing) => ({
    start: shiftTime(existing.start || classStart(c), minutes), end: shiftTime(existing.end || classEnd(c), minutes),
  }), stamp);
}

// Classes that are in the room now, counting changes already made: one that was moved out stays where it is.
export const classesInRoom = (classes, overrides, room, from, to) => classes.filter(c => real(c) && c.date >= from && c.date <= to
  && same(lookupOverride(overrides?.[c.date], c)?.room || c.room, room));
export const moveToRoom = (overrides, classes, room, stamp) => change(overrides, classes, () => ({ room }), stamp);
