import { describe, expect, it } from 'vitest';
import { actionName, busiestAdmins, busiestHours, coverageRows, dayUsers, featureUse, findLogs, hourName, isOwnUse, jobState, joinLogs, longestGap, presenceRows, sectionCounts, serviceRows, shade, switchUse } from './reports.js';

const now = Date.parse('2026-12-24T09:00:00+05:30');
const user = (name, section, hours, seen) => ({ name, section, hours, seenTs: Date.parse(seen), firstSeenTs: Date.parse(seen) - 3600000, heartbeatCount: 2 });
const day = { label: 'Thu', isoDate: '2026-12-24', users: [user('Zoya', 'A', [8], '2026-12-24T08:10:00+05:30'), user('Arun', 'B', [7, 8], '2026-12-24T08:30:00+05:30'), user('Mia', '—', [6], '2026-12-24T06:30:00+05:30'), user('Bo', 'B', [6], '2026-12-24T06:00:00+05:30')] };

describe('usage', () => {
  it('names hours', () => expect([0, 9, 12, 21].map(hourName)).toEqual(['12 am', '9 am', '12 pm', '9 pm']));
  it('counts sections and leaves out students without one', () => expect(sectionCounts(day.users)).toEqual([['B', 2], ['A', 1]]));
  it('filters by hour and sorts', () => {
    expect(dayUsers(day, { hour: 8 }).map(item => item.name)).toEqual(['Arun', 'Zoya']);
    expect(dayUsers(day, { sort: 'name' }).map(item => item.name)).toEqual(['Arun', 'Bo', 'Mia', 'Zoya']);
  });
  it('exports a row for each student and day, in India time', () => expect(presenceRows([day])[1]).toEqual(['Thu', '2026-12-24', 'Arun', '07:30 am', '08:30 am', 2, '07:00;08:00', 'B']));
  it('shades hours and finds the busiest', () => {
    expect([shade(0, 100), shade(1, 100), shade(50, 100), shade(100, 100)]).toEqual([0, 1, 3, 5]);
    expect(busiestHours([[0, 5], [9, 0]], 5)).toEqual([{ day: 1, hour: 0, value: 9 }, { day: 0, hour: 1, value: 5 }]);
  });
});

describe('adoption', () => {
  const daily = Array.from({ length: 14 }, (_, index) => ({ date: `2026-12-${11 + index}` }));
  const rows = [{ feature: 'attendance_mark', activity_date: '2026-12-24', users: '4' }, { feature: 'attendance_mark', activity_date: '2026-12-11', users: 3 }, { feature: 'registro_sync', activity_date: '2026-12-20', users: 2 }, { feature: 'registro_sync', activity_date: '2026-11-30', users: 7 }];
  it('compares the two weeks for each recorded feature', () => {
    expect(featureUse(rows, daily).map(item => [item.feature, item.now, item.before])).toEqual([['attendance_mark', 4, 3], ['calendar_export', 0, 0], ['announcements_view', 0, 0], ['registro_sync', 2, 0]]);
    expect(featureUse([], daily)).toHaveLength(3);
  });
  it('tells "not recorded" apart from zero', () => {
    expect(switchUse({ key: 'enableAttendance', usageCount: 0 }, rows)).toBe(7);
    expect(switchUse({ key: 'enableMeetups', usageCount: 0 }, rows)).toBe(null);
    expect(switchUse({ key: 'enableAttendance', usageCount: null }, [])).toBe(null);
    expect(switchUse({ key: 'chat', usageCount: 5 }, rows)).toBe(5);
  });
});

it('reads attendance numbers that arrive as text', () => {
  expect(coverageRows([{ code: 'SA', section: 'A', enrolled_students: '40', students_with_marks: '10', students_without_marks: '30', risk_eligible_students: '8', at_risk_students: '2', latest_marked_session: '2026-12-23' }, { code: 'X', section: 'Single' }]))
    .toMatchObject([{ share: 25, missing: 30, eligible: 8, low: 2 }, { share: 0, enrolled: 0, latest: '' }]);
});

