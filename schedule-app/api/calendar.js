import { env } from "node:process";
import { buildAlarmComponent, escapeICSText, formatICSDateTime, formatUTCDateTime, VTIMEZONE_ASIA_KOLKATA } from "../src/lib/calendarExport.js";
import { backfillBundledScheduleRooms } from "../src/lib/scheduleSnapshotRooms.js";
import { attendanceLinkLines, REGISTRO_ATTENDANCE_URL } from "../src/lib/attendanceLink.js";
import { safeUrl } from "../src/lib/safeUrl.js";
import { applySessionMoves, sessionMovesFromParam } from "../src/lib/sessionMoves.js";
import { applyClassOverrides } from "../supabase/functions/_shared/overrides.js";
import { normalizeClasses } from "../supabase/functions/_shared/scheduleNormalize.js";

const FEED_URL = "https://script.google.com/macros/s/AKfycbwOCmpZAbzN7hRkb-xx6-SDejt3c45E5NBZ0NHuJW8CBRYO4ROJfwE_MI_g4aODwo08Gg/exec";
const MAX_QUERY_LENGTH = 1200;
const MAX_COURSES = 32;
const MAX_FEED_BYTES = 2_000_000;
const sourceUid = Symbol("sourceUid");

const stamp = value => String(value || "").replace(/[-:]/g, "").slice(0, 8);
const time = value => String(value || "00:00").replace(":", "").padEnd(6, "0");
const safeToken = value => /^[A-Za-z0-9._ -]{1,32}$/.test(value);
const queryValue = value => String((Array.isArray(value) ? value[0] : value) ?? "");
const sectionMap = value => new Map(queryValue(value).split(",").slice(0, MAX_COURSES).map(pair => pair.split(":")).filter(pair => pair.length === 2 && safeToken(pair[0]) && safeToken(pair[1])));
const isObject = value => value && typeof value === "object" && !Array.isArray(value);
const sectionMatches = (item, wanted) => !wanted || !item.section || item.section === wanted || item.section === "Single" || item.section === "All";

function legacyUid(item) {
  // Code-less events were excluded from the old feed. Give them an identity
  // that distinguishes different named events at the same time.
  const code = item.code || "event-" + encodeURIComponent(item.name || "");
  return [stamp(item.date), code, time(item.start), item.section || "all"].join("-") + "@termflow.tech";
}

function eventUid(item) {
  if (item[sourceUid]) return item[sourceUid];
  if (!item._ovrKey) return legacyUid(item);
  return [stamp(item.date), "override", encodeURIComponent(item._ovrKey)].join("-") + "@termflow.tech";
}

export function validCalendarQuery(query = {}) {
  const raw = ["courses", "sections", "moves", "classes", "exams", "reminder"].map(key => queryValue(query[key]));
  if (raw.join("&").length > MAX_QUERY_LENGTH) return false;
  const courses = queryValue(query.courses).split(",").filter(Boolean);
  if (!courses.length || courses.length > MAX_COURSES || courses.some(code => !safeToken(code))) return false;
  const reminder = queryValue(query.reminder);
  return !reminder || /^\d{1,4}$/.test(reminder);
}

export function calendarEvents(payload, query = {}, overrides = {}) {
  const courses = new Set(queryValue(query.courses).split(",").slice(0, MAX_COURSES).filter(safeToken));
  const sections = sectionMap(query.sections);
  const includeClasses = queryValue(query.classes) !== "0";
  const includeExams = queryValue(query.exams) !== "0";
  const legend = payload?.LEGEND || {};
  const rows = Array.isArray(payload?.CLASSES) ? backfillBundledScheduleRooms(payload.CLASSES).filter(Boolean) : [];
  const visible = [], hidden = [];
  for (const row of rows) {
    // When normalization collapses A/B duplicates, prefer the original row
    // that this subscriber would already have seen.
    const matched = courses.has(row.code) && sectionMatches(row, sections.get(row.code));
    (matched ? visible : hidden).push(row);
  }
  const source = normalizeClasses([...visible, ...hidden], {
    legend,
    combinedSections: payload?.COMBINED_SECTIONS,
    allocations: Object.values(payload?.STUDENTS || {}),
    decorate: (row, raw) => ({ ...row, [sourceUid]: legacyUid(raw) }),
  });
  const exams = new Set();
  // Sessions the subscriber attends with the other section (clash moves).
  const moves = sessionMovesFromParam(queryValue(query.moves), sections);
  return applySessionMoves(applyClassOverrides(source, overrides, { includeAddedKey: true }), moves).filter(item => {
    if (!item.type || item.type === "class") {
      return includeClasses && courses.has(item.code) && sectionMatches(item, sections.get(item.code));
    }
    if (item.type !== "exam" || !includeExams) return false;
    const inferredCode = (item.name || "").match(/^([A-Za-z]{2,8})\b/)?.[1]?.toUpperCase();
    const code = item.code || (Object.hasOwn(legend, inferredCode) ? inferredCode : "");
    if (code && (!courses.has(code) || !sectionMatches(item, sections.get(code)))) return false;
    const key = JSON.stringify([item.date, item.start, code, item.name]);
    if (exams.has(key)) return false;
    exams.add(key);
    return true;
  }).sort((a, b) => a.date.localeCompare(b.date) || String(a.start).localeCompare(String(b.start)));
}

