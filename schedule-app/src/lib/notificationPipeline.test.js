import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as copy from '../../supabase/functions/_shared/notificationCopy.js';
import * as presentation from '../../supabase/functions/_shared/pushPresentation.ts';
import * as coverage from '../../supabase/functions/_shared/scheduleNoticeCoverage.js';
import * as diwali from '../../supabase/functions/_shared/diwali.js';
import * as scheduleNormalize from '../../supabase/functions/_shared/scheduleNormalize.js';
import * as overrides from '../../supabase/functions/_shared/overrides.js';
import * as snapshotRooms from './scheduleSnapshotRooms.js';
import * as sessionMoves from './sessionMoves.js';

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
    fetch: async () => ({ ok: true, json: async () => db.feed }),
    console: { log() {}, error: (...args) => errors.push(args) },
  });
  const response = await handler(new Request('https://local.invalid', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  if (!allowErrors) expect(errors).toEqual([]);
  return { response, push, errors };
}

const SERVICE = { env: { SB_SERVICE_ROLE_KEY: 'svc-key' }, headers: { authorization: 'Bearer svc-key' } };
afterEach(() => vi.useRealTimers());
describe('notification producers and delivery', () => {
  it('rechecks campaign kill switches before dispatching a queued festive greeting', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-08T06:00:00Z'));
    const db = database({ system_config: [{ id: 'global', flags: { diwali: { greetingPush: false } } }],
      notifications: [{ id: 'festive', user_id: 'student', type: 'festive_greeting', title: 'Happy Diwali', created_at: '2026-11-08T05:55:00Z', data: { campaign: 'diwali:2026-11-08' } }],
      push_subscriptions: [{ user_id: 'student' }], push_prefs: [] });
    const { push } = await invoke('dispatch', db);
    expect(push.sendNotification).not.toHaveBeenCalled();
    expect(db.tables.notifications[0].push_delivery_state).toBe('preference_off');
  });
  it('queues only one festive greeting per subscribed opted-in student across cron runs', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-08T06:00:00Z'));
    const db = database({ schedule_cache: [{ id: 'latest', payload: { CLASSES: [] } }], system_config: [{ id: 'global', flags: {} }],
      profiles: [{ user_id: 'yes', courses: {} }, { user_id: 'no', courses: {} }, { user_id: 'unsubscribed', courses: {} }],
      push_subscriptions: [{ user_id: 'yes' }, { user_id: 'no' }], push_prefs: [{ user_id: 'no', prefs: { festive_greeting: { push: false } } }] });
    await invoke('class-reminders', db); await invoke('class-reminders', db);
    expect(db.tables.notifications).toHaveLength(1);
    expect(db.tables.notifications[0]).toMatchObject({ user_id: 'yes', type: 'festive_greeting', dedup_key: 'festival:diwali:2026-11-08' });
  });
  it('creates accurate late reminders and prioritizes the enrolled exam in the summary', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-09T08:10:00Z')); // 13:40 IST
    const cls = { date: '2026-11-09', code: 'SCA', start: '14:00', end: '15:00', section: 'A', room: 'C-104' };
    const db = database({
      schedule_cache: [{ id: 'latest', payload: { CLASSES: [cls, { ...cls, type: 'exam', start: '09:00' }, { ...cls, type: 'exam', section: 'B' }] } }],
      system_config: [{ id: 'global', flags: {} }],
      profiles: [{ user_id: 'student', courses: { SCA: 'A', _assignments: { SCA: [{ title: 'Report', dueDate: '2026-11-09' }] } } }],
      push_subscriptions: [{ user_id: 'student' }],
      push_prefs: [{ user_id: 'student', lead_minutes: 30, daily_summary: true, summary_time: '13:35' }],
    });
    await invoke('class-reminders', db);
    const rows = db.tables.notifications;
    expect(rows.find(row => row.type === 'class_reminder').title).toBe('SCA starts at 2:00 PM');
    const summary = rows.find(row => row.type === 'daily_summary');
    expect(summary.title).toBe('Today: 1 exam · 1 class');
    expect(summary.body.split('\n').slice(0, 2)).toEqual(['Exam: SCA at 9:00 AM · Room C-104', 'Due today: SCA: Report']);
    await invoke('class-reminders', db);
    expect(db.tables.notifications).toHaveLength(2); // repeated cron does not duplicate
  });

  it('retains fresh nudges on inbox failure and drops old availability nudges', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-09T08:10:00Z'));
    const db = database({
      schedule_cache: [{ id: 'latest', payload: { CLASSES: [] } }], system_config: [{ id: 'global', flags: {} }],
      profiles: [], push_subscriptions: [{ user_id: 'student' }],
      scheduled_nudges: [
        { id: 'old', user_id: 'student', about_name: 'Aarav', fire_at: '2026-11-09T06:00:00Z' },
        { id: 'fresh', user_id: 'student', about_name: 'Aarav', fire_at: '2026-11-09T08:05:00Z' },
      ],
    }, { failInsert: true });
    await invoke('class-reminders', db);
    expect(db.tables.scheduled_nudges.map(row => row.id)).toEqual(['fresh']);
  });

  it('makes legacy digest calls a no-op instead of sending a second morning summary', async () => {
    const db = database({ profiles: [{ user_id: 'student' }] });
    const { response } = await invoke('send-push', db, { mode: 'digest' }, SERVICE);
    expect(await response.json()).toMatchObject({ queued: 0 });
    expect(db.tables.notifications).toBeUndefined();
  });

  it('preserves targeted admin broadcasts', async () => {
    const db = database({ profiles: [{ user_id: 'student' }, { user_id: 'other' }] });
    await invoke('send-push', db, { title: 'Placement briefing tomorrow', body: '5:00 PM · Auditorium', target_user_id: 'student' }, SERVICE);
    expect(db.tables.notifications.map(row => row.user_id)).toEqual(['student']);
  });

  it('keeps verified session details alongside feed change text without fabricating old values', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-09T08:10:00Z'));
    const db = database({ profiles: [{ user_id: 'student', courses: { SCA: 'A' } }, { user_id: 'other', courses: { SCA: 'B' } }], push_subscriptions: [{ user_id: 'student' }, { user_id: 'other' }], system_config: [{ id: 'global', flags: { classOverrides: { '2026-11-10': { 'SCA_A@15:00': { start: '15:30', room: 'C-107' } } } } }] });
    db.feed = {
      CLASSES: [{ code: 'SCA', date: '2026-11-10', start: '15:00', section: 'A', room: 'C-106' }],
      CHANGES: [{ id: 'change-1', code: 'SCA', section: 'A', kind: 'moved', date: '2026-11-10', start: '15:00', text: 'Updated by the academic office.' }],
    };
    await invoke('schedule-diff', db, {}, { env: { FEED_URL: 'https://feed.invalid' } });
    const row = db.tables.notifications[0];
    expect(db.tables.notifications).toHaveLength(1);
    expect(row.title).toBe('SCA rescheduled to 3:30 PM');
    expect(row.body).toContain('Tomorrow · Tue, 10 Nov · 3:30 PM · Section A · Room C-107');
    expect(row.data).toMatchObject({ start: '15:30', original_start: '15:00', feed_change_id: 'change-1', session_verified: true });
    expect(row.body).toContain('Updated by the academic office.');
    expect(row.body).not.toContain('→');
  });

  it('never queues provider delivery past class start, honors expiry and preferences', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-09T08:10:00Z'));
    const row = { user_id: 'student', type: 'class_reminder', title: 'SCA starts at 1:42 PM', body: 'Room 4', created_at: '2026-11-09T08:00:00Z', data: { expires_at: '2026-11-09T08:12:00Z', ttl: 1800 } };
    const db = database({
      system_config: [{ id: 'global', flags: {} }],
      notifications: [
        { ...row, id: 'valid' },
        { ...row, id: 'expired', data: { expires_at: '2026-11-09T08:09:00Z' } },
        { ...row, id: 'disabled', type: 'admin_broadcast' },
      ],
      push_subscriptions: [{ user_id: 'student', endpoint: 'test', p256dh: 'test', auth: 'test' }],
      push_prefs: [{ user_id: 'student', prefs: { admin_broadcast: { push: false } }, quiet_start: '13:00', quiet_end: '15:00' }],
    });
    const { push } = await invoke('dispatch', db);
    expect(push.sendNotification).toHaveBeenCalledTimes(1);
    expect(push.sendNotification.mock.calls[0][2].TTL).toBe(120);
    expect(db.tables.notifications.map(row => row.push_delivery_state)).toEqual(['delivered', 'expired', 'preference_off']);
  });

  it('leaves nonurgent messages in-app during quiet hours', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-09T08:10:00Z'));
    const db = database({
      system_config: [{ id: 'global', flags: {} }],
      notifications: [{ id: 'social', user_id: 'student', type: 'group_invite', title: 'Added to Study Circle', created_at: '2026-11-09T08:00:00Z', data: {} }],
      push_subscriptions: [{ user_id: 'student' }], push_prefs: [{ user_id: 'student', quiet_start: '13:00', quiet_end: '15:00' }],
    });
    const { push } = await invoke('dispatch', db);
    expect(push.sendNotification).not.toHaveBeenCalled();
    expect(db.tables.notifications[0].push_delivery_state).toBe('quiet_hours');
  });

  describe('class-reminders auth and schedule rules', () => {
    const at = iso => { vi.useFakeTimers(); vi.setSystemTime(new Date(iso)); };
    const baseTables = (classes, extra = {}) => ({
      schedule_cache: [{ id: 'latest', payload: { CLASSES: classes } }], system_config: [{ id: 'global', flags: {} }],
      profiles: [{ user_id: 'student', courses: { SCA: 'A' } }], push_subscriptions: [{ user_id: 'student' }],
      push_prefs: [{ user_id: 'student', lead_minutes: 30 }], ...extra,
    });

    it('send-push rejects the legacy secret (service role or admin capability only)', async () => {
      const { response } = await invoke('send-push', database({ profiles: [] }), { title: 'x' });
      expect(response.status).toBe(401);
    });

    it('rejects requests with no credentials', async () => {
      const db = database(baseTables([]));
      const { response } = await invoke('class-reminders', db, {}, { headers: {} });
      expect(response.status).toBe(401);
    });

    it('accepts the service-role bearer and rejects wrong, partial or substring keys', async () => {
      const key = 'service-role-key-abcdef123456';
      const env = { SB_SERVICE_ROLE_KEY: key, PUSH_ADMIN_SECRET: '' };
      const ok = await invoke('class-reminders', database(baseTables([])), {}, { env, headers: { authorization: `Bearer ${key}` } });
      expect(ok.response.status).toBe(200);
      for (const bad of [key.slice(0, 10), key.slice(5), `${key}x`, 'other']) {
        const res = await invoke('class-reminders', database(baseTables([])), {}, { env, headers: { authorization: `Bearer ${bad}` } });
        expect(res.response.status).toBe(401);
      }
    });

    it('still produces reminders when the coverage RPC fails (only cancellation alerts are skipped)', async () => {
      at('2026-11-09T08:10:00Z'); // 13:40 IST
      const cls = { date: '2026-11-09', code: 'SCA', start: '14:10', end: '15:00', section: 'A', room: 'C-104', type: 'class' };
      const db = database(baseTables([cls]), { rpcErrors: { admin_list_schedule_notice_coverage: 'boom' } });
      const { errors } = await invoke('class-reminders', db, {}, { allowErrors: true });
      expect(db.tables.notifications.some(row => row.type === 'class_reminder')).toBe(true);
      expect(errors.some(args => String(args[0]).includes('skipping cancellation alerts'))).toBe(true);
    });

    it('does not send end-term exam rows as class reminders', async () => {
      at('2026-12-12T03:30:00Z'); // 09:00 IST
      const exam = { date: '2026-12-12', code: 'SCA', start: '09:30', end: '13:30', section: 'A', type: 'class' };
      const db = database(baseTables([exam]));
      await invoke('class-reminders', db);
      expect((db.tables.notifications || []).filter(row => row.type === 'class_reminder')).toEqual([]);
    });

    it('sends reminders for admin-added classes that have no feed row', async () => {
      at('2026-11-09T08:10:00Z'); // 13:40 IST
      const flags = { classOverrides: { '2026-11-09': { 'SCA_A@14:10': { name: 'Extra SCA', code: 'SCA', section: 'A', start: '14:10', end: '15:00', room: 'R-1', type: 'class' } } } };
      const db = database(baseTables([], { system_config: [{ id: 'global', flags }] }));
      db.tables.schedule_cache[0].payload.CLASSES = [{ date: '2026-11-09', code: 'XXX', start: '08:00', end: '09:00', section: 'B', type: 'class' }];
      await invoke('class-reminders', db, {}, { allowErrors: true });
      const reminder = (db.tables.notifications || []).find(row => row.type === 'class_reminder');
      expect(reminder).toBeTruthy();
      expect(reminder.title).toContain('2:10 PM');
    });
  });
});
