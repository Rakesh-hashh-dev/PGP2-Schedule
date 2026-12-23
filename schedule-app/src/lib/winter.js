// Winter theme — a weeks-long, deliberately quiet season. Visual only: it never
// queues a notification. Dates are IST calendar days and inclusive.
import { istDate, validFestivalDate } from '../../supabase/functions/_shared/diwali.js';

export const WINTER_DEFAULT = Object.freeze({ start: '2026-12-23', end: '2027-01-31' });
export const WINTER_LEVELS = ['full', 'colours', 'off'];

export function winterDates(flags) {
  return { start: flags?.winter?.start || WINTER_DEFAULT.start, end: flags?.winter?.end || WINTER_DEFAULT.end };
}
export function validWinterDates({ start, end }) {
  return validFestivalDate(start) && validFestivalDate(end) && start <= end;
}

// Makar Sankranti falls on the 14th or 15th depending on the year and calendar.
const OCCASIONS = {
  '12-24': 'christmas', '12-25': 'christmas',
  '12-31': 'newyear', '01-01': 'newyear',
  '01-14': 'sankranti', '01-15': 'sankranti',
};

/** The running season, or null. `specialDay` (e.g. Republic Day) takes the day over. */
export function winterCampaign(now = new Date(), flags = {}, specialDay = null) {
  if (flags?.features?.winterDecor === false || specialDay) return null;
  const dates = winterDates(flags);
  if (!validWinterDates(dates)) return null;
  const today = istDate(now);
  if (today < dates.start || today > dates.end) return null;
  const occasion = OCCASIONS[today.slice(5)] || null;
  const hour = istHour(now);
  return {
    key: `winter:${seasonYear(dates.start)}`,
    today,
    occasion,
    // One night only: 8 PM on the 31st until 2 AM.
    fireworks: occasion === 'newyear' && (today.endsWith('12-31') ? hour >= 20 : hour < 2),
    phase: winterPhase(now),
  };
}

// The year the winter began in, so moving the first day into January keeps the
// same key and never forgets a student's "off".
const seasonYear = start => Number(start.slice(0, 4)) - (start.slice(5, 7) < '07' ? 1 : 0);
const istHour = now => new Date(now.getTime() + 330 * 60000).getUTCHours();

/** Fog in the morning, a few flakes after dusk, a clear sky while people work. */
export function winterPhase(now) {
  const hour = istHour(now);
  if (hour >= 5 && hour < 11) return 'fog';
  return hour >= 17 || hour < 5 ? 'flakes' : 'clear';
}

export function winterStorageKey(userId, campaignKey) {
  return `pgp2.winter.${encodeURIComponent(userId || 'guest')}.${campaignKey}`;
}
export function readWinterPrefs(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    return { level: WINTER_LEVELS.includes(saved?.level) ? saved.level : 'full', seen: saved?.seen === true };
  } catch { return { level: 'full', seen: false }; }
}
export function saveWinterPrefs(key, prefs) {
  try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { /* Still applies for this visit. */ }
}

const FLAGS_KEY = 'pgp2.winter.flags';
export function saveWinterFlags(flags) {
  try { localStorage.setItem(FLAGS_KEY, JSON.stringify({ winter: flags?.winter, features: { winterDecor: flags?.features?.winterDecor } })); } catch { /* Only avoids a flash. */ }
}
export function readWinterFlags() {
  try { return JSON.parse(localStorage.getItem(FLAGS_KEY) || 'null'); } catch { return null; }
}

const clock = hhmm => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/**
 * Start of the student's first class today, or null once one has begun (or there
 * is none). Reads their enrolment, not the on-screen list: hiding a subject with
 * the filter doesn't cancel its class. Sections match App.jsx's `visible` rules.
 */
export function firstClassStart({ classes, enrolled, provisional, todayISO, now }) {
  const attends = c => {
    const section = enrolled?.[c.code];
    return section !== undefined && (c.section === section || c.section === 'Single' || c.section === 'All' || !!provisional?.has(c.code));
  };
  const starts = (classes || []).filter(c => c.type === 'class' && c.date === todayISO && c.start && attends(c)).map(c => c.start).sort();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return starts.length && starts[0] > time ? starts[0] : null;
}

/**
 * A winter line for mornings and special days; null keeps the usual greetings, so
 * they stay varied across the season. Fog is only mentioned when it is reported.
 */
export function winterGreeting({ campaign, name, firstClass, weatherCode }) {
  if (!campaign) return null;
  const who = name ? `, ${name}` : '';
  if (campaign.occasion === 'christmas') return `Merry Christmas${who}`;
  if (campaign.occasion === 'sankranti') return `Happy Makar Sankranti${who}`;
  if (campaign.occasion === 'newyear') return campaign.today.endsWith('12-31') ? `Last day of ${campaign.today.slice(0, 4)}${who}` : `Happy New Year${who}`;
  if (campaign.phase !== 'fog') return null;
  const opening = weatherCode === 45 || weatherCode === 48 ? 'Foggy start' : 'Winter morning';
  return firstClass ? `${opening}${who}. First class at ${clock(firstClass)}.` : `${opening}${who}. Stay warm.`;
}
