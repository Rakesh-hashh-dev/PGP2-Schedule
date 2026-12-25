// Rules behind Settings: maintenance, app versions and the built-in timetable.
import { canonicalJson } from '../lib/adminPublicationDomains.js';
import { isMaintenanceActive } from '../lib/maintenanceGate.js';
import { istMs } from './messages.js';

export const dateTime = value => new Date(value).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const ms = value => (value ? new Date(value).getTime() : null);
const backwards = times => !!times.end && times.end <= times.start;
// The app reads both keys: the lock that is running comes first, then the next one.
export function lockWindow(flags, now) {
  const all = [flags?.maintenanceSchedule, flags?.maintenanceWindow].filter(item => item?.start).map(item => ({ start: ms(item.start), end: ms(item.end) }));
  return all.find(times => isMaintenanceActive({ maintenanceWindow: times }, now)) || all.find(times => times.start > now && !backwards(times)) || all[0] || null;
}

// What students get now (from the published settings) and what publishing would change.
export function maintenanceState(flags, live, now) {
  const on = !!flags.maintenanceMode, wasOn = !!live?.maintenanceMode, times = lockWindow(live, now);
  const locked = isMaintenanceActive(live, now), willLock = isMaintenanceActive(flags, now);
  const status = wasOn ? ['bad', 'Students are locked out.']
    : locked ? ['bad', `Students are locked out${times.end ? ` until ${dateTime(times.end)}` : ''}.`]
      : times && backwards(times) ? ['warn', "Students can use the app. The planned lock won't start, because it ends before it starts."]
        : times && times.start > now ? ['warn', `Students can use the app. It locks ${dateTime(times.start)}.`]
        : ['good', 'Students can use the app.'];
  const same = canonicalJson([flags.maintenanceSchedule, flags.maintenanceWindow].map(item => item ?? null)) === canonicalJson([live?.maintenanceSchedule, live?.maintenanceWindow].map(item => item ?? null));
  const staged = willLock && !locked ? 'Students are locked out as soon as you publish.'
    : locked && !willLock ? 'Students get back in when you publish.'
      : wasOn && !on ? 'Students stay locked out, because the planned lock below is running. Cancel that too.' : '';
  return { on, status, staged, switched: on !== wasOn, times: lockWindow(flags, now), timesChanged: !same };
}
export function windowProblem(start, end, now) {
  if (!start) return 'Choose when it starts.';
  if (!(istMs(start) > now)) return 'Choose a start in the future. To lock the app now, use the switch above.';
  if (end && !(istMs(end) > istMs(start))) return 'It has to end after it starts.';
  return '';
}
// Both keys are read by the app. Full times mean the same moment on every phone.
export function withWindow(flags, start, end) {
  const times = { start: new Date(istMs(start)).toISOString(), end: end ? new Date(istMs(end)).toISOString() : null };
  return { ...flags, maintenanceSchedule: times, maintenanceWindow: times };
}
export function withoutWindow(flags) {
  const next = { ...flags };
  delete next.maintenanceSchedule;
  delete next.maintenanceWindow;
  return next;
}

export function versionShare(rows) {
  const total = rows.reduce((sum, row) => sum + (row.count || 0), 0), latest = rows.filter(row => row.is_latest);
  const updated = latest.reduce((sum, row) => sum + row.count, 0);
  return { total, updated, name: latest[0]?.sw_version || '', percent: total ? Math.round((updated / total) * 100) : 0 };
}

export const PUBLISH_AREAS = { schedule: 'Timetable', communications: 'Messages', system: 'App settings' };
export const PUBLISH_STATES = { pending: ['violet', 'Waiting'], needs_review: ['bad', 'Needs a new review'], failed: ['bad', 'Failed'], published: ['good', 'Published'], cancelled: ['', 'Cancelled'] };
export const stuck = row => row.status === 'needs_review' || row.status === 'failed';
export const mayStop = row => row.status === 'pending' || stuck(row);
export const PUBLISH_FILTERS = [
  ['all', 'All', () => true], ['pending', 'Coming up', row => row.status === 'pending'], ['stuck', 'Needs attention', stuck], ['past', 'Past', row => row.status === 'published' || row.status === 'cancelled'],
];
