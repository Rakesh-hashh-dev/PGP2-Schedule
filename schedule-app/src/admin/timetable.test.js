import { describe, expect, it } from 'vitest';
import { applyClassOverrides } from '../lib/overrides.js';
import {
  addClass, addDays, allClashes, cancelRows, changedClasses, checkEdit, clearRow, dayCounts, dayRows, daySlots, editRow, freeRooms,
  knownRooms, restoreRow, roomClashes, sectionClashes, swapTimes, twinEdits, twinOf, undoRow, weekOf,
} from './timetable.js';

const D = '2026-12-22';
const cls = (code, section, start, end, room, extra) => ({ date: D, code, name: `${code} course`, section, start, end, room, type: 'class', ...extra });
const CLASSES = [
  cls('SM', 'A', '08:00', '09:30', 'A01'), cls('MAA', 'B', '08:00', '09:30', 'A02'),
  cls('MAA', 'A', '10:00', '11:30', 'A02'), cls('SM', 'B', '10:00', '11:30', 'A01'),
  cls('MOS', 'Single', '12:00', '13:30', 'A01'), cls('', 'Single', '13:30', '14:30', '', { type: 'break', name: 'Lunch' }),
  cls('SM', 'A', '14:30', '16:00', 'A01'),
];
const S = { modifiedAt: 'now', modifiedBy: 'me' };
const rows = (o = {}, p = {}) => dayRows(CLASSES, o, p, D);
const find = (list, code, section, start) => list.find(r => r.cls.code === code && r.section === section && r.cls.start === start);

describe('reading a day', () => {
  it('groups classes by time and section, and leaves breaks out of the rows', () => {
    const slots = daySlots(rows(), CLASSES.filter(c => c.type === 'break'));
    expect(slots.map(s => s.start)).toEqual(['08:00', '10:00', '12:00', '13:30', '14:30']);
    expect([slots[0].A[0].code, slots[0].B[0].code, slots[2].all[0].code, slots[3].breaks.length]).toEqual(['SM', 'MAA', 'MOS', 1]);
  });
  it('marks only what differs from the live version as unpublished', () => {
    const live = { [D]: { 'SM_A@08:00': { room: 'A03', modifiedAt: 'x' } } };
    expect(rows(live, live).some(r => r.unpublished)).toBe(false);
    const row = find(rows(live, {}), 'SM', 'A', '08:00');
    expect([row.unpublished, row.room, row.movedRoom, row.movedTime]).toEqual([true, 'A03', true, false]);
  });
});

describe('editing a class', () => {
  it('changes one session and leaves the same course later that day alone', () => {
    const o = editRow({}, {}, rows(), find(rows(), 'SM', 'A', '08:00'), { room: 'A03' }, S);
    expect(o).toEqual({ [D]: { 'SM_A@08:00': { room: 'A03', ...S } } });
    // What a student's app shows for the same two classes.
    expect(applyClassOverrides(CLASSES, o).filter(c => c.code === 'SM' && c.section === 'A').map(c => c.room)).toEqual(['A03', 'A01']);
    expect(find(rows(o), 'SM', 'A', '14:30').room).toBe('A01');
  });
  it('drops the change when the value goes back to the sheet', () => {
    const o = editRow({}, {}, rows(), find(rows(), 'SM', 'A', '08:00'), { room: 'A03' }, S);
    expect(editRow(o, {}, rows(), find(rows(o), 'SM', 'A', '08:00'), { room: 'A01' }, S)).toEqual({});
    expect(editRow(o, {}, rows(), find(rows(o), 'SM', 'A', '08:00'), { room: ' ' }, S)).toEqual({});
  });
  it('is no change when it matches what is already live', () => {
    const live = { [D]: { 'SM_A@08:00': { room: 'A03', modifiedAt: 'before' } } };
    const o = editRow(live, live, rows(), find(rows(live, live), 'SM', 'A', '08:00'), { room: 'A02' }, S);
    expect(changedClasses(o, live)).toBe(1);
    const back = editRow(o, live, rows(), find(rows(o, live), 'SM', 'A', '08:00'), { room: 'A03' }, S);
    expect(changedClasses(back, live)).toBe(0);
  });
  it('can return one session to the sheet under an older whole-day change', () => {
    const live = { [D]: { SM_A: { room: 'A09' } } };
    const o = editRow(live, live, rows(), find(rows(live, live), 'SM', 'A', '08:00'), { room: 'A01' }, S);
    expect(find(rows(o, live), 'SM', 'A', '08:00').room).toBe('A01');
    expect(find(rows(o, live), 'SM', 'A', '14:30').room).toBe('A09');
  });
  it('sets and clears a type', () => {
    const o = editRow({}, {}, rows(), find(rows(), 'MOS', 'All', '12:00'), { type: 'exam' }, S);
    expect(find(rows(o), 'MOS', 'All', '12:00').kind).toBe('exam');
    expect(editRow(o, {}, rows(), find(rows(o), 'MOS', 'All', '12:00'), { type: 'class' }, S)).toEqual({});
  });
  it('swaps two times, and swapping back leaves nothing', () => {
    const a = find(rows(), 'SM', 'A', '08:00'), b = find(rows(), 'MAA', 'A', '10:00');
    const o = swapTimes({}, {}, rows(), a, b, S);
    const next = rows(o);
    expect([find(next, 'SM', 'A', '08:00').start, find(next, 'MAA', 'A', '10:00').start]).toEqual(['10:00', '08:00']);
    expect(swapTimes(o, {}, rows(), find(next, 'SM', 'A', '08:00'), find(next, 'MAA', 'A', '10:00'), S)).toEqual({});
  });
  it('pairs sessions of a course across sections', () => {
    const list = rows();
    expect(twinOf(list, find(list, 'SM', 'A', '08:00'))).toBe(find(list, 'SM', 'B', '10:00'));
    expect(twinOf(list, find(list, 'SM', 'A', '14:30'))).toBeNull();
    expect(twinOf(list, find(list, 'MOS', 'All', '12:00'))).toBeNull();
  });
});

