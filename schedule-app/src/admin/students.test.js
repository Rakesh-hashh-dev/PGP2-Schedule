import { describe, expect, it } from 'vitest';
import { setStudentSections, ADMIN_RESET_KEY } from '../lib/adminProfiles.js';
import { openFeedbackByUser, rosterRows, rosterSummary, setupChecks, studentDay, studentFlags, studentHistory, studentTimetable, upcomingExams } from './students.js';

const NOW = Date.parse('2026-12-24T03:30:00Z'), DAY = 86400000;
const cls = (code, section, start, end, extra = {}) => ({ date: '2026-12-24', type: 'class', code, name: code, section, start, end, room: 'A01', session: '1', ...extra });
const classes = [
  cls('SM', 'A', '08:00', '09:15'), cls('SM', 'B', '10:00', '11:15'), cls('SA', 'A', '10:00', '11:15'), cls('SA', 'B', '14:30', '15:45'),
  cls('DM', 'Single', '16:00', '17:15'), cls('FRM', 'A', '18:00', '19:15'), cls('FRM', 'B', '18:00', '19:15'),
  { date: '2026-12-28', type: 'exam', name: 'SM Mid Term Exam', slot: '1', start: '10:00', end: '12:00' }, { date: '2026-12-28', type: 'exam', name: 'DM Mid Term Exam', slot: '2', start: '14:00', end: '16:00' },
];
const taught = { SM: ['A', 'B'], SA: ['A', 'B'], DM: ['Single'], FRM: ['A', 'B'] }, legend = { SM: { name: 'Strategic Marketing' }, SA: {}, DM: {}, FRM: {} };
const user = courses => ({ user_id: 'u1', name: 'Asha', courses, last_seen_at: new Date(NOW - 3600000).toISOString() });
const see = (courses, overrides) => studentTimetable(user(courses), { classes, overrides, legend, taught, term: 'VI' });
const codes = rows => studentDay(rows, '2026-12-24').map(row => `${row.code}${row.section}`);

describe('what a student sees', () => {
  it('shows their own sections, joint classes, and only their exams', () => {
    const rows = see({ SM: 'A', DM: 'Single', _name: 'Asha' });
    expect(codes(rows)).toEqual(['SMA', 'DMSingle']);
    expect(upcomingExams(rows, '2026-12-24', '2027-01-23').map(row => row.name)).toEqual(['SM Mid Term Exam', 'DM Mid Term Exam']);
    expect(upcomingExams(see({ DM: 'Single' }), '2026-12-24', '2027-01-23')).toHaveLength(1);
  });
  it('shows both sections while the section is not known yet', () => expect(codes(see({ FRM: 'Single' }))).toEqual(['FRMA', 'FRMB']));
  it('applies published changes, and leaves out hidden cancellations', () => {
    const [row] = studentDay(see({ SM: 'A' }, { '2026-12-24': { 'SM_A@08:00': { room: 'A09' } } }), '2026-12-24');
    expect(row.room).toBe('A09');
    expect(studentDay(see({ SM: 'A' }, { '2026-12-24': { 'SM_A@08:00': { type: 'cancelled', cancellationVisibility: 'show' } } }), '2026-12-24')[0].cancelled).toBe(true);
    expect(codes(see({ SM: 'A' }, { '2026-12-24': { 'SM_A@08:00': { type: 'cancelled', cancellationVisibility: 'hide' } } }))).toEqual([]);
  });
  it('follows a session they attend with the other section, and marks clashes', () => {
    const clash = studentDay(see({ SM: 'B', SA: 'A' }), '2026-12-24');
    expect(clash.map(row => row.clash)).toEqual([true, true]);
    const moved = studentDay(see({ SM: 'B', SA: 'A', _sessionMoves: { term: 'VI', moves: [{ code: 'SA', session: '1', from: 'A', to: 'B' }] } }), '2026-12-24');
    expect(moved.map(row => [row.code, row.section, row.moved, row.clash])).toEqual([['SM', 'B', false, false], ['SA', 'B', true, false]]);
  });
});

