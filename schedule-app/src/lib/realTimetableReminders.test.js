import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, webcrypto } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import * as copy from '../../supabase/functions/_shared/notificationCopy.js';
import * as presentation from '../../supabase/functions/_shared/pushPresentation.ts';
import * as coverage from '../../supabase/functions/_shared/scheduleNoticeCoverage.js';
import * as diwali from '../../supabase/functions/_shared/diwali.js';
import * as scheduleNormalize from '../../supabase/functions/_shared/scheduleNormalize.js';
import * as overrides from '../../supabase/functions/_shared/overrides.js';
// Real Term V timetable (archived 2026-12-18) — these cases pin its rows.
import { CLASSES, COMBINED_SECTIONS, LEGEND } from '../data/archive/term5.js';
import { buildCalendar, calendarEvents } from '../../api/calendar.js';
import { filterEventsForExport } from './calendarExport.js';
import { matchingSessionCard, pushSessionFromParams } from './pushDeepLink.js';
import { fetchSchedule } from './sheet.js';
import * as snapshotRooms from './scheduleSnapshotRooms.js';
import * as sessionMoves from './sessionMoves.js';

// Run the real Edge Function entrypoints with isolated storage/provider doubles.
function database(tables, { failInsert = false, rpcErrors = {}, tableErrors = {} } = {}) {
  return {
    tables,
    rpc: async name => (rpcErrors[name] ? { data: null, error: { message: rpcErrors[name] } } : { data: [], error: null }),
    from(table) {
      let op = 'select', values, single = false;
      const filters = [];
      const query = {
        select: () => query, order: () => query, limit: () => query, or: () => query,
        eq: (key, value) => { filters.push(row => row[key] === value); return query; },
        is: (key, value) => { filters.push(row => (row[key] ?? null) === value); return query; },
        gt: (key, value) => { filters.push(row => row[key] > value); return query; },
        gte: (key, value) => { filters.push(row => row[key] >= value); return query; },
        lt: (key, value) => { filters.push(row => row[key] < value); return query; },
        lte: (key, value) => { filters.push(row => row[key] <= value); return query; },
        in: (key, value) => { filters.push(row => value.includes(row[key])); return query; },
        maybeSingle: () => { single = true; return query; },
        upsert: rows => { op = 'insert'; values = rows; return query; },
        update: row => { op = 'update'; values = row; return query; },
        delete: () => { op = 'delete'; return query; },
        then(resolve, reject) {
          try {
            if (tableErrors[table]) return Promise.resolve({ data: null, error: { message: tableErrors[table] } }).then(resolve, reject);
            const all = tables[table] ||= [];
            let selected = all.filter(row => filters.every(filter => filter(row)));
            if (op === 'insert') {
              if (failInsert && table === 'notifications') return Promise.resolve({ data: null, error: { message: 'Inbox unavailable' } }).then(resolve, reject);
              selected = (Array.isArray(values) ? values : [values]).filter(row => !all.some(old => row.id ? old.id === row.id : old.user_id === row.user_id && old.dedup_key === row.dedup_key));
              selected = selected.map((row, index) => ({ id: `new-${all.length + index}`, ...row }));
              all.push(...selected);
            } else if (op === 'update') selected.forEach(row => Object.assign(row, values));
            else if (op === 'delete') tables[table] = all.filter(row => !selected.includes(row));
            return Promise.resolve({ data: single ? selected[0] || null : selected, error: null }).then(resolve, reject);
          } catch (error) { return Promise.reject(error).then(resolve, reject); }
        },
      };
      return query;
    },
  };
}

