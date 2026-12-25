// The rules behind the Students pages: who needs a look, what a student's app shows
// them, how that compares with the section roster, and their history.
import { applyClassOverrides } from '../lib/overrides.js';
import { applySessionMoves, readSessionMoves } from '../lib/sessionMoves.js';
import { provisionalSectionCodes } from '../lib/sections.js';
import { visibleClasses } from '../lib/visibleClasses.js';
import { scheduleEntryKind } from '../lib/adminSchedule.js';
import { feedbackState } from '../lib/adminWorkflow.js';

export const DAY = 86400000;
const own = courses => Object.entries(courses || {}).filter(([code]) => !code.startsWith('_'));
const section = value => { const text = String(value || '').trim(); return text === 'A' || text === 'B' ? text : 'Single'; };
const minutes = time => { const [h, m] = String(time || '').split(':').map(Number); return h * 60 + (m || 0); };
export const sectionLabel = value => (value === 'A' || value === 'B' ? `Section ${value}` : 'One section for all');

// Everything one student sees in their app. `classes` is the sheet's timetable and
// `overrides` the published changes, so unpublished edits don't show here.
export function studentTimetable(user, { classes, overrides, legend, taught, term }) {
  const enrolled = Object.fromEntries(own(user.courses));
  const { moves } = readSessionMoves(user.courses, term);
  const rows = applySessionMoves(applyClassOverrides(classes, overrides || {}, { includeOriginalStart: true }), moves, enrolled);
  return visibleClasses(rows, { enrolled, mine: new Set(Object.keys(enrolled)), legend, provisional: provisionalSectionCodes(enrolled, taught) });
}

// One day of it, in order, with classes that overlap marked.
export function studentDay(rows, date) {
  const day = rows.filter(row => row.date === date && row.type !== 'break').sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  const open = day.filter(row => row.type !== 'cancelled' && row.type !== 'holiday' && row.start && row.end);
  const clash = new Set(open.filter(a => open.some(b => a !== b && minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end))));
  return day.map((row, index) => ({
    key: `${index}|${row.code || row.name}|${row.start}`, code: row.code || '', name: String(row.name || row.code || 'Class').replace(/\s+/g, ' ').trim(),
    start: row.start || '', end: row.end || '', room: row.room || '', section: row.movedFrom || row.section, moved: !!row.movedFrom,
    cancelled: row.type === 'cancelled', kind: scheduleEntryKind(row), clash: clash.has(row),
  }));
}

export const upcomingExams = (rows, today, until) => rows.filter(row => row.type === 'exam' && row.date >= today && row.date <= until).sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));

// How the student's courses compare with the section roster from the timetable sheet.
// `roster` is that student's { code: section }, or null when they aren't on it.
const NEEDS_LOOK = new Set(['differs', 'extra']);
export function rosterRows(user, roster, taught = {}, legend = {}) {
  const courses = user.courses || {}, mine = Object.fromEntries(own(courses));
  const dropped = courses._droppedCodes || [], chosen = courses._manualSections || [];
  const codes = [...new Set([...Object.keys(mine), ...Object.keys(roster || {})])].sort();
  return codes.map(code => {
    const has = mine[code], listed = roster?.[code] === undefined ? undefined : section(roster[code]);
    const row = { code, name: legend[code]?.name || code, section: has, roster: listed, taught: taught[code] || [] };
    if (!roster) return { ...row, state: 'unknown' };
    if (has === undefined) return { ...row, state: dropped.includes(code) ? 'dropped' : 'pending' };
    // A course with no classes this term is left over from an earlier one.
    if (listed === undefined) return { ...row, state: row.taught.length ? 'extra' : 'old' };
    if (section(has) === listed) return { ...row, state: 'same' };
    if (chosen.includes(code)) return { ...row, state: 'chosen' };
    // The app corrects this by itself, but only to a section the course teaches.
    return { ...row, state: row.taught.length && !row.taught.includes(listed) ? 'differs' : 'pending' };
  });
}
export const ROSTER_NOTES = {
  same: '', unknown: '',
  pending: 'Updates when they next open the app',
  dropped: 'On the roster, but they removed it',
  chosen: 'They or an admin chose this section',
  extra: 'Not on the roster',
  old: 'No classes this term',
  differs: 'The roster names a section with no classes',
};
export function rosterSummary(rows) {
  const count = state => rows.filter(row => row.state === state).length;
  const differs = rows.filter(row => NEEDS_LOOK.has(row.state) || row.state === 'chosen' || row.state === 'dropped').length;
  if (rows.some(row => row.state === 'unknown')) return { tone: '', text: 'Not on the roster' };
  if (differs) return { tone: 'warn', text: `${differs} ${differs === 1 ? 'differs' : 'differ'} from the roster` };
  if (count('pending')) return { tone: 'blue', text: `${count('pending')} waiting for them to open the app` };
  return { tone: 'good', text: 'Matches the roster' };
}

