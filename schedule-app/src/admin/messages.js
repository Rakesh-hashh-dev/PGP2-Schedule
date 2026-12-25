// Rules for banners, pushes and feedback reminders. Times are India time, "YYYY-MM-DDTHH:MM".
import { addDays } from './timetable.js';

export const BANNER_LOOKS = [
  ['info', 'Info, purple'], ['warning', 'Warning, amber'], ['urgent', 'Urgent, red'], ['celebration', 'Celebration, green'], ['exam', 'Exam, indigo'],
];
export const bannerState = (banner, today) => (banner.end < today ? 'ended' : banner.start > today ? 'upcoming' : 'live');
export function bannerProblem({ message, start, end }) {
  if (!message.trim()) return 'Write a message.';
  if (!start || !end) return 'Choose the first and last day.';
  return end < start ? 'The last day is before the first day.' : '';
}
export function datePresets(today, termEnd) {
  return [
    ['Today', today], ['3 days', addDays(today, 3)], ['A week', addDays(today, 7)], ['2 weeks', addDays(today, 14)],
    ...(termEnd >= today ? [['Until term ends', termEnd]] : []),
  ].map(([label, end]) => ({ label, start: today, end }));
}

export function audienceName(target, { saved = [], inactiveDays = 14 } = {}) {
  const value = String(target || 'all');
  if (value === 'all' || value === 'global') return 'Everyone';
  if (value === 'section_A' || value === 'section_B') return `Section ${value.at(-1)}`;
  if (value === 'has_friends') return 'Students with friends added';
  if (value === 'inactive') return `Not seen for ${inactiveDays} days`;
  if (value === 'custom') return 'Chosen students';
  if (value.startsWith('subject_')) return `${value.slice(8)} students`;
  if (value.startsWith('saved:')) return saved.find(item => item.id === value.slice(6))?.label || 'A deleted audience';
  return value;
}

export const istTime = ms => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 16);
export const istMs = at => Date.parse(`${at}:00+05:30`);

// Without https:// or a leading / a phone looks for the page inside TermFlow and fails.
export const LINK_HELP = 'The link needs to start with https:// or /.';
export const linkOk = text => { const link = (text || '').trim(); return !link || /^https:\/\/[^\s/]/i.test(link) || /^\/(?![/\\])/.test(link); };

export function pushProblem({ title, body, url, image, imageOk }) {
  if (!title.trim() || !body.trim()) return 'Write a title and a message.';
  if (!linkOk(url)) return LINK_HELP;
  return image.trim() && !imageOk ? 'The poster needs an https:// address or a path starting with /.' : '';
}

// Two queues already exist and the server sends both. The one for everyone is
// published with Messages, the one for chosen students with App settings.
// An audience with nobody in it must never be queued: the server would read the
// empty list as "everyone".
export function queuedPush({ title, body, url, image, target, savedTarget, ids, at, by, now = Date.now(), id = String(now) }) {
  const time = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) ? istMs(at) : NaN;
  if (!Number.isFinite(time)) return { error: 'Choose a day and a time.' };
  if (time <= now) return { error: 'That time has passed. Choose a later one.' };
  const text = { id, title: title.trim(), body: body.trim() };
  if (target === 'all') return { queue: 'scheduledPushes', item: { ...text, url: url.trim(), image, date: at.slice(0, 10), time: at.slice(11) } };
  if (!ids?.length) return { error: 'Nobody matches this audience.' };
  const group = target.startsWith('saved:') ? savedTarget : target;
  // The server works out sections and courses itself when it sends.
  const live = /^(section|subject)_/.test(group);
  return {
    queue: 'scheduledBroadcasts',
    item: {
      ...text, url: url.trim() || '/', image, target: live ? group : 'custom', section: /^section_/.test(group) ? group.slice(8) : null,
      recipientIds: live ? null : ids, sendAt: new Date(time).toISOString(), createdBy: by, createdAt: new Date(now).toISOString(),
    },
  };
}

const has = (list, id) => (list || []).some(item => item.id === id);
const PLANNED = { banner: 'Banner', push: 'Push', flash: 'Feedback reminder', link: 'Quick link', publish: 'Settings publish' };