describe('cancelling', () => {
  it('cancels and restores, keeping the room change underneath', () => {
    const edited = editRow({}, {}, rows(), find(rows(), 'SM', 'A', '08:00'), { room: 'A03' }, S);
    const o = cancelRows(edited, {}, rows(), [find(rows(edited), 'SM', 'A', '08:00')], 'hide', S);
    const row = find(rows(o), 'SM', 'A', '08:00');
    expect([row.cancelled, row.hidden]).toEqual([true, true]);
    expect(find(rows(restoreRow(o, {}, rows(), row)), 'SM', 'A', '08:00')).toMatchObject({ cancelled: false, room: 'A03' });
  });
  it('undo goes back to live, clear goes back to the sheet', () => {
    const live = { [D]: { 'SM_A@08:00': { room: 'A03' } } };
    const o = cancelRows(live, live, rows(), [find(rows(live, live), 'SM', 'A', '08:00')], 'show', S);
    expect(undoRow(o, live, rows(), find(rows(o, live), 'SM', 'A', '08:00'))).toEqual(live);
    expect(clearRow(o, live, rows(), find(rows(o, live), 'SM', 'A', '08:00'))).toEqual({});
  });
});

describe('adding a class', () => {
  const values = { code: 'GL', name: 'Guest talk', section: 'All', type: 'event', room: 'A03', start: '17:00', end: '18:00' };
  it('adds a new class students can see', () => {
    const { overrides, key } = addClass({}, {}, rows(), D, values, S);
    expect(key).toBe('GL');
    expect(applyClassOverrides(CLASSES, overrides).at(-1)).toMatchObject({ code: 'GL', name: 'Guest talk', start: '17:00' });
    const row = rows(overrides).find(r => r.added);
    expect(clearRow(overrides, {}, rows(), row)).toEqual({});
    expect(Object.keys(editRow(overrides, {}, rows(), row, { section: 'B', room: 'A02' }, S)[D])).toEqual(['GL_B']);
  });
  it('adds an extra session without touching the ones already there', () => {
    const { overrides } = addClass({}, {}, rows(), D, { ...values, code: 'SM', section: 'A', type: 'class' }, S);
    const list = rows(overrides).filter(r => r.code === 'SM' && r.section === 'A');
    expect(list.map(r => [r.start, r.room])).toEqual([['08:00', 'A01'], ['14:30', 'A01'], ['17:00', 'A03']]);
  });
  it('refuses a duplicate', () => {
    expect(() => addClass({}, {}, rows(), D, { ...values, code: 'SM', section: 'A', start: '08:00', end: '09:30' }, S)).toThrow(/already/);
    const { overrides } = addClass({}, {}, rows(), D, values, S);
    expect(() => addClass(overrides, {}, rows(overrides), D, values, S)).toThrow(/already/);
    expect(Object.keys(addClass(overrides, {}, rows(overrides), D, { ...values, start: '19:00', end: '20:00' }, S).overrides[D])).toEqual(['GL', 'GL@19:00']);
  });
  it('checks what was typed', () => {
    expect(checkEdit({ ...values, code: '' }, { isNew: true })).toMatch(/code/);
    expect(checkEdit({ ...values, end: '16:00' })).toMatch(/after/);
    expect(checkEdit(values, { isNew: true })).toBe('');
  });
});