const validTime = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;
const calendarTime = (date, value) => validTime.test(value) ? formatICSDateTime(date, value.padStart(5, "0")) : "";

export function buildCalendar(events, query = {}, attendanceLinks = null) {
  const requestedReminder = queryValue(query.reminder);
  const reminder = /^\d{1,4}$/.test(requestedReminder) ? Math.min(1440, Number(requestedReminder)) : 15;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TermFlow//Live Schedule//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:TermFlow PGP2 Live", "X-WR-TIMEZONE:Asia/Kolkata", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H", VTIMEZONE_ASIA_KOLKATA];
  const dtStamp = formatUTCDateTime();
  const emitted = new Set();
  for (const item of events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date) || item.type === "cancelled") continue;
    const start = calendarTime(item.date, item.start);
    const end = calendarTime(item.date, item.end);
    const uid = eventUid(item);
    if (!start || emitted.has(uid)) continue;
    emitted.add(uid);
    const title = [item.code, item.name || item.session || "Scheduled session"].filter(Boolean).join(" · ");
    const details = [item.section && "Section " + (item.movedFrom || item.section), item.faculty].filter(Boolean).join(" · ");
    const attendance = attendanceLinkLines(item, attendanceLinks);
    const description = attendance.length ? [details, "", ...attendance].join("\n") : details;
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + escapeICSText(uid),
      "DTSTAMP:" + dtStamp,
      "DTSTART;TZID=Asia/Kolkata:" + start,
    );
    if (end > start) lines.push("DTEND;TZID=Asia/Kolkata:" + end);
    lines.push("SUMMARY:" + escapeICSText(title), "LOCATION:" + escapeICSText(item.room), "DESCRIPTION:" + escapeICSText(description));
    if (reminder) lines.push(buildAlarmComponent(reminder, title));
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

async function fetchJson(url, headers = {}) {
  const result = await fetch(url, {
    redirect: "follow",
    headers: { accept: "application/json", ...headers },
    signal: AbortSignal.timeout(8000),
  });
  if (!result.ok) throw Object.assign(new Error("Calendar source returned " + result.status), { status: result.status });
  const body = await result.text();
  if (new TextEncoder().encode(body).byteLength > MAX_FEED_BYTES) throw new Error("Calendar source exceeded size limit");
  return JSON.parse(body);
}

async function fetchPublishedFlags() {
  const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const apiKey = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
  if (!url || !apiKey) throw new Error("Calendar config source is missing");
  const read = path => fetchJson(new URL(path, url), { apikey: apiKey });
  let flags;
  try {
    const [classOverrides, switches] = await Promise.all([
      read("/rest/v1/rpc/published_class_overrides"),
      read("/rest/v1/rpc/published_calendar_switches"),
    ]);
    // Both are null when the config row is missing.
    flags = isObject(classOverrides) && isObject(switches) ? { ...switches, classOverrides } : null;
  } catch (error) {
    // PostgREST answers 404 (PGRST202) until the migration creating them runs.
    if (error.status !== 404) throw error;
    const rows = await read("/rest/v1/system_config?" + new URLSearchParams({ select: "flags", id: "eq.global", limit: "1" }));
    flags = Array.isArray(rows) && rows[0]?.flags;
  }
  if (!isObject(flags) || (flags.classOverrides != null && !isObject(flags.classOverrides))) {
    throw new Error("Calendar overrides could not be verified");
  }
  return flags;
}

// Mirrors the app: no attendance links when attendance is switched off, and no
// Registro link when that integration is.
function attendanceLinksFor(flags) {
  if (flags.enableAttendance === false) return null;
  return { registroUrl: flags.enableRegistroSync === false ? "" : safeUrl(flags.registroAttendanceUrl) || REGISTRO_ATTENDANCE_URL };
}

export default async function handler(request, response) {
  response.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "HEAD"].includes(request.method || "GET")) {
    response.setHeader("Allow", "GET, HEAD");
    return response.status(405).json({ error: "Method not allowed" });
  }
  if (!validCalendarQuery(request.query || {})) {
    response.setHeader("Cache-Control", "no-store");
    return response.status(400).json({ error: "Invalid calendar options" });
  }
  try {
    const [payload, flags] = await Promise.all([
      fetchJson(FEED_URL),
      fetchPublishedFlags(),
    ]);
    if (!Array.isArray(payload?.CLASSES) || payload.error) throw new Error("Calendar schedule could not be verified");
    const events = calendarEvents(payload, request.query || {}, flags.classOverrides || {});
    response.setHeader("Content-Type", "text/calendar; charset=utf-8");
    response.setHeader("Content-Disposition", 'inline; filename="termflow-live.ics"');
    response.setHeader("Cache-Control", "public, max-age=300, s-maxage=300, stale-while-revalidate=900");
    const calendar = buildCalendar(events, request.query || {}, attendanceLinksFor(flags));
    response.status(200).send(request.method === "HEAD" ? "" : calendar);
  } catch {
    response.setHeader("Cache-Control", "no-store");
    response.status(503).json({ error: "Calendar feed unavailable" });
  }
}
