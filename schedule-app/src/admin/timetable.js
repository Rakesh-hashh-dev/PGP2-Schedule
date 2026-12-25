// The rules behind the Timetable page: what a day looks like, and how each edit is
// stored. Edits use the same keys as the current admin and the student app
// (src/lib/overrides.js). Nothing here saves; it returns the next set of changes.
import {
  buildOverrideAdds, cancellationVisibility, cancelOverride, classIdent, classOverrideKey, lookupOverride,
  makeOverrideKey, restoreCancelledOverride,
} from '../lib/overrides.js';
import { scheduleEntryKind } from '../lib/adminSchedule.js';
import { canonicalJson } from '../lib/adminPublicationDomains.js';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ROOM = /^[A-Z]{1,3}-?\d{1,4}[A-Z]?$/i;
const NO_ROOM = /^(tbd|tba|online|)$/i;
const minutes = time => { const [h, m] = String(time || '').split(':').map(Number); return h * 60 + (m || 0); };
const content = entry => { const { modifiedAt, modifiedBy, ...rest } = entry || {}; void modifiedAt; void modifiedBy; return rest; };
const same = (a, b) => canonicalJson(content(a)) === canonicalJson(content(b));
const clockTime = total => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
const overlaps = (a, b) => minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end);

// An added class is read by its own key. Its start time can change; its key doesn't.
const changeOf = (day, cls) => (cls._ovrKey ? day?.[cls._ovrKey] || null : lookupOverride(day, cls));

// One row per class on a day, with its unpublished and published changes applied.
export function dayRows(classes, overrides, published, date) {
  const day = overrides?.[date] || {}, live = published?.[date] || {};
  const sheet = classes.filter(c => c.date === date && c.type !== 'break');
  return [...sheet, ...buildOverrideAdds({ [date]: day }, sheet, { includeHidden: true })].map(cls => {
    const change = changeOf(day, cls);
    const cancelled = change?.type === 'cancelled';
    const name = change?.name && !change.name.startsWith('Cancelled:') ? change.name : cls.name;
    const row = {
      cls, change, cancelled, key: classOverrideKey(cls), date, code: cls.code || '', name: String(name || cls.code || 'Class').replace(/\s+/g, ' ').trim(),
      section: cls.section === 'A' || cls.section === 'B' ? cls.section : 'All', added: !!cls._ovrKey,
      room: change?.room ?? cls.room ?? '', start: change?.start || cls.start || '', end: change?.end || cls.end || '',
      kind: scheduleEntryKind(cls, change), hidden: cancelled && cancellationVisibility(change) === 'hide',
      unpublished: !same(change, changeOf(live, cls)),
    };
    return { ...row, movedRoom: !row.added && !!cls.room && row.room !== cls.room, movedTime: !row.added && (row.start !== cls.start || row.end !== cls.end) };
  }).sort((a, b) => a.start.localeCompare(b.start) || a.section.localeCompare(b.section) || a.code.localeCompare(b.code));
}

export const breaksOn = (classes, date) => classes.filter(c => c.date === date && c.type === 'break');

// Rows grouped by start time, for the "Section A | Section B" grid.
export function daySlots(rows, breaks = []) {
  const starts = [...new Set([...rows.map(r => r.start), ...breaks.map(b => b.start)])].sort();
  return starts.map(start => {
    const here = rows.filter(r => r.start === start);
    return {
      start, end: here[0]?.end || breaks.find(b => b.start === start)?.end || '', breaks: breaks.filter(b => b.start === start),
      A: here.filter(r => r.section === 'A'), B: here.filter(r => r.section === 'B'), all: here.filter(r => r.section === 'All'),
    };
  });
}

// Two different classes in one room at the same time. Both sections of one course
// in the same room is a joint class, not a clash.
export function roomClashes(rows) {
  const found = [];
  const open = rows.filter(r => !r.cancelled && !NO_ROOM.test(r.room.trim()) && r.start && r.end);
  open.forEach((a, i) => open.slice(i + 1).forEach(b => {
    if (a.room.trim().toLowerCase() !== b.room.trim().toLowerCase() || !overlaps(a, b) || classIdent(a.cls) === classIdent(b.cls)) return;
    found.push({ a, b, room: a.room, date: a.date, start: a.start > b.start ? a.start : b.start, unpublished: a.unpublished || b.unpublished });
  }));
  return found;
}