// Evaluate a real TypeScript module (strip types, rewrite exports) inside a vm.
function loadTsModule(path, sandbox) {
  const source = readFileSync(new URL(`../../supabase/functions/${path}`, import.meta.url), 'utf8');
  const names = [];
  const code = stripTypeScriptTypes(source)
    .replace(/export (async )?function (\w+)/g, (_m, a, name) => { names.push(name); return `${a || ''}function ${name}`; })
    .replace(/import (.+?) from ["'](.+?)["'];/g, (_m, bindings, id) => `const ${bindings} = require(${JSON.stringify(id)});`)
    + `\nObject.assign(exports, { ${names.join(', ')} });`;
  const exports = {};
  vm.runInNewContext(code, { ...sandbox, exports });
  return exports;
}

async function invoke(name, db, body = {}, { env = {}, headers = { 'x-push-key': 'test-secret' }, allowErrors = false } = {}) {
  let handler;
  const errors = [];
  const push = { setVapidDetails() {}, sendNotification: vi.fn().mockResolvedValue(undefined) };
  const source = readFileSync(new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8');
  const code = stripTypeScriptTypes(source).replace(/import (.+?) from ["'](.+?)["'];/g, (_match, bindings, id) => `const ${bindings} = require(${JSON.stringify(id)});`);
  const denoEnv = { get: key => ({ PUSH_ADMIN_SECRET: 'test-secret', VAPID_PUBLIC_KEY: 'test-public', VAPID_PRIVATE_KEY: 'test-private', ...env })[key] };
  const base = { Deno: { env: denoEnv }, TextEncoder, Request, Response, console: { log() {}, error() {} } };
  let auth;
  const requireMock = id => {
    if (id.includes('supabase-js')) return { createClient: () => db };
    if (id.includes('web-push')) return push;
    if (id.includes('notificationCopy')) return copy;
    if (id.includes('pushPresentation')) return presentation;
    if (id.includes('scheduleNoticeCoverage')) return coverage;
    if (id.includes('diwali.js')) return diwali;
    if (id.includes('scheduleNormalize')) return scheduleNormalize;
    if (id.includes('scheduleSnapshotRooms')) return snapshotRooms;
    if (id.includes('sessionMoves')) return sessionMoves;
    if (id.includes('overrides.js')) return overrides;
    if (id.includes('_shared/auth')) return auth ||= loadTsModule('_shared/auth.ts', { ...base, require: requireMock });
    throw new Error(`Unexpected import ${id}`);
  };
  vm.runInNewContext(code, {
    exports: {}, module: { exports: {} },
    require: requireMock,
    Deno: { env: denoEnv, serve: fn => { handler = fn; } },
    Date, Response, Request, URL, URLSearchParams, AbortSignal, crypto: webcrypto, TextEncoder,
    fetch: async url => (String(url).startsWith('https://api.clerk.com/') ? db.clerk(new URL(url)) : { ok: true, json: async () => db.feed }),
    console: { log() {}, error: (...args) => errors.push(args) },
  });
  const response = await handler(new Request('https://local.invalid', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  if (!allowErrors) expect(errors).toEqual([]);
  return { response, push, errors };
}


// ── Real-timetable integration: the shipped snapshot feeds class-reminders ──
const USERS = [
  { user_id: 'a-student', courses: { BAV: 'A', MDT: 'Single', SDM: 'Single' } },
  { user_id: 'b-student', courses: { BAV: 'B', MDT: 'Single' } },
  { user_id: 'unenrolled', courses: {} },
];
const IST = (date, hhmm) => new Date(new Date(`${date}T${hhmm}:00Z`).getTime() - 330 * 60_000);
const normalized = scheduleNormalize.normalizeClasses(CLASSES, { legend: LEGEND, combinedSections: COMBINED_SECTIONS });

function world({ flags = {}, users = USERS, prefs = [], tableErrors } = {}) {
  const db = database({
    schedule_cache: [], system_config: [{ id: 'global', flags }],
    profiles: users.map(u => ({ user_id: u.user_id, courses: u.courses })),
    push_subscriptions: users.map(u => ({ user_id: u.user_id })), push_prefs: prefs,
  }, { tableErrors });
  db.feed = { CLASSES, LEGEND, COMBINED_SECTIONS };
  return db;
}
const run = (db, options) => invoke('class-reminders', db, {}, { env: { FEED_URL: 'https://feed.invalid/x' }, ...options });
const enrolledIn = (users, cls) => users.filter(u => u.courses[cls.code] && (cls.section === 'Single' || cls.section === 'All' || u.courses[cls.code] === cls.section)).map(u => u.user_id).sort();

describe('class-reminders against the real snapshot timetable', () => {
  it('sends a reminder 30 min before a real class to exactly the enrolled students', async () => {
    const date = '2026-12-08';
    const target = normalized.find(c => c.date === date && c.type === 'class' && c.section === 'A' && c.code === 'BAV' && c.start === '12:00');
    expect(target).toBeTruthy();
    const expected = enrolledIn(USERS, target);
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(USERS.length); // section filter really bites
    vi.useFakeTimers(); vi.setSystemTime(IST(date, '11:30'));
    const db = world();
    await run(db);
    const mine = db.tables.notifications.filter(n => n.type === 'class_reminder' && n.dedup_key === `class:${date}:BAV:A:12:00`);
    expect(mine.map(n => n.user_id).sort()).toEqual(expected);
    expect(mine[0].data).toMatchObject({ code: 'BAV', section: 'A', date, start: '12:00', lead: 30, room: 'A01' });
    // every reminder this run belongs to a class that actually starts at 12:00 for that user
    for (const n of db.tables.notifications.filter(n => n.type === 'class_reminder')) {
      const u = USERS.find(x => x.user_id === n.user_id);
      const cls = normalized.find(c => c.date === date && c.code === n.data.code && c.section === n.data.section && c.start === n.data.start);
      expect(enrolledIn([u], cls)).toEqual([u.user_id]);
      expect(n.data.start).toBe('12:00');
    }
    const count = db.tables.notifications.length;
    await run(db);
    expect(db.tables.notifications).toHaveLength(count); // cron re-run is idempotent
  });

  it('sends an opted-in after-class check-in once, skipping opted-out and already-marked students', async () => {
    const date = '2026-12-08';
    const target = normalized.find(c => c.date === date && c.type === 'class' && c.code === 'MDT' && c.section === 'Single' && c.start === '18:30');
    expect(target?.end).toBeTruthy();
    const key = `${date}_${target.start}_MDT_Single`;
    const optIn = { attendance_check: { push: true } };
    const prefs = [{ user_id: 'a-student', prefs: optIn }, { user_id: 'b-student', prefs: optIn }];
    vi.useFakeTimers(); vi.setSystemTime(IST(date, target.end));
    const db = world({ prefs });
    db.tables.attendance = [{ user_id: 'b-student', session_key: key, status: 'present' }]; // b already marked
    await run(db);
    const checks = db.tables.notifications.filter(n => n.type === 'attendance_check');
    expect(checks.map(n => n.user_id)).toEqual(['a-student']);
    expect(checks[0]).toMatchObject({ dedup_key: `attend:${key}`, url: '/?view=attendance' });
    expect(checks[0].data).toMatchObject({ code: 'MDT', session_key: key, date });
    await run(db);
    expect(db.tables.notifications.filter(n => n.type === 'attendance_check')).toHaveLength(1); // idempotent
  });

  it('sends an opted-in Sunday 7 PM weekly digest with per-day counts and exams, once', async () => {
    const sunday = '2026-12-06';
    const user = USERS[0];
    const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'];
    const lessons = normalized.filter(c => days.includes(c.date) && c.type === 'class' && enrolledIn([user], c).length);
    vi.useFakeTimers(); vi.setSystemTime(IST(sunday, '19:00'));
    const db = world({ prefs: [{ user_id: user.user_id, prefs: { weekly_digest: { push: true } } }] });
    await run(db);
    const digests = db.tables.notifications.filter(n => n.type === 'weekly_digest');
    expect(digests.map(n => n.user_id)).toEqual([user.user_id]); // opted-out students get nothing
    expect(digests[0]).toMatchObject({ dedup_key: 'weekly:2026-12-07', url: '/?view=week' });
    expect(digests[0].title).toBe(`Your week ahead: ${lessons.length} class${lessons.length === 1 ? '' : 'es'}`);
    expect(digests[0].body).toMatch(/^Mon \d+ · Tue \d+ · Wed \d+ · Thu \d+ · Fri \d+ · Sat \d+/);
    expect(digests[0].body).toMatch(/exam/); // SDM end-term falls in this week
    await run(db);
    expect(db.tables.notifications.filter(n => n.type === 'weekly_digest')).toHaveLength(1);
  });

  it('sends no weekly digest on other days or other times', async () => {
    const prefs = [{ user_id: 'a-student', prefs: { weekly_digest: { push: true } } }];
    for (const [date, at] of [['2026-12-07', '19:00'], ['2026-12-06', '18:00']]) {
      vi.useFakeTimers(); vi.setSystemTime(IST(date, at));
      const db = world({ prefs });
      await run(db);
      expect((db.tables.notifications || []).some(n => n.type === 'weekly_digest'), `${date} ${at}`).toBe(false);
      vi.useRealTimers();
    }
  });

  it('sends no check-in without opt-in or when attendance is switched off', async () => {
    const date = '2026-12-08';
    const target = normalized.find(c => c.date === date && c.code === 'MDT' && c.start === '18:30');
    vi.useFakeTimers(); vi.setSystemTime(IST(date, target.end));
    const noOptIn = world();
    await run(noOptIn);
    expect((noOptIn.tables.notifications || []).some(n => n.type === 'attendance_check')).toBe(false);
    const off = world({ flags: { enableAttendance: false }, prefs: [{ user_id: 'a-student', prefs: { attendance_check: { push: true } } }] });
    await run(off);
    expect((off.tables.notifications || []).some(n => n.type === 'attendance_check')).toBe(false);
  });

  it('also reminds Single-section (combined) classes at their real start', async () => {
    const date = '2026-12-08';
    const target = normalized.find(c => c.date === date && c.type === 'class' && c.section === 'Single' && c.code === 'MDT' && c.start === '18:30');
    expect(target).toBeTruthy();
    vi.useFakeTimers(); vi.setSystemTime(IST(date, '18:00'));
    const db = world();
    await run(db);
    const got = db.tables.notifications.filter(n => n.dedup_key === `class:${date}:MDT:Single:18:30`).map(n => n.user_id).sort();
    expect(got).toEqual(enrolledIn(USERS, target));
    expect(got.length).toBeGreaterThan(0);
  });

  it('never sends class_reminder for end-term exams (window 2026-12-11..20) or exam rows', async () => {
    const window = normalized.filter(c => c.date >= '2026-12-11' && c.date <= '2026-12-20' && c.code);
    expect(window.length).toBeGreaterThan(0);
    expect(window.every(c => c.type === 'exam')).toBe(true); // snapshot "classes" were reclassified
    for (const date of [...new Set(window.map(c => c.date))]) {
      for (const c of window.filter(x => x.date === date)) {
        const [h, m] = c.start.split(':').map(Number);
        const t = h * 60 + m - 30;
        vi.useFakeTimers(); vi.setSystemTime(IST(date, `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`));
        const db = world();
        await run(db);
        expect((db.tables.notifications || []).filter(n => n.type === 'class_reminder'), `${date} ${c.code} ${c.start}`).toEqual([]);
        vi.useRealTimers();
      }
    }
  });

  it('does not remind for the feed\'s code-less END TERM exam rows either', async () => {
    const exam = CLASSES.find(c => c.type === 'exam' && /END/i.test(c.name) && c.date === '2026-11-16');
    expect(exam).toBeTruthy();
    vi.useFakeTimers(); vi.setSystemTime(IST(exam.date, '14:00'));
    const db = world();
    await run(db);
    expect((db.tables.notifications || []).filter(n => n.type === 'class_reminder')).toEqual([]);
  });

  it('counts the exam in the morning summary instead of a class on end-term days', async () => {
    const date = '2026-12-12';
    const exam = normalized.find(c => c.date === date && c.code === 'SDM');
    expect(exam.type).toBe('exam');
    const user = USERS.find(u => u.courses.SDM);
    vi.useFakeTimers(); vi.setSystemTime(IST(date, '07:20'));
    const db = world({ users: [user], prefs: [{ user_id: user.user_id, daily_summary: true, summary_time: '07:20' }] });
    await run(db);
    const summary = db.tables.notifications.find(n => n.type === 'daily_summary');
    expect(summary, 'summary exists').toBeTruthy();
    expect(summary.title).toMatch(/exam/i);
    expect(db.tables.notifications.some(n => n.type === 'class_reminder')).toBe(false);
  });

  it('turns an admin-added class override into a reminder for enrolled students only', async () => {
    const date = '2026-12-09';
    const enrolled = USERS[0], other = USERS[1];
    const users = [{ ...enrolled, courses: { ...enrolled.courses, ADDX: 'A' } }, { ...other, courses: { ...other.courses, ADDX: 'B' } }, { user_id: 'nobody', courses: {} }];
    vi.useFakeTimers(); vi.setSystemTime(IST(date, '16:30'));
    const flags = { classOverrides: { [date]: { ADDX_A: { name: 'Guest Lecture', start: '17:00', end: '18:00', room: 'Aud-1', type: 'class' } } } };
    const db = world({ flags, users });
    await run(db);
    const added = db.tables.notifications.filter(n => n.dedup_key === `class:${date}:ADDX:A:17:00`);
    expect(added.map(n => n.user_id)).toEqual([enrolled.user_id]);
    expect(added[0].data).toMatchObject({ code: 'ADDX', section: 'A', start: '17:00', room: 'Aud-1' });
  });

  it('honours admin overrides on real classes: cancel suppresses the reminder and alerts, a time move shifts it', async () => {
    const date = '2026-12-08';
    vi.useFakeTimers(); vi.setSystemTime(IST(date, '11:30'));
    const cancelled = world({ flags: { classOverrides: { [date]: { 'BAV_A@12:00': { type: 'cancelled', cancellationVisibility: 'show' } } } } });
    await run(cancelled);
    expect(cancelled.tables.notifications.some(n => n.dedup_key === `class:${date}:BAV:A:12:00`)).toBe(false);
    const cancelRows = cancelled.tables.notifications.filter(n => n.type === 'class_cancelled');
    expect(cancelRows.length).toBeGreaterThan(0);
    expect(cancelRows.every(n => n.dedup_key === `cancel:${date}:BAV:A@12:00`)).toBe(true);
    expect(cancelRows.map(n => n.user_id).sort()).toEqual(enrolledIn(USERS, { code: 'BAV', section: 'A' }));
    vi.useFakeTimers(); vi.setSystemTime(IST(date, '11:45'));
    const moved = world({ flags: { classOverrides: { [date]: { 'BAV_A@12:00': { start: '12:15', end: '13:45' } } } } });
    await run(moved); // 12:15 start -> 30 min lead fires at 11:45
    expect(moved.tables.notifications.filter(n => n.dedup_key === `class:${date}:BAV:A:12:15`).length).toBe(enrolledIn(USERS, { code: 'BAV', section: 'A' }).length);
  });

  it('holds schedule-dependent jobs on a failed config read and still sends due social jobs', async () => {
    const date = '2026-12-08';
    vi.useFakeTimers(); vi.setSystemTime(IST(date, '11:30'));
    const user = USERS[0];
    const db = world({
      users: [user],
      prefs: [{ user_id: user.user_id, daily_summary: true, summary_time: '11:30' }],
      tableErrors: { system_config: 'Config unavailable' },
    });
    db.tables.meetups = [{ id: 'lunch', title: 'Lunch', cancelled: false, created_by: user.user_id, starts_at: IST(date, '11:40').toISOString(), version: 1 }];
    db.tables.scheduled_nudges = [{ id: 'nudge', user_id: user.user_id, about_name: 'Classmate', fire_at: IST(date, '11:30').toISOString() }];
    const result = await run(db, { allowErrors: true });
    expect(result.errors).toEqual([['class-reminders: skipping config-dependent notifications —', 'Config unavailable']]);
    expect(db.tables.notifications.map(row => row.type).sort()).toEqual(['free_nudge', 'meetup_reminder']);
  });

  it('retains combined-section metadata but strips the legacy bulk roster from the cache', async () => {
    vi.useFakeTimers(); vi.setSystemTime(IST('2026-12-08', '11:30'));
    const db = world();
    db.feed = { CLASSES, LEGEND, STUDENTS: { "test-fixture": { CRM: "Single" } } };
    await run(db);
    expect(db.tables.schedule_cache[0].payload.COMBINED_SECTIONS).toEqual(['CRM']);
    expect(db.tables.schedule_cache[0].payload).not.toHaveProperty('STUDENTS');
  });

  it('agrees on the moved effective session across browser export, live calendar, and reminder push', async () => {
    const date = '2026-12-08';
    vi.useFakeTimers(); vi.setSystemTime(IST(date, '11:45'));
    const bundledRow = CLASSES.find(row => row.code === 'BAV' && row.section === 'A' && row.date === date && row.start === '12:00');
    // Room kept on the row: the browser's room backfill reads the bundled LIVE
    // snapshot (Term VI now), which has no Term V BAV rows to borrow from.
    const original = { ...bundledRow };
    const feed = { CLASSES: [original], LEGEND, COMBINED_SECTIONS };
    const classOverrides = { [date]: { 'BAV_A@12:00': { start: '12:15', end: '13:45' } } };
    let browserSchedule;
    vi.stubGlobal('fetch', async () => Response.json(feed));
    try {
      browserSchedule = await fetchSchedule();
    } finally {
      vi.unstubAllGlobals();
    }
    const effective = overrides.applyClassOverrides(
      browserSchedule.CLASSES,
      classOverrides,
    );
    const browser = filterEventsForExport(effective, { BAV: 'A' }, { timeframe: 'all', legend: LEGEND });
    const query = { courses: 'BAV', sections: 'BAV:A' };
    const live = calendarEvents(feed, query, classOverrides);
    expect(live).toHaveLength(1);
    expect(browser[0]).toMatchObject({ start: '12:15', room: 'A01' });
    expect(live[0]).toMatchObject({ start: browser[0].start, room: browser[0].room });
    const ics = buildCalendar(live, query);
    expect(ics).toContain('UID:20261208-BAV-120000-A@termflow.tech');
    expect(ics).toContain('LOCATION:A01');

    const db = world({ flags: { classOverrides }, users: [USERS[0]] });
    db.feed = feed;
    await run(db);
    const reminder = db.tables.notifications[0];
    expect(reminder.data).toMatchObject({ start: live[0].start, room: live[0].room, original_start: '12:00' });
    const { url } = presentation.buildPushPayload(reminder);
    expect(pushSessionFromParams(new URL(url, 'https://app.invalid').searchParams)).toMatchObject({
      date, code: 'BAV', section: 'A', start: '12:15', originalStart: '12:00',
    });
  });
});

// ── Clash sessions: moved classes and the evening-before reminder ──
describe('class-reminders for clashing sessions', () => {
  const TERM = { number: 'VI', start: '2026-12-21' };
  const row = (code, section, session, date, start, end) => ({ type: 'class', code, name: code, section, session, date, start, end, room: `R-${section}` });
  const feed = {
    TERM, LEGEND: { SA: { name: 'SA' }, FRM: { name: 'FRM' } }, COMBINED_SECTIONS: ['FRM'],
    CLASSES: [
      row('SA', 'A', '5 (Prof. X)', '2027-01-06', '10:00', '11:30'),
      row('SA', 'B', '5 (Prof. Y)', '2027-01-06', '14:30', '16:00'),
      row('SA', 'A', '6 (Prof. X)', '2027-01-08', '10:00', '11:30'),
      row('SA', 'B', '6 (Prof. Y)', '2027-01-07', '14:30', '16:00'),
      row('FRM', 'Single', '3', '2027-01-06', '10:00', '11:30'),
      row('FRM', 'Single', '4', '2027-01-08', '10:00', '11:30'),
    ],
  };
  const flag = (session, date) => ({ date, code: 'SA', session, section: 'A' });
  const BOTH = [flag('5 (Prof. X)', '2027-01-06'), flag('6 (Prof. X)', '2027-01-08')];
  const sha = email => createHash('sha256').update(email).digest('hex');
  const courses = extra => ({ SA: 'A', FRM: 'Single', ...extra });
  const saved = value => ({ _sessionMoves: { term: 'VI', moves: [], dismissed: [], ...value } });
  const move5 = { code: 'SA', session: '5', from: 'A', to: 'B' };

  async function clashWorld(users, { prefs = [], flags = {} } = {}) {
    const db = world({ users, prefs, flags });
    db.feed = feed;
    const listed = {};
    for (const u of users) if (u.flags) listed[sha(`${u.user_id}@example.test`)] = u.flags;
    db.tables.student_allocation_rosters = [{ term_start: TERM.start, clash_flags: listed }];
    db.clerk = vi.fn(async url => ({
      ok: true, json: async () => url.searchParams.getAll('user_id').map(id => ({
        id, primary_email_address_id: 'e1',
        email_addresses: [{ id: 'e1', email_address: `${id.toUpperCase()}@Example.test`, verification: { status: users.find(u => u.user_id === id).unverified ? 'unverified' : 'verified' } }],
      })),
    }));
    return db;
  }
  const go = (db, date, at, options = {}) => {
    vi.useFakeTimers(); vi.setSystemTime(IST(date, at));
    return run(db, { env: { FEED_URL: 'https://feed.invalid/x', CLERK_SECRET_KEY: 'test-clerk' }, ...options });
  };
  const clashes = db => (db.tables.notifications || []).filter(n => n.type === 'clash_reminder');

  it('reminds a moved student for the other section, and the tap finds the class', async () => {
    const db = await clashWorld([
      { user_id: 'moved', courses: courses(saved({ moves: [move5] })) },
      { user_id: 'stayed', courses: courses() },
    ]);
    await go(db, '2027-01-06', '09:30');
    const sa = () => db.tables.notifications.filter(n => n.type === 'class_reminder' && n.data.code === 'SA').map(n => n.user_id);
    expect(sa()).toEqual(['stayed']);
    await go(db, '2027-01-06', '14:00');
    expect(sa()).toEqual(['stayed', 'moved']);
    const reminder = db.tables.notifications.at(-1);
    expect(reminder.body).toContain('Section B');
    const target = pushSessionFromParams(new URL(presentation.buildPushPayload(reminder).url, 'https://app.invalid').searchParams);
    const mine = sessionMoves.applySessionMoves(feed.CLASSES, [move5]).filter(c => c.code === 'SA' && c.section === 'A');
    const cards = mine.map(c => ({ dataset: { classKey: `${c.date}-${c.code}-${c.start}`, classSection: c.section, classOriginalStart: c.start } }));
    expect(matchingSessionCard(cards, target)?.dataset.classKey).toBe('2027-01-06-SA-14:30');
  });

  it('still follows moves when the live feed is down and the cached copy is used', async () => {
    const db = await clashWorld([{ user_id: 'moved', courses: courses(saved({ moves: [move5] })) }]);
    await go(db, '2027-01-06', '08:00'); // fills the cache
    db.feed = {};
    await go(db, '2027-01-06', '14:00');
    expect(db.tables.notifications.filter(n => n.data.code === 'SA')).toHaveLength(1);
  });

  it('tells every listed student who has not decided, once, the evening before', async () => {
    const db = await clashWorld([
      { user_id: 'undecided', courses: courses(), flags: BOTH },
      { user_id: 'moved', courses: courses(saved({ moves: [move5] })), flags: BOTH },
      { user_id: 'ignored', courses: courses(saved({ dismissed: ['SA|5'] })), flags: BOTH },
      { user_id: 'notlisted', courses: courses() },
      { user_id: 'optedout', courses: courses(), flags: BOTH },
      { user_id: 'unverified', courses: courses(), flags: BOTH, unverified: true },
      { user_id: 'sectionb', courses: { SA: 'B' }, flags: BOTH },
      { user_id: 'nodevice', courses: courses(), flags: BOTH },
      { user_id: 'lastterm', courses: { OLD: 'A', _enrolledTerm: 'V' }, flags: BOTH },
      { user_id: 'dropped', courses: { FRM: 'Single', _enrolledTerm: 'VI' }, flags: BOTH },
    ], { prefs: [{ user_id: 'optedout', class_reminders: false }] });
    db.tables.push_subscriptions = db.tables.push_subscriptions.filter(s => s.user_id !== 'nodevice');
    await go(db, '2027-01-05', '19:55');
    expect(clashes(db)).toHaveLength(0);
    expect(db.clerk).not.toHaveBeenCalled();
    await go(db, '2027-01-05', '20:00');
    expect(clashes(db).map(n => n.user_id)).toEqual(['undecided', 'optedout', 'nodevice', 'lastterm']);
    // Reminders switched off: in the inbox, never pushed.
    expect(clashes(db).filter(n => n.data.silent).map(n => n.user_id)).toEqual(['optedout']);
    expect(clashes(db)[0]).toMatchObject({
      title: 'SA-5 clashes tomorrow',
      body: 'Attend with Section B · tomorrow, 2:30 PM · Room R-B.\nOpen TermFlow to move it.',
      dedup_key: 'clash:2027-01-06',
    });
    expect(clashes(db)[0].data.expires_at).toBe('2027-01-06T04:30:00.000Z');
    expect(db.clerk.mock.calls[0][0].searchParams.getAll('user_id')).toEqual(['undecided', 'moved', 'notlisted', 'optedout', 'unverified', 'nodevice', 'lastterm']);
    await go(db, '2027-01-05', '20:05');
    expect(clashes(db)).toHaveLength(4);
    await go(db, '2027-01-05', '20:20');
    expect(clashes(db)).toHaveLength(4);
  });

  it('goes out before the other section when that comes first, and not again after', async () => {
    const db = await clashWorld([{ user_id: 'undecided', courses: courses(), flags: [BOTH[1]] }]);
    await go(db, '2027-01-06', '20:00');
    expect(clashes(db)).toHaveLength(1);
    expect(clashes(db)[0].title).toBe('SA-6 clashes on Fri, 8 Jan');
    await go(db, '2027-01-07', '20:00');
    expect(clashes(db)).toHaveLength(1);
  });

  it('still leaves the note when nobody has a device', async () => {
    const db = await clashWorld([{ user_id: 'nodevice', courses: courses(), flags: BOTH }]);
    db.tables.push_subscriptions = [];
    await go(db, '2027-01-05', '20:00');
    expect(clashes(db)).toHaveLength(1);
  });

  it('tells a moved student when the sheet stops listing the clash', async () => {
    const moved = extra => courses(saved({ moves: [{ ...move5, ...extra }] }));
    const users = [
      { user_id: 'removed', courses: moved(), flags: [BOTH[1]] },
      { user_id: 'nolongerlisted', courses: moved() },
      { user_id: 'kept', courses: moved({ kept: true }) },
      { user_id: 'stilllisted', courses: moved(), flags: BOTH },
      { user_id: 'unverified', courses: moved(), unverified: true },
    ];
    const db = await clashWorld(users);
    await go(db, '2027-01-05', '20:00');
    await go(db, '2027-01-05', '20:05');
    expect(clashes(db).map(n => n.user_id)).toEqual(['removed', 'nolongerlisted']);
    expect(clashes(db)[0]).toMatchObject({
      title: 'SA-5 no longer clashes',
      body: "You're still set for Section B, tomorrow, 2:30 PM. Your Section A has it tomorrow, 10:00 AM.\nOpen TermFlow to go back or stay.",
      dedup_key: 'clash-removed:2027-01-06',
    });
    // An empty list is a failed import, not every clash being fixed at once.
    const empty = await clashWorld([{ user_id: 'moved', courses: moved() }]);
    await go(empty, '2027-01-05', '20:00');
    expect(clashes(empty)).toHaveLength(0);
  });

  it('says nothing when the clashing session is cancelled', async () => {
    const db = await clashWorld([{ user_id: 'undecided', courses: courses(), flags: [BOTH[0]] }],
      { flags: { classOverrides: { '2027-01-06': { 'SA_A@10:00': { type: 'cancelled' } } } } });
    await go(db, '2027-01-05', '20:00');
    expect(clashes(db)).toHaveLength(0);
  });

  it('skips only the clash reminder when the account lookup fails', async () => {
    const db = await clashWorld([{ user_id: 'undecided', courses: courses(), flags: BOTH }],
      { prefs: [{ user_id: 'undecided', daily_summary: true, summary_time: '20:00' }] });
    db.clerk = async () => ({ ok: false, status: 503 });
    const { errors } = await go(db, '2027-01-05', '20:00', { allowErrors: true });
    expect(errors).toHaveLength(1);
    expect(db.tables.notifications.map(n => n.type)).toEqual(['daily_summary']);
  });

  it('combines several clashes and handles a missing other section', () => {
    const own = sessionMoves.clashSuggestions(feed.CLASSES.filter(c => !(c.section === 'B' && c.date === '2027-01-07')), courses(), BOTH, { todayISO: '2027-01-05' });
    expect(copy.clashReminderCopy(own, '2027-01-05')).toEqual({
      title: '2 of your sessions clash',
      body: 'SA-5: attend with Section B · tomorrow, 2:30 PM · Room R-B\nSA-6: Section B has no matching session yet, so check with your CR\nOpen TermFlow to sort them out.',
    });
  });
});