describe('compared with the roster', () => {
  const state = (courses, roster) => Object.fromEntries(rosterRows(user(courses), roster, taught, legend).map(row => [row.code, row.state]));
  it('names every difference', () => {
    expect(state({ SM: 'A', SA: 'A', DM: 'Single', FRM: 'A', _droppedCodes: ['HR'], _manualSections: ['SA'] }, { SM: 'A', SA: 'B', FRM: 'B', HR: 'A', OPS: 'A' }))
      .toEqual({ SM: 'same', SA: 'chosen', DM: 'extra', FRM: 'pending', HR: 'dropped', OPS: 'pending' });
  });
  it('flags a roster section the course has no classes for, which the app ignores', () => {
    expect(state({ SM: 'A' }, { SM: 'Single' })).toEqual({ SM: 'differs' });
    expect(state({ DM: 'Single' }, { DM: 'All' })).toEqual({ DM: 'same' });
  });
  it('leaves out courses from an earlier term', () => {
    expect(state({ SM: 'A', OLD: 'B' }, { SM: 'A' })).toEqual({ OLD: 'old', SM: 'same' });
    expect(rosterSummary(rosterRows(user({ SM: 'A', OLD: 'B' }), { SM: 'A' }, taught, legend)).text).toBe('Matches the roster');
    expect(rosterSummary(rosterRows(user({ OLD: 'B' }), { SM: 'A' }, taught, legend)).text).toBe('1 waiting for them to open the app');
  });
  it('sums it up', () => {
    const text = (courses, roster) => rosterSummary(rosterRows(user(courses), roster, taught, legend)).text;
    expect(text({ SM: 'A' }, { SM: 'A' })).toBe('Matches the roster');
    expect(text({ SM: 'A', DM: 'Single' }, { SM: 'A' })).toBe('1 differs from the roster');
    expect(text({}, { SM: 'A', SA: 'B' })).toBe('2 waiting for them to open the app');
    expect(text({ SM: 'A' }, null)).toBe('Not on the roster');
  });
});

describe('the directory', () => {
  const ids = (student, options) => studentFlags(student, { taught, legend, now: NOW, ...options }).map(flag => flag.id);
  it('says what needs a look', () => {
    expect(ids(user({ SM: 'A' }))).toEqual([]);
    expect(ids({ ...user(null), last_seen_at: null }, { feedback: 2, clash: 1 })).toEqual(['clash', 'inbox', 'setup', 'never']);
    expect(ids({ ...user({ SM: 'A' }), last_seen_at: new Date(NOW - 20 * DAY).toISOString() }, { roster: { SM: 'A', SA: 'B' } })).toEqual(['inactive']);
    expect(ids(user({ SM: 'A' }), { roster: { SA: 'A' } })).toEqual(['roster']);
    expect(ids(user({ OLD: 'B' }), { roster: { SA: 'A' } })).toEqual([]);
  });
  it('counts open messages', () => {
    const open = openFeedbackByUser([{ id: 1, user_id: 'u1', status: 'pending' }, { id: 2, user_id: 'u1', status: 'pending' }, { id: 3, user_id: 'u1', status: 'resolved' }], { 2: { status: 'duplicate' } });
    expect(open.get('u1')).toEqual(['inbox/f-1']);
  });
  it('checks their setup', () => expect(setupChecks({ ...user({ SM: 'A' }), name: 'Student' }, true).map(item => item.ok)).toEqual([true, false, false, true]));
});

it('puts messages, admin actions and notifications in one list without repeats', () => {
  const list = studentHistory({
    userId: 'u1', feedback: [{ id: 7, user_id: 'u1', message: 'Hi', created_at: '2026-12-22T10:00:00Z' }, { id: 8, user_id: 'u2', message: 'No', created_at: '2026-12-22T10:00:00Z' }],
    interventions: [{ id: 3, action: 'interaction:clear_user_status', admin_id: 'a', created_at: '2026-12-23T10:00:00Z' }],
    logs: [{ id: 3, action: 'interaction:clear_user_status', created_at: '2026-12-23T10:00:00Z', details: { target_user: 'u1' } }, { id: 4, action: 'interaction:student_support_lookup', created_at: '2026-12-24T10:00:00Z', details: { user_id: 'u1' } }, { id: 5, action: 'reset_user_registro', created_at: '2026-12-21T10:00:00Z', details: { target_users: ['u1'] } }],
    notifications: [{ id: 'n', title: 'Class moved', created_at: '2026-12-24T01:00:00Z', provider_accepted: true }],
  });
  expect(list.map(item => item.id)).toEqual(['n-n', 'a-3', 'f-7', 'a-5']);
  expect(list[1].title).toBe('Cleared their status');
});

it('saves only real section changes, as deliberate picks', () => {
  const before = { SM: 'A', DM: 'Single', _manualSections: ['SA'] };
  const next = setStudentSections({ SM: 'B', DM: 'B', HR: 'A' }, taught)(before);
  expect(next).toMatchObject({ SM: 'B', DM: 'Single', _manualSections: ['SA', 'SM'] });
  expect(next.HR).toBeUndefined();
  expect(next[ADMIN_RESET_KEY].sections).toBeTruthy();
  expect(setStudentSections({ SM: 'A' }, taught)(before)).toBe(before);
  // Back on the roster's section, the course follows the roster again.
  expect(setStudentSections({ SM: 'B' }, taught, { SM: 'B' })({ ...before, _manualSections: ['SA', 'SM'] })._manualSections).toEqual(['SA']);
});