// One section with two classes at the same time.
export function sectionClashes(rows) {
  const found = [];
  const open = rows.filter(r => !r.cancelled && r.start && r.end && r.section !== 'All');
  open.forEach((a, i) => open.slice(i + 1).forEach(b => {
    if (a.section === b.section && overlaps(a, b)) found.push({ a, b, section: a.section, date: a.date, start: a.start > b.start ? a.start : b.start, unpublished: a.unpublished || b.unpublished });
  }));
  return found;
}

// An exam at the same time as another class of the same section. Sheet exams are for
// both sections, so they are compared with either one.
export function examClashes(rows) {
  const open = rows.filter(r => !r.cancelled && r.start && r.end && r.kind !== 'holiday');
  const exam = r => r.kind === 'exam' || r.kind === 'bidflow';
  return open.filter(exam).flatMap(a => open.filter(b => !exam(b) && overlaps(a, b) && (a.section === 'All' || b.section === 'All' || a.section === b.section))
    .map(b => ({ a, b, date: a.date, start: a.start > b.start ? a.start : b.start, unpublished: a.unpublished || b.unpublished })));
}

export function allClashes(classes, overrides, published) {
  const byDate = new Map();
  for (const c of classes) byDate.set(c.date, [...(byDate.get(c.date) || []), c]);
  for (const date of Object.keys(overrides || {})) if (!byDate.has(date)) byDate.set(date, []);
  return [...byDate.keys()].sort().flatMap(date => {
    const rows = dayRows(byDate.get(date), overrides, published, date);
    return [...roomClashes(rows).map(c => ({ ...c, kind: 'room' })), ...sectionClashes(rows).map(c => ({ ...c, kind: 'section' })), ...examClashes(rows).map(c => ({ ...c, kind: 'exam' }))];
  });
}

export const knownRooms = classes => [...new Set(classes.map(c => (c.room || '').trim()).filter(room => ROOM.test(room)))].sort();
export function roomTaken(rows, row, { room, start, end }) {
  if (NO_ROOM.test(String(room || '').trim())) return null;
  return rows.find(r => r !== row && r.key !== row?.key && !r.cancelled && r.room.trim().toLowerCase() === room.trim().toLowerCase()
    && overlaps(r, { start, end }) && (!row || classIdent(r.cls) !== classIdent(row.cls))) || null;
}
// Another class the same section has at this time. Electives can overlap, so it is only a note.
export function sectionBusy(rows, row, { section, start, end }) {
  return section === 'All' ? null : rows.find(r => r.key !== row?.key && !r.cancelled && r.section === section && overlaps(r, { start, end })) || null;
}
export const freeRooms = (rows, row, { start, end }, rooms) => rooms.filter(room => !roomTaken(rows, row, { room, start, end }));

// Writes one entry. An edit that ends up equal to what is live is no change at all.
function put(overrides, published, date, key, entry) {
  const day = { ...(overrides?.[date] || {}) }, live = published?.[date]?.[key];
  if (entry && live && same(entry, live)) day[key] = live;
  else if (entry && Object.keys(content(entry)).length) day[key] = entry;
  else delete day[key];
  const next = { ...(overrides || {}) };
  if (Object.keys(day).length) next[date] = day; else delete next[date];
  return next;
}

// Older changes can cover several classes with one key: a whole course, or a whole section.
function sharedKeys({ cls, key, added }) {
  if (added) return [];
  const ident = classIdent(cls);
  return [`${ident}_${cls.section}`, ident, ...(cls.start ? [`${ident}@${cls.start}`] : [])].filter(shared => shared !== key);
}

// Gives every class under a shared key its own copy, so that one class can be
// changed without touching the others.
function split(overrides, published, rows, row) {
  const day = overrides?.[row.date] || {}, shared = sharedKeys(row).filter(key => day[key]);
  if (!shared.length) return overrides;
  const own = rows.filter(r => !r.added && sharedKeys(r).some(key => shared.includes(key))).map(r => [r.key, lookupOverride(day, r.cls)]);
  const cleared = shared.reduce((next, key) => put(next, published, row.date, key, null), overrides);
  return own.reduce((next, [key, entry]) => put(next, published, row.date, key, entry), cleared);
}