describe('health', () => {
  it('lists every service once, before and after checking', () => {
    const before = serviceRows(null, {});
    expect(before.map(row => row.label)).toEqual(['Database', 'Reports data', 'Scheduled push jobs', 'Class reminders', 'Push dispatcher', 'Send push', 'Timetable feed', 'Mess menu feed']);
    expect(before.every(row => row.state === '')).toBe(true);
    const checks = [{ name: 'Supabase DB', ok: true, detail: '40ms' }, { name: 'Cron jobs', ok: false, detail: 'denied' }];
    const after = serviceRows({ checks }, { mess: 'timeout', push: 'ok' });
    expect(after.filter(row => row.label === 'Scheduled push jobs')).toEqual([{ label: 'Scheduled push jobs', state: 'bad', detail: 'denied' }]);
    expect(after.find(row => row.label === 'Mess menu feed')).toMatchObject({ state: 'bad', detail: 'Took too long' });
    expect(after.find(row => row.label === 'Send push')).toMatchObject({ state: 'ok', detail: 'Working' });
    expect(serviceRows(null, { supabase: '52ms' })[0]).toMatchObject({ state: 'ok', detail: 'Answered in 52ms' });
  });
  it('says how a job is doing', () => {
    const job = { active: true, status: 'succeeded', schedule: '* * * * *', last_run: new Date(now - 60000).toISOString() };
    expect(jobState(job, now)[1]).toBe('Working');
    expect(jobState({ ...job, active: false }, now)[1]).toBe('Paused');
    expect(jobState({ ...job, last_run: null }, now)[1]).toBe('Never run');
    expect(jobState({ ...job, status: 'failed' }, now)).toEqual(['bad', 'Failed']);
    expect(jobState({ ...job, last_run: new Date(now - 3600000).toISOString() }, now)[1]).toBe('Late');
  });
  it('knows how often a job runs before calling it late', () => {
    expect(['* * * * *', '*/10 * * * *', '17 */6 * * *', '0 3 * * *', '0,30 9-11 * * *', '0 3 * * 1'].map(longestGap)).toEqual([1, 10, 360, 1440, 1290, null]);
    const cleanup = hours => jobState({ active: true, status: 'succeeded', schedule: '17 */6 * * *', last_run: new Date(now - hours * 3600000).toISOString() }, now)[1];
    expect([cleanup(4), cleanup(7)]).toEqual(['Working', 'Late']);
  });
});

describe('audit trail', () => {
  const log = (id, action, admin, details, minutes = id) => ({ id, action, admin_id: admin, details, created_at: new Date(now - minutes * 60000).toISOString() });
  const own = log(1, 'admin_table_mutation', 'a', { table: 'profiles', operation: 'UPDATE', user_id: 'a' });
  const other = log(2, 'admin_table_mutation', 'a', { table: 'profiles', operation: 'UPDATE', user_id: 'b' });
  const vote = log(3, 'admin_table_mutation', 'a', { table: 'polls', operation: 'INSERT', user_id: null });
  const removed = log(4, 'admin_table_mutation', 'a', { table: 'polls', operation: 'DELETE', user_id: null });
  const settings = log(5, 'admin_table_mutation', 'a', { table: 'app_controls', operation: 'UPDATE', user_id: 'a' });
  const reply = log(6, 'interaction:feedback_reply', 'b', { note: 'Room' });
  const all = [own, other, vote, removed, settings, reply];
  it('hides only what admins do as students', () => {
    expect(all.filter(isOwnUse).map(item => item.id)).toEqual([1, 3]);
    expect(findLogs(all).map(item => item.id)).toEqual([2, 4, 5, 6]);
    expect(findLogs(all, { own: true })).toHaveLength(6);
  });
  it('finds by plain words, name and action', () => {
    expect(findLogs(all, { search: 'feedback reply' }).map(item => item.id)).toEqual([6]);
    expect(findLogs(all, { search: 'priya', nameOf: id => (id === 'b' ? 'Priya' : id) }).map(item => item.id)).toEqual([6]);
    expect(findLogs(all, { action: 'interaction:feedback_reply' })).toEqual([reply]);
  });
  it('joins two lists without repeats, newest first', () => expect(joinLogs([reply, own], [own, other]).map(item => item.id)).toEqual([1, 2, 6]));
  it('writes actions in words', () => expect([other, removed, reply, { action: 'domain_published' }].map(actionName)).toEqual(['Changed student profile', 'Deleted poll', 'Feedback reply', 'Published changes']));
  it('ranks the last seven days', () => {
    const [first, ...rest] = busiestAdmins([...all, log(9, 'domain_published', 'c', {}, 8 * 1440)], now);
    expect(first).toMatchObject({ id: 'a', count: 5 });
    expect(first.top).toHaveLength(3);
    expect(rest.map(item => item.id)).toEqual(['b']);
  });
});
