import { expect, it } from 'vitest';
import { activityText, ago, attentionItems, freshness, menuStatus } from './home.js';
import { clashRows, clashTotals } from './clashMoves.js';

const now = Date.parse('2026-12-24T09:00:00+05:30'), today = '2026-12-24';
const good = { status: 'success', ts: '2026-12-23T00:00:00Z' };

it('warns before the last dated menu, and for a week after it', () => {
  expect(menuStatus(['2026-12-27', '2026-12-20'], today)).toMatchObject({ last: '2026-12-27', state: 'ending', daysLeft: 3 });
  expect(menuStatus(['2026-12-28'], today).state).toBe('ok');
  expect(menuStatus(['2026-12-23'], today).state).toBe('ended');
  expect(menuStatus([], today).state).toBe('weekly');
  const titles = menu => attentionItems({ menu, snapshot: good, now, today }).map(item => item.title);
  expect(titles(menuStatus(['2026-12-27'], today))).toEqual(['The mess menu ends on Sunday, 27 December']);
  expect(titles(menuStatus(['2026-12-01'], today))).toEqual([]);
});

it('lists what needs attention, worst first, and nothing when all is well', () => {
  expect(attentionItems({ menu: menuStatus([], today), snapshot: good, now, today })).toEqual([]);
  const items = attentionItems({
    menu: menuStatus([], today), snapshot: good, now, today, clashTotal: { asked: 24, open: 1 }, expiredRoles: 1,
    feedback: [{ created_at: '2026-12-24T07:00:00+05:30' }],
    clashes: [{ kind: 'room', date: '2026-12-20', room: 'A09' }, { kind: 'room', date: '2026-12-25', room: 'A01', unpublished: true, a: { code: 'SM' }, b: { code: 'SA' } }],
  });
  expect(items.map(item => item.id)).toEqual(['clash', 'roles', 'moves', 'inbox']);
  expect(items[0]).toMatchObject({ title: 'Two classes share room A01 on Fri, 25 Dec', path: 'timetable?2026-12-25' });
  expect(items[2].detail).toBe('24 were asked, 23 done');
  expect(items[3]).toMatchObject({ title: '1 open item in the inbox', detail: 'Oldest is from 2 h ago' });
});

it('keeps far-off clashes on the list without the alarm', () => {
  const clash = { kind: 'room', room: 'A02', a: { code: 'FRM' }, b: { code: 'SS' } };
  const list = dates => attentionItems({ menu: menuStatus([], today), snapshot: good, now, today, clashes: dates.map(date => ({ ...clash, date })) });
  expect(list(['2027-01-27', '2027-01-28'])).toMatchObject([{ id: 'clash', tone: 'watch', title: '2 room clashes later this term', detail: 'First: FRM and SS in A02, Wed, 27 Jan' }]);
  expect(list(['2026-12-26', '2027-01-28'])).toMatchObject([{ tone: 'risk', title: 'Two classes share room A02 on Sat, 26 Dec' }]);
});

it('never calls missing data OK', () => {
  const rows = freshness({ menu: menuStatus([], today), snapshot: good, now });
  expect(rows.map(row => row.tag?.[0] || null)).toEqual([null, null, null, null, 'OK']);
  expect(freshness({ feed: { status: 'error', ts: now }, menu: menuStatus([], today), snapshot: { status: 'failed' }, now }).filter(row => row.tag?.[1] === 'bad').map(row => row.id)).toEqual(['feed', 'snapshot']);
});

it('writes ages and activity in plain words', () => {
  expect([ago(20000), ago(5 * 60000), ago(3 * 3600000), ago(4 * 86400000), ago(NaN)]).toEqual(['just now', '5 min ago', '3 h ago', '4 days ago', 'Not known']);
  expect(activityText({ action: 'quick_room_change', details: { class: 'SM_A@08:00', date: today, room: 'A03' } })).toBe('Quick room change: SM, section A, Thu, 24 Dec, room A03');
});

it('shows who still has to move, and keeps answered requests', () => {
  const cls = (code, section, date, start, session) => ({ code, name: code, section, date, start, end: '23:00', session, type: 'class' });
  const classes = [cls('SA', 'A', '2026-12-26', '08:00', '5'), cls('SA', 'B', '2026-12-27', '08:00', '5'), cls('QSC', 'Single', '2026-12-26', '08:00', '1'), cls('SA', 'A', '2026-12-20', '08:00', '1')];
  const flags = [{ code: 'SA', session: '5 (Prof. X)', section: 'A', date: '2026-12-26' }, { code: 'SA', session: '1', section: 'A', date: '2026-12-20' }];
  const user = (user_id, extra) => ({ user_id, courses: { SA: 'A', QSC: 'Single', ...extra } });
  const rows = clashRows({
    classes, term: 'VI', today,
    students: ['open', 'moved', 'kept', 'gone'].map(user_id => ({ user_id, flags })),
    users: [user('kept', { _sessionMoves: { term: 'VI', moves: [], dismissed: ['SA|5'] } }), user('open'), user('moved', { _sessionMoves: { term: 'VI', moves: [{ code: 'SA', session: '5', from: 'A', to: 'B' }] } })],
  });
  expect(rows.map(row => [row.user.user_id, row.status, row.from, row.to, row.with.join()])).toEqual([['open', 'open', 'A', 'B', 'QSC'], ['moved', 'moved', 'A', 'B', 'QSC'], ['kept', 'kept', 'A', 'B', 'QSC']]);
  expect(clashTotals(rows)).toEqual({ asked: 3, open: 1 });
});

it('judges notification jobs at the time they were read, not by an old copy', () => {
  const cronHealth = ['class-reminders', 'dispatch'].map(jobname => ({ jobname, active: true, status: 'succeeded', last_run: new Date(now).toISOString() }));
  const later = now + 60 * 60_000, row = extra => freshness({ menu: menuStatus([], today), snapshot: good, cronHealth, now: later, ...extra }).find(item => item.id === 'push');
  expect(row({ cronAt: now }).tag).toEqual(['OK', 'good']);
  // A job that really had stopped when the list was read is still reported.
  expect(row({ cronAt: later }).tag).toEqual(['Check', 'bad']);
  expect(row({ canSeeJobs: false }).when).toBe("Your role can't see this");
});
