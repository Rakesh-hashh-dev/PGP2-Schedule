import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import * as copy from '../../supabase/functions/_shared/notificationCopy.js';
import * as presentation from '../../supabase/functions/_shared/pushPresentation.ts';
import * as coverage from '../../supabase/functions/_shared/scheduleNoticeCoverage.js';
import * as diwali from '../../supabase/functions/_shared/diwali.js';
import * as scheduleNormalize from '../../supabase/functions/_shared/scheduleNormalize.js';
import * as overrides from '../../supabase/functions/_shared/overrides.js';
import { CLASSES, LEGEND, STUDENTS } from '../data/schedule.js';

// Run the real Edge Function entrypoints with isolated storage/provider doubles.
function database(tables, { failInsert = false, rpcErrors = {} } = {}) {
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
            const all = tables[table] ||= [];
            let selected = all.filter(row => filters.every(filter => filter(row)));
            if (op === 'insert') {
              if (failInsert && table === 'notifications') return Promise.resolve({ data: null, error: { message: 'Inbox unavailable' } }).then(resolve, reject);
              selected = values.filter(row => !all.some(old => old.user_id === row.user_id && old.dedup_key === row.dedup_key));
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
    if (id.includes('overrides.js')) return overrides;
    if (id.includes('_shared/auth')) return auth ||= loadTsModule('_shared/auth.ts', { ...base, require: requireMock });
    throw new Error(`Unexpected import ${id}`);
  };
  vm.runInNewContext(code, {
    exports: {}, module: { exports: {} },
    require: requireMock,
    Deno: { env: denoEnv, serve: fn => { handler = fn; } },
    Date, Response, Request, URL, URLSearchParams, AbortSignal, crypto: webcrypto, TextEncoder,
    fetch: async () => ({ ok: true, json: async () => db.feed }),
    console: { log() {}, error: (...args) => errors.push(args) },
  });
  const response = await handler(new Request('https://local.invalid', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  if (!allowErrors) expect(errors).toEqual([]);
  return { response, push, errors };
}


// ── Real-timetable integration: the shipped snapshot feeds class-reminders ──
const allStudents = Object.values(STUDENTS);
const USERS = Object.entries(STUDENTS).slice(0, 60).map(([hash, courses], i) => ({ user_id: `u${i}`, courses, hash }));
const IST = (date, hhmm) => new Date(new Date(`${date}T${hhmm}:00Z`).getTime() - 330 * 60_000);
const normalized = scheduleNormalize.normalizeClasses(CLASSES, { legend: LEGEND, allocations: allStudents });

function world({ flags = {}, users = USERS, prefs = [] } = {}) {
  const db = database({
    schedule_cache: [], system_config: [{ id: 'global', flags }],
    profiles: users.map(u => ({ user_id: u.user_id, courses: u.courses })),
    push_subscriptions: users.map(u => ({ user_id: u.user_id })), push_prefs: prefs,
  });
  db.feed = { CLASSES, LEGEND, STUDENTS };
  return db;
}
const run = (db) => invoke('class-reminders', db, {}, { env: { FEED_URL: 'https://feed.invalid/x' } });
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
});
