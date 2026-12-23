import { calendarSubscriptionUrl } from "./studentToolkit.js";

// Live-feed subscription links for each calendar app. All of them point at the
// same anonymous /api/calendar feed (course codes, sections and moved sessions only), which the
// calendar app re-polls, so cancellations and room changes flow through.

export const FEED_CALENDAR_NAME = "TermFlow PGP2 Live";

const toWebcal = (feedUrl) => String(feedUrl).replace(/^https?:\/\//i, "webcal://");

/** Google Calendar "subscribe by URL": its `cid` param takes a webcal:// ICS URL. */
export function googleSubscribeLink(feedUrl) {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(toWebcal(feedUrl))}`;
}

/** Apple Calendar (iOS / macOS) opens its own Subscribe dialog for webcal:// URLs. */
export function appleSubscribeLink(feedUrl) {
  return toWebcal(feedUrl);
}

/** Outlook on the web: "Add calendar → Subscribe from web" deep link. */
export function outlookSubscribeLink(feedUrl, name = FEED_CALENDAR_NAME) {
  const params = new URLSearchParams({ url: toWebcal(feedUrl), name });
  return `https://outlook.live.com/calendar/0/addfromweb?${params.toString()}`;
}

/** The https feed URL for the user's picked options. */
export function feedUrlFor({ origin, enrolled = {}, selectedCodes = [], includeExams = true, reminderMinutes = 15, moves = [] }) {
  return calendarSubscriptionUrl(origin, enrolled, {
    selectedCodes: selectedCodes.length ? selectedCodes : undefined,
    includeClasses: true,
    includeExams,
    reminderMinutes,
    moves,
  });
}

/** Subscribe link for a platform: "apple" | "google" | "outlook". */
export function subscribeLinkFor(platform, opts) {
  const feed = feedUrlFor(opts);
  if (platform === "apple") return appleSubscribeLink(feed);
  if (platform === "outlook") return outlookSubscribeLink(feed);
  return googleSubscribeLink(feed);
}

/** Back-compat helper (older callers). */
export function googleSubscribeLinkFor(opts) {
  return subscribeLinkFor("google", opts);
}

// ── Remembered choices (this device) ────────────────────────────
export const CAL_PREFS_KEY = "pgp2.calendar-sync";

export function loadCalendarPrefs() {
  try {
    const raw = localStorage.getItem(CAL_PREFS_KEY);
    const p = raw ? JSON.parse(raw) : null;
    if (p && typeof p === "object") return p;
  } catch { /* corrupt/blocked storage */ }
  return {};
}

/** Does the calendar subscribed to on this device already carry this move? */
export function subscriptionHasMove(move, prefs = loadCalendarPrefs()) {
  return String(prefs.subscribedMoves || "").split(",").includes(`${move.code}:${move.session}:${move.to}`);
}

export function saveCalendarPrefs(patch) {
  try {
    const next = { ...loadCalendarPrefs(), ...patch };
    localStorage.setItem(CAL_PREFS_KEY, JSON.stringify(next));
    return next;
  } catch { return null; }
}