// Everything that is live now or still to come, soonest first. `queue` marks what
// can be cancelled from the list. A published push stays listed as `removed` until
// its removal is published, because the server still sends it.
export function plannedItems({ flags, live = {}, flashes = [], now }) {
  const today = istTime(now).slice(0, 10);
  const items = [];
  const add = (kind, item, more) => items.push({ kind, name: PLANNED[kind], id: item.id, key: `${kind}-${item.id ?? items.length}`, ...more });
  const queued = key => [...(flags[key] || []), ...(live[key] || []).filter(push => !has(flags[key], push.id)).map(push => ({ ...push, removed: true }))];
  for (const push of queued('scheduledPushes')) {
    const at = `${push.date}T${push.time}`;
    add('push', push, { title: push.title || 'No title', detail: push.body, who: 'all', at, late: istMs(at) < now - 5 * 60_000, queue: 'scheduledPushes', removed: push.removed, draft: !has(live.scheduledPushes, push.id) });
  }
  for (const push of queued('scheduledBroadcasts')) {
    const ms = Date.parse(push.sendAt);
    add('push', push, {
      title: push.title || 'No title', detail: push.body, who: push.target || 'all', count: push.recipientIds?.length, at: Number.isFinite(ms) ? istTime(ms) : '',
      late: ms < now - 5 * 60_000, queue: 'scheduledBroadcasts', removed: push.removed, draft: !has(live.scheduledBroadcasts, push.id),
    });
  }
  for (const banner of flags.scheduledAnnouncements || []) {
    if (!banner.start || banner.end < today) continue;
    add('banner', banner, { title: banner.message || banner.text || 'No message', who: banner.target || 'global', at: banner.start, end: banner.end, on: banner.start <= today, draft: !has(live.scheduledAnnouncements, banner.id) });
  }
  for (const link of flags.quickLinks || []) {
    if (!link.start || link.end < today) continue;
    add('link', link, { title: link.title || link.url || 'No title', who: 'all', at: link.start, end: link.end, on: link.start <= today, draft: !has(live.quickLinks, link.id) });
  }
  for (const flash of flashes) {
    if (flashStatus(flash, now) !== 'active') continue;
    add('flash', flash, { title: `Feedback for ${flash.subjectCode}, section ${flash.section}`, at: flash.deadline, deadline: true, draft: !live.feedbackFlashes?.some(item => item.id === flash.id && item.enabled) });
  }
  for (const publish of flags.scheduledConfigDeploys || []) if (publish.at) add('publish', publish, { title: 'Queued settings', at: publish.at });
  const pushes = items.filter(item => item.kind === 'push' && item.at && !item.removed);
  for (const item of pushes) item.clash = pushes.some(other => other !== item && other.at.slice(0, 13) === item.at.slice(0, 13));
  return items.sort((a, b) => a.at.localeCompare(b.at));
}

const HOUR = 3600_000;
// Deadlines are typed in the admin's own clock, like the student app reads them.
export function flashStatus(flash, now) {
  const deadline = Date.parse(flash.deadline || '');
  if (!Number.isFinite(deadline)) return 'draft';
  if (deadline <= now) return 'ended';
  return flash.enabled && flash.subjectCode && flash.section ? 'active' : 'draft';
}
export function flashProblem(flash, sections, now) {
  if (!flash.enabled) return '';
  const deadline = Date.parse(flash.deadline || '');
  if (!Number.isFinite(deadline)) return 'Choose a deadline before turning this on.';
  if (deadline <= now) return 'The deadline has passed. Choose a later one, or turn this off.';
  return sections[flash.subjectCode]?.includes(flash.section) ? '' : 'Choose a course and its section before turning this on.';
}
export function flashStages(flash, now) {
  const deadline = Date.parse(flash.deadline || '');
  return [
    ['When published', Date.parse(flash.announcedAt || '')], ['2 hours before', deadline - 2 * HOUR], ['20 minutes before', deadline - HOUR / 3],
  ].map(([label, time]) => ({
    label, time, state: !flash.enabled || !Number.isFinite(time) ? 'waiting' : now < time ? 'upcoming' : now <= time + HOUR ? 'showing' : 'over',
  }));
}
export function flashPresets(now) {
  const at = (days, hours, minutes) => { const date = new Date(now); date.setDate(date.getDate() + days); date.setHours(hours, minutes, 0, 0); return localInput(date); };
  const friday = (5 - new Date(now).getDay() + 7) % 7 || 7;
  return [['Tonight, 11:59 pm', at(0, 23, 59)], ['Tomorrow, 5 pm', at(1, 17, 0)], ['Friday, 11:59 pm', at(friday, 23, 59)], ['In 7 days', at(7, 23, 59)]];
}
const localInput = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export const percent = (part, total) => (total ? Math.round((part / total) * 100) : 0);
export const PUSH_REASONS = [
  ['no_subscription', 'Push not turned on'], ['preference_off', 'Turned off in their settings'], ['quiet_hours', 'In their quiet hours'],
  ['expired', 'Too late to deliver'], ['endpoint_rejected', 'Device no longer registered'], ['provider_error', 'Push service error'], ['pending_or_unknown', 'Waiting, or no reason recorded'],
];
export const pushReasons = row => PUSH_REASONS.map(([key, label]) => ({ key, label, count: Number(row?.[key]) || 0 })).filter(reason => reason.count);
