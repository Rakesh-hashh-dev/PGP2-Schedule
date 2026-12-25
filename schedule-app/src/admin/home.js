// What the Home page says: what needs attention, and whether the data is fresh.
import { pushCronIssueDetails } from '../lib/pushCronHealth.js';
import { addDays } from './timetable.js';

const DAY = 86400000;
export function clock(time) {
  const [h, m] = String(time || '').split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : 'No time';
}
const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
export const shortDate = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDate = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

// The last day with its own menu. After it, students see the repeating weekly menu.
export function menuStatus(dates, today) {
  const last = dates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort().at(-1) || null;
  if (!last) return { last, state: 'weekly' };
  const daysLeft = Math.round((Date.parse(last) - Date.parse(today)) / DAY);
  return { last, daysLeft, state: daysLeft < 0 ? 'ended' : daysLeft <= 3 ? 'ending' : 'ok' };
}

export function attentionItems({
  clashes = [], clashTotal, menu, feedback = [], expiredRoles = 0, expiringStatuses = 0, inactive = 0, neverSeen = 0, cronHealth, cronAt, snapshot, feedError,
  pushFailure, now, today,
}) {
  const items = [];
  const add = (id, tone, title, detail, action, path) => items.push({ id, tone, title, detail, action, path });
  const ahead = clashes.filter(clash => clash.date >= today && clash.kind === 'room');
  // A clash weeks away can wait. One this week, or one an unpublished edit would cause, can't.
  const near = ahead.filter(clash => clash.unpublished || clash.date <= addDays(today, 7));
  const [first] = near;
  if (first) add('clash', 'risk', near.length === 1 ? `Two classes share room ${first.room} on ${shortDate(first.date)}` : `${near.length} room clashes this week`,
    near.some(clash => clash.unpublished) ? "Caused by a change you haven't published yet" : `First: ${first.a.code || first.a.name} and ${first.b.code || first.b.name}, ${shortDate(first.date)}`, 'Fix room', near.length === 1 ? `timetable?${first.date}` : 'timetable/checks');
  if (feedError) add('feed', 'risk', "The timetable sheet can't be reached", 'You see the last saved timetable. The page keeps trying.', 'Open health', 'reports/health');
  const jobs = cronHealth ? pushCronIssueDetails(cronHealth, cronAt || now) : [];
  if (jobs.length) add('jobs', 'risk', 'Notifications need a check', jobs.map(job => job.detail).join('. '), 'Open health', 'reports/health');
  if (pushFailure) add('push', 'risk', 'Your last push was not sent', pushFailure, 'Open messages', 'messages');
  if (snapshot?.status !== 'success') add('snapshot', 'risk', "The backup timetable couldn't be built", snapshot?.error || 'Students still see the live timetable.', 'Open backups', 'settings/releases');
  if (expiredRoles) add('roles', 'risk', `${many(expiredRoles, 'admin role has', 'admin roles have')} expired`, 'Extend or remove access.', 'Open access', 'settings');
  if (menu?.state === 'ending') add('menu', 'watch', `The mess menu ends on ${longDate(menu.last)}`, `From ${longDate(addDays(menu.last, 1))}, students see the usual weekly menu`, 'Add next menu', 'app/mess');
  if (menu?.state === 'ended' && menu.daysLeft >= -7) add('menu', 'watch', `The mess menu ended on ${longDate(menu.last)}`, 'Students now see the usual weekly menu', 'Add this week', 'app/mess');
  if (!near.length && ahead.length) add('clash', 'watch', `${many(ahead.length, 'room clash', 'room clashes')} later this term`, `First: ${ahead[0].a.code || ahead[0].a.name} and ${ahead[0].b.code || ahead[0].b.name} in ${ahead[0].room}, ${shortDate(ahead[0].date)}`, 'See list', 'timetable/checks');
  if (clashTotal?.open) add('moves', 'watch', `${many(clashTotal.open, "student hasn't", "students haven't")} resolved a class clash`, `${many(clashTotal.asked, 'was', 'were')} asked, ${clashTotal.asked - clashTotal.open} done`, 'See who', 'timetable/moves');
  if (expiringStatuses) add('statuses', 'watch', `${many(expiringStatuses, 'live status ends', 'live statuses end')} within an hour`, 'Check them while students can still see them.', 'Open statuses', 'inbox/statuses');
  if (feedback.length) {
    const oldest = Math.min(...feedback.map(item => Date.parse(item.created_at)).filter(Number.isFinite));
    add('inbox', 'info', `${many(feedback.length, 'open item')} in the inbox`, Number.isFinite(oldest) ? `Oldest is from ${ago(now - oldest)}` : 'Waiting for a reply or a decision', 'Open inbox', 'inbox');
  }
  if (inactive) add('inactive', 'info', `${many(inactive, 'student')} inactive for 7 days or more`, neverSeen ? `${neverSeen} more have no recorded visit` : 'Decide whether to nudge them.', 'See who', 'students/support');
  return items;
}