describe('clashes', () => {
  it('finds a double-booked room, by overlap and not only equal start times', () => {
    expect(roomClashes(rows())).toEqual([]);
    const o = editRow({}, {}, rows(), find(rows(), 'MAA', 'B', '08:00'), { room: 'A01', start: '09:00', end: '10:30' }, S);
    const found = allClashes(CLASSES, o, {});
    expect(found.filter(c => c.kind === 'room').map(c => [c.a.code, c.b.code, c.unpublished])).toEqual([['SM', 'MAA', true], ['MAA', 'SM', true]]);
    expect(found.filter(c => c.kind === 'section')).toHaveLength(1);
  });
  it('allows a joint class and ignores cancelled ones and unknown rooms', () => {
    const joint = [cls('SM', 'A', '08:00', '09:30', 'A01'), cls('SM', 'B', '08:00', '09:30', 'A01'), cls('X', 'A', '08:00', '09:30', 'TBD'), cls('Y', 'B', '08:00', '09:30', 'TBD')];
    expect(roomClashes(dayRows(joint, {}, {}, D))).toEqual([]);
    const o = editRow({}, {}, rows(), find(rows(), 'MAA', 'B', '08:00'), { room: 'A01' }, S);
    expect(roomClashes(rows(cancelRows(o, {}, rows(), [find(rows(o), 'MAA', 'B', '08:00')], 'show', S)))).toEqual([]);
  });
  it('suggests rooms that are free at that time', () => {
    const list = rows(), row = find(list, 'SM', 'A', '08:00');
    expect(knownRooms([...CLASSES, cls('Q', 'A', '1', '2', 'Prof. Name')])).toEqual(['A01', 'A02']);
    expect(freeRooms(list, row, row, ['A01', 'A02', 'A03'])).toEqual(['A01', 'A03']);
    expect(sectionClashes(list)).toEqual([]);
  });
});

it('steps dates over a month end', () => expect([addDays('2026-12-31', 1), addDays('2027-03-01', -1)]).toEqual(['2027-01-01', '2027-02-28']));