// What to look at first for a student, most useful first.
export function studentFlags(user, { feedback = 0, roster, taught, legend, clash = 0, now, inactiveDays = 14 }) {
  const flags = [], count = own(user.courses).length;
  if (clash) flags.push({ id: 'clash', tone: 'warn', text: clash === 1 ? 'Clash to resolve' : `${clash} clashes to resolve` });
  if (feedback) flags.push({ id: 'inbox', tone: 'violet', text: feedback === 1 ? '1 open message' : `${feedback} open messages` });
  if (!count) flags.push({ id: 'setup', tone: 'warn', text: 'No courses yet' });
  if (count && roster && rosterSummary(rosterRows(user, roster, taught, legend)).tone === 'warn') flags.push({ id: 'roster', tone: 'warn', text: 'Differs from the roster' });
  const seen = user.last_seen_at ? Date.parse(user.last_seen_at) : NaN;
  if (!Number.isFinite(seen)) flags.push({ id: 'never', tone: '', text: 'Never opened the app' });
  else if (now - seen >= inactiveDays * DAY) flags.push({ id: 'inactive', tone: '', text: `Away ${Math.floor((now - seen) / DAY)} days` });
  return flags;
}

// Each student's open messages, as inbox links.
export function openFeedbackByUser(feedback, triage) {
  const open = new Map();
  for (const item of feedback) if (item.user_id && !['resolved', 'duplicate'].includes(feedbackState(item, triage).status)) open.set(item.user_id, [...(open.get(item.user_id) || []), `inbox/f-${item.id}`]);
  return open;
}

export function setupChecks(user, hasPush) {
  const courses = user.courses || {};
  return [
    ['Courses chosen', own(courses).length > 0], ['Name set', !!user.name && user.name !== 'Student'],
    ['Photo added', !!courses._imageUrl], ['Notifications on', hasPush],
  ].map(([label, ok]) => ({ label, ok }));
}

const ACTIONS = {
  test_push_user: 'Sent a test push', direct_push: 'Sent a push', clear_user_status: 'Cleared their status', reset_user_setup: 'Reset their setup',
  reset_user_registro: 'Reset their Registro data', ban_user: 'Chose to ban them', unban_user: 'Chose to remove their ban', bulk_section_assign: 'Moved their section',
  set_student_sections: 'Changed their sections', adjust_pet_xp: 'Changed companion XP', grant_pet_level: 'Granted a companion level', set_pet_level_exact: 'Set the companion level',
  reset_pet_adjustment: 'Reset the companion adjustment', clear_pet_name: 'Cleared the companion name', reset_pet_care: 'Reset companion care',
  set_pet_companion: 'Switched the companion on or off', grant_pet_unlock: 'Unlocked a companion', reset_pet: 'Un-adopted the companion',
  admin_role_changed: 'Changed their admin role', clash_reminder: 'Reminded them about a clash',
};
// Actions recorded by the admin pages are saved with this prefix.
const plain = action => String(action || '').replace(/^interaction:/, '');
export const actionLabel = action => ACTIONS[plain(action)] || String(plain(action) || 'Admin action').replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());

// Messages, admin actions and notifications in one list, newest first.
export function studentHistory({ userId, feedback = [], triage = {}, interventions = [], logs = [], notifications = [], feedbackTitle }) {
  const items = [], actions = new Map();
  for (const row of interventions) actions.set(String(row.id), row);
  for (const log of logs) if (log.details?.target_user === userId || log.details?.user_id === userId || log.details?.target_users?.includes?.(userId)) actions.set(String(log.id), log);
  for (const row of feedback) if (row.user_id === userId) items.push({ id: `f-${row.id}`, kind: 'message', at: row.created_at, title: 'Sent a message', detail: feedbackTitle ? feedbackTitle(row) : row.message, status: feedbackState(row, triage).status, to: `inbox/f-${row.id}` });
  for (const [id, row] of actions) {
    // Lookups didn't happen to the student, and a saved row is logged again as its action.
    if (/lookup$|^admin_table_mutation$/.test(row.action || '')) continue;
    items.push({ id: `a-${id}`, kind: 'admin', at: row.created_at, title: actionLabel(row.action), detail: '', admin: row.admin_id });
  }
  for (const row of notifications) items.push({ id: `n-${row.id}`, kind: 'push', at: row.created_at, title: row.title || String(row.type || 'Notification').replaceAll('_', ' '), detail: row.provider_accepted ? 'Reached their device service' : ({ no_subscription: 'No device to send to', preference_off: 'They turned this kind off', quiet_hours: 'Waiting for quiet hours to end', expired: 'Too late to send' }[row.state] || 'Not confirmed') });
  return items.filter(item => Number.isFinite(Date.parse(item.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
}