// When a day reads the same as what is live, store it the same way too. Otherwise
// splitting a shared key and undoing it would still count as a change.
function settle(overrides, published, rows, date) {
  const day = overrides?.[date] || {}, live = published?.[date] || {};
  const sheet = rows.filter(r => !r.added), known = new Set(sheet.flatMap(r => [r.key, ...sharedKeys(r)]));
  const rest = source => Object.fromEntries(Object.entries(source).filter(([key]) => !known.has(key)).map(([key, entry]) => [key, content(entry)]));
  if (sheet.some(r => !same(lookupOverride(day, r.cls), lookupOverride(live, r.cls))) || canonicalJson(rest(day)) !== canonicalJson(rest(live))) return overrides;
  const next = { ...(overrides || {}) };
  if (Object.keys(live).length) next[date] = live; else delete next[date];
  return next;
}

// In every edit below, `rows` is the whole day.
const FIELDS = ['name', 'room', 'start', 'end'];
export function editRow(overrides, published, rows, row, values, stamp) {
  const { cls, date, key } = row;
  if (row.added) {
    const entry = { ...(overrides?.[date]?.[key] || {}), ...stamp };
    for (const field of FIELDS) if (values[field] !== undefined) entry[field] = values[field].trim();
    if (values.type) entry.type = values.type;
    if (!values.section || values.section === row.section) return put(overrides, published, date, key, entry);
    // Moving an added class to another section gives it a new key.
    if (published?.[date]?.[key]) throw new Error('Students already see this class. To change its section, delete it and add it again.');
    const without = put(overrides, published, date, key, null);
    return put(without, published, date, addedKey(without?.[date] || {}, rows, { code: classIdent(cls), section: values.section, start: entry.start }), entry);
  }
  // A key for this start time but no section also covers the other section.
  const base = overrides?.[date]?.[`${classIdent(cls)}@${cls.start}`] && key !== `${classIdent(cls)}@${cls.start}` ? split(overrides, published, rows, row) : overrides;
  const day = base?.[date] || {}, entry = { ...(day[key] || {}), ...stamp };
  // A whole-day edit still applies underneath, so undoing it here has to be written down.
  const under = lookupOverride(day, { ...cls, start: undefined }) || {};
  const store = (field, value, original) => {
    if (value === original && (under[field] === undefined || under[field] === original)) delete entry[field];
    else entry[field] = value;
  };
  for (const field of FIELDS) if (values[field] !== undefined) store(field, values[field].trim() || cls[field] || '', cls[field] || '');
  if (values.type) store('type', values.type, scheduleEntryKind(cls));
  return settle(put(base, published, date, key, entry), published, rows, date);
}

// A class gets a session key when the course already meets that day, so it never
// edits the existing class by accident.
function addedKey(day, rows, { code, section, start }) {
  const plain = makeOverrideKey(code, section);
  const meets = rows.some(({ added, cls }) => !added && classIdent(cls) === code && (section === 'All' || cls.section === section || cls.section === 'Single'));
  if (!meets && !day[plain]) return plain;
  const key = makeOverrideKey(code, section, start);
  if (day[key]) throw new Error(`Another ${code} class was added for this time and moved since. Edit or delete that one, or pick a slightly different start time.`);
  return key;
}

// A class that isn't in the sheet.
export function addClass(overrides, published, rows, date, values, stamp) {
  const { code, section, type, name, room, start, end } = { ...values, code: values.code.trim(), name: values.name.trim(), room: values.room.trim() };
  const taken = rows.some(row => classIdent(row.cls) === code
    && [row.start, row.cls.start].includes(start) && (section === 'All' || row.section === 'All' || row.section === section));
  if (taken) throw new Error(`${code} is already on this day at that time. Edit that class instead.`);
  const key = addedKey(overrides?.[date] || {}, rows, { code, section, start });
  return { key, overrides: put(overrides, published, date, key, { ...stamp, name, room, start, end, type }) };
}