// Each of these was a real bug, found in review.
describe('one action changes one class', () => {
  const extra = { code: 'SM', name: 'SM extra', section: 'A', type: 'class', room: 'A03', start: '17:00', end: '18:00' };
  const add = (values = extra, o = {}) => addClass(o, {}, rows(o), D, { ...extra, ...values }, S).overrides;
  const added = (o, live = {}) => rows(o, live).filter(r => r.added);
  const student = o => applyClassOverrides(CLASSES, o).filter(c => c.code === 'SM').map(c => `${c.section} ${c.start} ${c.room} ${c.type}`);

  it('moves an added class to the other section without touching the real one', () => {
    const o = add(), next = editRow(o, {}, rows(o), added(o)[0], { section: 'B' }, S);
    expect(student(next)).toEqual(['A 08:00 A01 class', 'B 10:00 A01 class', 'A 14:30 A01 class', 'B 17:00 A03 class']);
    expect(() => editRow(o, o, rows(o, o), added(o, o)[0], { section: 'B' }, S)).toThrow(/already see/);
  });
  it('keeps hold of an added class after its time changes', () => {
    const o = editRow(add(), {}, rows(add()), added(add())[0], { start: '17:30', end: '18:30' }, S);
    const [row] = added(o);
    expect([row.start, row.unpublished, !!row.change]).toEqual(['17:30', true, true]);
    const off = cancelRows(o, {}, rows(o), [row], 'show', S);
    expect(added(off)[0]).toMatchObject({ cancelled: true, name: 'SM extra' });
    expect(student(off).at(-1)).toBe('A 17:30 A03 cancelled');
    expect(added(restoreRow(off, {}, rows(off), added(off)[0]))[0]).toMatchObject({ cancelled: false, start: '17:30' });
    expect(clearRow(o, {}, rows(o), row)).toEqual({});
  });
  it('swaps an added class with one from the sheet', () => {
    const o = add(), next = swapTimes(o, {}, rows(o), added(o)[0], find(rows(o), 'SM', 'A', '14:30'), S);
    expect(student(next).filter(line => line.startsWith('A'))).toEqual(['A 08:00 A01 class', 'A 17:00 A01 class', 'A 14:30 A03 class']);
    expect(added(next)[0].start).toBe('14:30');
  });
  it('never replaces another added class', () => {
    const o = editRow(add(), {}, rows(add()), added(add())[0], { start: '17:30', end: '18:30' }, S);
    expect(() => add({}, o)).toThrow(/Another SM/);
  });
  it('needs a title and times for an added class', () => {
    expect(checkEdit({ ...extra, name: ' ' }, { added: true })).toMatch(/title/);
    expect(checkEdit({ ...extra, start: '', end: '' }, { added: true })).toMatch(/time/);
    expect(checkEdit({ ...extra, name: '', start: '', end: '' })).toBe('');
  });
  it('restores, clears and undoes one class under a whole-course change', () => {
    const live = { [D]: { SM: { type: 'cancelled' } } }, row = find(rows(live, live), 'SM', 'A', '08:00');
    const off = o => rows(o, live).filter(r => r.code === 'SM' && r.cancelled).map(r => `${r.section} ${r.start}`);
    const o = restoreRow(live, live, rows(live, live), row);
    expect(off(o)).toEqual(['B 10:00', 'A 14:30']);
    expect(off(clearRow(live, live, rows(live, live), row))).toEqual(['B 10:00', 'A 14:30']);
    expect(rows(o, live).filter(r => r.unpublished).map(r => r.key)).toEqual(['SM_A@08:00']);
    // Undone, it is stored exactly as it is live, so nothing is left to publish.
    expect(undoRow(o, live, rows(o, live), find(rows(o, live), 'SM', 'A', '08:00'))).toEqual(live);
  });
  it('leaves sheet classes alone when an added class is deleted', () => {
    const o = add({}, { [D]: { SM_A: { room: 'A09' } } });
    expect(clearRow(o, {}, rows(o), added(o)[0])).toEqual({ [D]: { SM_A: { room: 'A09' } } });
  });
  it('keeps an older change stored without a section', () => {
    const joint = [cls('SM', 'A', '08:00', '09:30', 'A01'), cls('SM', 'B', '08:00', '09:30', 'A01')];
    const o = { [D]: { 'SM@08:00': { start: '08:30' } } }, day = x => dayRows(joint, x, {}, D);
    expect(day(editRow(o, {}, day(o), day(o)[0], { room: 'A05' }, S)).map(r => [r.section, r.start, r.room])).toEqual([['A', '08:30', 'A05'], ['B', '08:30', 'A01']]);
  });
  it('moves the other section by the same amount, at its own time', () => {
    const list = rows(), b = find(list, 'SM', 'B', '10:00'), a = twinOf(list, b);
    expect(a.cls.start).toBe('08:00');
    expect(twinEdits(b, a, { start: '10:30' })).toEqual({ start: '08:30', end: '09:30' });
    expect(twinEdits(b, a, { room: 'A02', type: 'exam' })).toEqual({ room: 'A02', type: 'exam' });
    expect(() => twinEdits(b, a, { start: '00:30', end: '02:00' })).toThrow(/same day/);
  });
  it('pairs sections by the sheet, and never offers a cancelled class', () => {
    const o = editRow({}, {}, rows(), find(rows(), 'SM', 'A', '08:00'), { start: '17:00', end: '18:30' }, S);
    expect(twinOf(rows(o), find(rows(o), 'SM', 'B', '10:00')).key).toBe('SM_A@08:00');
    const off = cancelRows({}, {}, rows(), [find(rows(), 'SM', 'A', '08:00')], 'show', S);
    expect(twinOf(rows(off), find(rows(off), 'SM', 'B', '10:00'))).toBeNull();
  });
  it('checks exams against the timetable as it will be', () => {
    const o = editRow({}, {}, rows(), find(rows(), 'MOS', 'All', '12:00'), { type: 'exam', start: '10:30', end: '11:30' }, S);
    const exams = x => allClashes(CLASSES, x, {}).filter(c => c.kind === 'exam').map(c => c.b.key);
    expect(exams({})).toEqual([]);
    expect(exams(o)).toEqual(['MAA_A@10:00', 'SM_B@10:00']);
    expect(exams(cancelRows(o, {}, rows(o), [find(rows(o), 'MAA', 'A', '10:00')], 'show', S))).toEqual(['SM_B@10:00']);
  });
  it('counts a day and finds its week', () => {
    const o = cancelRows(add(), {}, rows(add()), [find(rows(add()), 'MOS', 'All', '12:00')], 'show', S);
    expect(dayCounts(rows(o))).toEqual({ classes: 6, cancelled: 1, added: 1, rooms: 0, times: 0, changed: 2 });
    expect([weekOf(D)[0], weekOf('2026-12-27')[0], weekOf(D)[6]]).toEqual(['2026-12-21', '2026-12-21', '2026-12-27']);
  });
});
