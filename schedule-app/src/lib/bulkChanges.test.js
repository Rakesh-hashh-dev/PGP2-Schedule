import { describe, expect, it } from 'vitest';
import { classesInRoom, moveToRoom, sessionsToShift, shiftSessions, shiftTime } from './bulkChanges.js';
import { applyClassOverrides } from './overrides.js';
import { CLASSES } from '../data/schedule.js';

const stamp = { modifiedBy: 'admin' };
const classes = [
  { date: '2027-01-04', code: 'SA', section: 'A', start: '10:00', end: '11:30', room: 'A01', type: 'class' },
  { date: '2027-01-04', code: 'SA', section: 'A', start: '16:30', end: '18:00', room: 'A02', type: 'class' },
  { date: '2027-01-05', code: 'SA', section: 'B', start: '10:00', end: '11:30', room: 'A01', type: 'class' },
  { date: '2027-01-05', code: '', name: 'TOC End Term', section: 'Single', start: '12:00', end: '13:30', room: 'A01', type: 'exam' },
  { date: '2027-01-05', code: '', name: 'Lunch', section: 'Single', start: '13:30', end: '14:30', room: 'A01', type: 'break' },
];

describe('shifting a course', () => {
  it('moves both the start and the end of every session', () => {
    const next = shiftSessions({}, sessionsToShift(classes, 'SA', '2027-01-04'), 30, stamp);
    expect(next['2027-01-04']).toEqual({ 'SA_A@10:00': { start: '10:30', end: '12:00', ...stamp }, 'SA_A@16:30': { start: '17:00', end: '18:30', ...stamp } });
    expect(next['2027-01-05']['SA_B@10:00']).toMatchObject({ start: '10:30', end: '12:00' });
  });

  it('works on the real timetable, not only on test rows', () => {
    const { code, date } = CLASSES.find(c => c.type === 'class' && c.code);
    const sessions = sessionsToShift(CLASSES, code, date);
    const next = shiftSessions({}, sessions, -15, stamp);
    expect(sessions.length).toBeGreaterThan(0);
    for (const day of Object.values(next)) for (const entry of Object.values(day)) expect(`${entry.start} ${entry.end}`).toMatch(/^\d\d:\d\d \d\d:\d\d$/);
  });

  it('starts from a time that was already changed, and keeps a class cancelled', () => {
    const before = { '2027-01-04': { SA_A: { type: 'cancelled' }, 'SA_A@10:00': { start: '11:00', end: '12:30', room: 'B07' } } };
    const next = shiftSessions(before, sessionsToShift(classes, 'SA', '2027-01-04').slice(0, 1), 15, stamp);
    expect(next['2027-01-04']['SA_A@10:00']).toMatchObject({ type: 'cancelled', start: '11:15', end: '12:45', room: 'B07' });
    expect(before['2027-01-04']['SA_A@10:00'].start).toBe('11:00');
  });

  it('leaves an unreadable time alone', () => {
    expect(shiftTime('', 30)).toBe('');
    expect(shiftTime('soon', 30)).toBe('soon');
    expect(shiftTime('23:50', 20)).toBe('00:10');
  });
});

describe('moving a room', () => {
  it('keeps an exam an exam', () => {
    const next = moveToRoom({}, classesInRoom(classes, {}, 'a01 ', '2027-01-05', '2027-01-05'), 'A04', stamp);
    const after = applyClassOverrides(classes, next).filter(c => c.date === '2027-01-05' && c.room === 'A04');
    expect(after.map(c => c.type).sort()).toEqual(['class', 'exam']);
  });

  it('goes by where classes are now, not only what the sheet says', () => {
    const changed = { '2027-01-04': { 'SA_A@10:00': { room: 'B07' }, 'SA_A@16:30': { room: 'A01', start: '17:00' } } };
    const found = classesInRoom(classes, changed, 'A01', '2027-01-04', '2027-01-04');
    expect(found.map(c => c.start)).toEqual(['16:30']);
    expect(moveToRoom(changed, found, 'A04', stamp)['2027-01-04']).toEqual({ 'SA_A@10:00': { room: 'B07' }, 'SA_A@16:30': { room: 'A04', start: '17:00', ...stamp } });
  });
});