// The same course's class in the other section, if it meets that day. Pairs by the
// sheet's times, so moving one class doesn't change which classes belong together.
export function twinOf(rows, row) {
  if (row.section === 'All' || row.added) return null;
  const inSection = other => rows.filter(r => !r.added && r.section !== 'All' && (r.section === row.section) !== other && classIdent(r.cls) === classIdent(row.cls))
    .sort((a, b) => String(a.cls.start).localeCompare(String(b.cls.start)));
  const twin = inSection(true)[inSection(false).findIndex(r => r.key === row.key)];
  return twin && !twin.cancelled ? twin : null;
}

// The same edit for the other section. It meets at its own time, so a new time
// moves it by the same amount.
export function twinEdits(row, twin, edits) {
  const { start, end, ...rest } = edits;
  if (start === undefined && end === undefined) return rest;
  const move = (value, from, to) => {
    const total = minutes(to) + (value === undefined ? 0 : minutes(value) - minutes(from));
    if (total < 0 || total >= 1440) throw new Error(`Section ${twin.section} can't move by that much on the same day.`);
    return clockTime(total);
  };
  return { ...rest, start: move(start, row.start, twin.start), end: move(end, row.end, twin.end) };
}

export function swapTimes(overrides, published, rows, a, b, stamp) {
  const next = editRow(overrides, published, rows, a, { start: b.start, end: b.end }, stamp);
  return editRow(next, published, rows, b, { start: a.start, end: a.end }, stamp);
}

export function cancelRows(overrides, published, rows, targets, visibility, stamp) {
  return targets.reduce((next, row) => settle(put(next, published, row.date, row.key, {
    ...cancelOverride(row.added ? { type: 'class', ...row.change } : row.change || {}, visibility), ...stamp,
  }), published, rows, row.date), overrides);
}

// Lifts the cancellation and keeps any room or time change underneath it.
export function restoreRow(overrides, published, rows, row) {
  const next = split(overrides, published, rows, row), entry = next?.[row.date]?.[row.key];
  return entry?.type === 'cancelled' ? settle(put(next, published, row.date, row.key, restoreCancelledOverride(entry)), published, rows, row.date) : next;
}

// Back to the sheet. For an added class this deletes it.
export const clearRow = (overrides, published, rows, row) => settle(put(split(overrides, published, rows, row), published, row.date, row.key, null), published, rows, row.date);
// Back to what students see now.
export const undoRow = (overrides, published, rows, row) => settle(put(split(overrides, published, rows, row), published, row.date, row.key, changeOf(published?.[row.date], row.cls)), published, rows, row.date);

// `added`: a class the sheet doesn't have, so nothing can be left out.
export function checkEdit(values, { isNew = false, added = isNew } = {}) {
  if (isNew && !values.code.trim()) return 'Enter a course code.';
  if (added && !values.name.trim()) return 'Enter a title.';
  if (!added && !values.start && !values.end) return '';
  if (!TIME.test(values.start) || !TIME.test(values.end)) return 'Enter a start and end time.';
  return values.end <= values.start ? 'The end time must be after the start time.' : '';
}

// How many classes differ from what is live.
export function changedClasses(overrides, published) {
  return [...new Set([...Object.keys(overrides || {}), ...Object.keys(published || {})])].reduce((sum, date) => {
    const now = overrides?.[date] || {}, live = published?.[date] || {};
    return sum + [...new Set([...Object.keys(now), ...Object.keys(live)])].filter(key => canonicalJson(now[key]) !== canonicalJson(live[key])).length;
  }, 0);
}

export function addDays(date, days) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

// What a day has, in numbers.
export function dayCounts(rows) {
  const open = rows.filter(r => !r.cancelled);
  return {
    classes: open.filter(r => r.kind !== 'holiday').length, cancelled: rows.length - open.length, added: open.filter(r => r.added).length,
    rooms: open.filter(r => r.movedRoom).length, times: open.filter(r => r.movedTime).length, changed: rows.filter(r => r.change).length,
  };
}

// The Monday-to-Sunday week around a date.
export function weekOf(date) {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, index) => addDays(date, index - weekday));
}