export function ago(ms) {
  if (!Number.isFinite(ms)) return 'Not known';
  const mins = Math.max(0, Math.round(ms / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 1440)} days ago`;
}

// `cronAt` is when the job list was read: a job is late compared with then, not now.
export function freshness({ feed, roster, menu, cronHealth, cronAt, canSeeJobs = true, snapshot, now }) {
  const at = value => (typeof value === 'number' ? value : Date.parse(value || ''));
  const cronIssues = cronHealth?.length ? pushCronIssueDetails(cronHealth, cronAt || now) : null;
  const lastRun = Math.max(...(cronHealth || []).map(job => Date.parse(job.last_run || '')).filter(Number.isFinite), -Infinity);
  const built = at(snapshot?.lastSuccessTs || snapshot?.ts);
  return [
    { id: 'feed', label: 'Timetable feed', path: 'reports/health', when: feed ? ago(now - at(feed.ts)) : 'Checking', tag: !feed ? null : feed.status === 'success' ? ['OK', 'good'] : ['Not reached', 'bad'] },
    { id: 'roster', label: 'Section roster', path: 'timetable/moves', when: roster?.updatedAt ? ago(now - roster.updatedAt) : roster?.loading ? 'Checking' : roster?.error === 'missing' ? 'Needs a database update' : 'Not available', tag: roster?.updatedAt ? ['OK', 'good'] : null },
    { id: 'menu', label: 'Mess menu', path: 'app/mess', when: menu.state === 'weekly' || menu.state === 'ended' ? 'Usual weekly menu' : `Until ${shortDate(menu.last)}`, tag: { ok: ['OK', 'good'], ending: ['Ends soon', 'warn'], ended: ['Ended', 'warn'], weekly: null }[menu.state] },
    { id: 'push', label: 'Notifications', path: 'reports/health', when: !canSeeJobs ? "Your role can't see this" : Number.isFinite(lastRun) ? ago(now - lastRun) : 'Not known', tag: !cronIssues ? null : cronIssues.length ? ['Check', 'bad'] : ['OK', 'good'] },
    { id: 'snapshot', label: 'Backup timetable', path: 'settings/releases', when: ago(now - built), tag: snapshot?.status !== 'success' ? ['Failed', 'bad'] : now - built > 3 * DAY ? ['Old', 'warn'] : ['OK', 'good'] },
  ];
}

// Stored actions read like "publish_schedule"; Home shows them as short sentences.
export function activityText(log) {
  const words = String(log.action || 'admin_action').replace(/^interaction:/, '').replace(/_/g, ' ');
  const details = log.details && typeof log.details === 'object' ? log.details : {};
  const about = [details.class && String(details.class).replace(/@.*/, '').replace(/_([AB])$/, ', section $1'), details.date && shortDate(details.date), details.room && `room ${details.room}`].filter(Boolean).join(', ');
  return `${words[0].toUpperCase()}${words.slice(1)}${about ? `: ${about}` : ''}`;
}
