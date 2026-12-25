// Rules behind the Reports pages: who used the app, service checks and the audit trail.
import { isPushCronStale } from '../lib/pushCronHealth.js';

export const hourName = hour => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`;

/* Usage */

// The sections of the students seen on a day, most first. Students without one are left out.
// Students who take some courses in A and some in B have the section "A/B".
export const inSection = section => (section.includes('/') ? `in sections ${section.replaceAll('/', ' and ')}` : `in section ${section}`);
export function sectionCounts(users) {
  const counts = {};
  for (const { section } of users) if (section && section !== '—') counts[section] = (counts[section] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}
export function dayUsers(day, { hour = null, sort = 'time' } = {}) {
  const users = hour === null ? day.users : day.users.filter(user => user.hours.includes(hour));
  return [...users].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.seenTs - a.seenTs));
}
const istTimeOf = ms => new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const PRESENCE_COLUMNS = ['Day', 'Date', 'Name', 'First seen (IST)', 'Last seen (IST)', 'Heartbeat check-ins', 'Active hours', 'Section'];
export const presenceRows = week => week.flatMap(day => day.users.map(user => [
  day.label, day.isoDate, user.name, istTimeOf(user.firstSeenTs), istTimeOf(user.seenTs), user.heartbeatCount,
  user.hours.map(hour => `${String(hour).padStart(2, '0')}:00`).join(';'), user.section,
]));

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
// Five shades, and 0 for an hour nobody used.
export const shade = (value, max) => (value > 0 ? Math.max(1, Math.min(5, Math.round((value / Math.max(1, max)) * 5))) : 0);
export function busiestHours(grid, count = 3) {
  return (grid || []).flatMap((row, day) => row.map((value, hour) => ({ day, hour, value }))).filter(slot => slot.value > 0)
    .sort((a, b) => b.value - a.value).slice(0, count);
}

/* Adoption */

const USES = {
  attendance_mark: 'Marked attendance', calendar_export: 'Downloaded the calendar', announcements_view: 'Opened announcements',
  calendar_subscribe: 'Subscribed to the calendar', calendar_copy_feed: 'Copied the calendar link', registro_sync: 'Synced Registro', focus_session: 'Finished a focus session',
};
const ALWAYS = ['attendance_mark', 'calendar_export', 'announcements_view'];
// Counts are student-days: one student on three days counts three times.
export function featureUse(rows, daily) {
  const days = daily.map(day => day.date), found = new Set((rows || []).map(row => row.feature));
  const total = (feature, dates) => rows.filter(row => row.feature === feature && dates.includes(row.activity_date)).reduce((sum, row) => sum + Number(row.users || 0), 0);
  return [...ALWAYS, ...[...found].filter(name => !ALWAYS.includes(name)).sort()].map(feature => ({
    feature, label: USES[feature] || feature.replaceAll('_', ' '), now: total(feature, days.slice(7)), before: total(feature, days.slice(0, 7)),
  }));
}
// The app records use of only some switches. The others have no number, which isn't the same as zero.
const SWITCH_USE = { enableAttendance: 'attendance_mark', enableRegistroSync: 'registro_sync' };
export function switchUse(row, trend) {
  if (row.usageCount) return row.usageCount;
  const feature = SWITCH_USE[row.key];
  if (!feature || !Array.isArray(trend) || !trend.length) return null;
  return trend.filter(item => item.feature === feature).reduce((sum, item) => sum + Number(item.users || 0), 0);
}

/* Attendance */

export function coverageRows(rows) {
  return rows.map(row => {
    const enrolled = Number(row.enrolled_students) || 0, marked = Number(row.students_with_marks) || 0;
    return { key: `${row.code}:${row.section}`, code: row.code, section: row.section, enrolled, marked, missing: Number(row.students_without_marks) || 0,
      eligible: Number(row.risk_eligible_students) || 0, low: Number(row.at_risk_students) || 0, latest: row.latest_marked_session || '', share: enrolled ? Math.round((marked / enrolled) * 100) : 0 };
  });
}

/* Health */

const CHECKS = [
  ['Supabase DB', 'Database', 'supabase'], ['Insights RPCs', 'Reports data'], ['Push cron jobs', 'Scheduled push jobs'], ['Cron jobs', 'Scheduled push jobs'],
  ['class-reminders fn', 'Class reminders'], ['dispatch fn', 'Push dispatcher'], ['send-push fn', 'Send push', 'push'], ['Sheets feed', 'Timetable feed', 'sheets'], [null, 'Mess menu feed', 'mess'],
];
const API_TEXT = { ok: 'Working', error: 'Not responding', timeout: 'Took too long' };
// One list from the two checks: the self-test, and the quicker service check.
export function serviceRows(selfTest, health = {}) {
  return CHECKS.flatMap(([name, label, api]) => {
    const test = selfTest?.checks.find(check => check.name === name), quick = api && health[api];
    // "Cron jobs" only appears when the jobs couldn't be read at all.
    if (name === 'Cron jobs' && !test) return [];
    if (name === 'Push cron jobs' && selfTest && !test) return [];
    if (test) return [{ label, state: test.ok ? 'ok' : 'bad', detail: test.detail }];
    if (quick) return [{ label, state: quick === 'error' || quick === 'timeout' ? 'bad' : 'ok', detail: API_TEXT[quick] || `Answered in ${quick}` }];
    return [{ label, state: '', detail: '' }];
  });
}
// The longest wait between two runs of a job, in minutes. Null when it doesn't run every day.
export function longestGap(schedule) {
  const [minutes, hours, ...days] = String(schedule || '').trim().split(/\s+/);
  if (days.length !== 3 || days.some(day => day !== '*')) return null;
  const list = (field, size) => [...Array(size).keys()].filter(value => field.split(',').some(part => {
    const [range, step = '1'] = part.split('/'), [from, to = part.includes('/') ? size - 1 : from] = range === '*' ? [0, size - 1] : range.split('-');
    return value >= Number(from) && value <= Number(to) && (value - Number(from)) % Number(step) === 0;
  }));
  const runs = list(hours, 24).flatMap(hour => list(minutes, 60).map(minute => hour * 60 + minute));
  return runs.length ? Math.max(...runs.map((run, at) => (at ? run - runs[at - 1] : run + 1440 - runs.at(-1)))) : null;
}
// Class reminders rest at night, which isPushCronStale knows about.
function isLate(job, now) {
  if (job.schedule === '*/5 1-17 * * *') return isPushCronStale(job, now);
  const gap = longestGap(job.schedule);
  return gap !== null && now - Date.parse(job.last_run) > (gap + 20) * 60000;
}
export function jobState(job, now) {
  if (!job.active) return ['warn', 'Paused'];
  if (!job.last_run) return ['warn', 'Never run'];
  if (String(job.status || '').toLowerCase() !== 'succeeded') return ['bad', job.status ? `${job.status[0].toUpperCase()}${job.status.slice(1)}` : 'Unknown'];
  return isLate(job, now) ? ['bad', 'Late'] : ['good', 'Working'];
}

/* Audit trail */

// Every change an admin makes in the student app is recorded too, such as editing their own
// profile. These are the tables of that ordinary use.
const APP_TABLES = new Set(['profiles', 'pet_state', 'share_codes', 'board_posts', 'board_comments', 'polls', 'group_messages']);
export function isOwnUse({ action, admin_id: admin, details }) {
  if (action !== 'admin_table_mutation' || !APP_TABLES.has(details?.table)) return false;
  // Polls and group messages don't say whose they are; adding one is always your own.
  return details.user_id ? details.user_id === admin : details.operation === 'INSERT';
}
export function joinLogs(...lists) {
  const all = new Map(lists.flat().map(log => [log.id, log]));
  return [...all.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}
export function findLogs(logs, { action = 'all', search = '', own = false, nameOf = id => id } = {}) {
  const words = search.trim().toLowerCase();
  return logs.filter(log => (own || !isOwnUse(log)) && (action === 'all' || log.action === action)
    && (!words || `${log.action} ${String(log.action).replaceAll('_', ' ')} ${log.admin_id} ${nameOf(log.admin_id)} ${JSON.stringify(log.details || {})}`.toLowerCase().includes(words)));
}
const TABLES = { profiles: 'student profile', pet_state: 'companion', share_codes: 'share code', board_posts: 'board post', board_comments: 'board comment', polls: 'poll', group_messages: 'group message', app_controls: 'app settings', app_controls_drafts: 'app settings draft', app_controls_versions: 'app settings version', schedule_drafts: 'timetable draft', schedule_versions: 'timetable version', schedule_templates: 'timetable template', admin_feedback_triage: 'inbox message', admin_handoff_notes: 'handoff' };
const NAMES = { sw_activated: 'App updated on a device', config_mutation: 'Changed the settings', domain_published: 'Published changes', domain_scheduled: 'Scheduled a publish', publication_cancelled: 'Cancelled a scheduled publish' };
export function actionName({ action, details }) {
  if (action === 'admin_table_mutation') {
    const verb = { INSERT: 'Added', UPDATE: 'Changed', DELETE: 'Deleted' }[details?.operation] || 'Changed';
    return `${verb} ${TABLES[details?.table] || String(details?.table || 'a record').replaceAll('_', ' ')}`;
  }
  const key = String(action || 'admin_action').replace(/^interaction:/, ''), words = key.replaceAll('_', ' ');
  if (NAMES[key]) return NAMES[key];
  return `${words[0].toUpperCase()}${words.slice(1)}`;
}
// Who did most in the last seven days, with the three things they did most.
export function busiestAdmins(logs, now) {
  const people = {};
  for (const log of logs) {
    if (now - Date.parse(log.created_at) > 7 * 86400000) continue;
    const id = log.admin_id || 'unknown', person = (people[id] ||= { id, count: 0, last: log.created_at, actions: {} }), name = actionName(log);
    person.count += 1;
    person.actions[name] = (person.actions[name] || 0) + 1;
    if (log.created_at > person.last) person.last = log.created_at;
  }
  return Object.values(people).sort((a, b) => b.count - a.count)
    .map(({ actions, ...person }) => ({ ...person, top: Object.entries(actions).sort((a, b) => b[1] - a[1]).slice(0, 3) }));
}
