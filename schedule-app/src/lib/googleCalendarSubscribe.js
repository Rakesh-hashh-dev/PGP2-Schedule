import { calendarSubscriptionUrl } from "./studentToolkit.js";

/**
 * Google Calendar "subscribe by URL" link. Google's `cid` param accepts a
 * webcal:// (or https://) ICS URL; it is added as a live, auto-refreshing calendar.
 */
export function googleSubscribeLink(feedUrl) {
  const webcal = String(feedUrl).replace(/^https?:\/\//i, "webcal://");
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
}

/** Personal live-feed subscribe link built from the user's enrolled courses + picked options. */
export function googleSubscribeLinkFor({ origin, enrolled = {}, selectedCodes = [], includeExams = true, reminderMinutes = 15 }) {
  const feed = calendarSubscriptionUrl(origin, enrolled, {
    selectedCodes: selectedCodes.length ? selectedCodes : undefined,
    includeClasses: true,
    includeExams,
    reminderMinutes,
  });
  return googleSubscribeLink(feed);
}
