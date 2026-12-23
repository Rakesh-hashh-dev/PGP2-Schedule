import { isExamSession, sessionKey } from "./attendanceSession.js";

// "Mark attendance" links in calendar events. The link names one class; the
// app then asks Present or Absent, so opening it by accident records nothing.

export const APP_ORIGIN = "https://pgp2.termflow.tech";
export const REGISTRO_ATTENDANCE_URL = "https://registro-iimsambalpur.edtex.in/#/stu/attendance";
const KEY = /^(\d{4}-\d{2}-\d{2})_(\d{1,2}:\d{2})_([^_]{1,40})_([^_]{1,24})$/;

/**
 * Description lines for a class event; [] for exams and rows without a course.
 * `links` = { registroUrl } ("" leaves the official record out), or falsy for none.
 */
export function attendanceLinkLines(event, links) {
  if (!links || !event?.code || !event.section || (event.type && event.type !== "class") || isExamSession(event)) return [];
  const key = sessionKey(event);
  if (!KEY.test(key)) return [];
  return [
    `Mark attendance: ${APP_ORIGIN}/?view=attendance&attend=${encodeURIComponent(key)}`,
    links.registroUrl ? `Official record (Registro): ${links.registroUrl}` : "",
  ].filter(Boolean);
}

export function attendKeyFromParams(params) {
  const key = params.get("attend");
  return key && KEY.test(key) ? key : null;
}

/**
 * The student's class for a link. Calendars refresh slowly, so if the exact
 * class has since changed time, accept the course's only class that day.
 */
export function classForAttendKey(key, classes, enrolled) {
  const [, date, start, code] = KEY.exec(key || "") || [];
  if (!date) return null;
  const mine = (classes || []).filter((c) => c.date === date && c.code === code && enrolled?.[code]
    && (!c.type || c.type === "class") && !isExamSession(c)
    && (c.section === "Single" || c.section === "All" || c.section === enrolled[code]));
  return mine.find((c) => sessionKey(c) === key)
    || mine.find((c) => c._originalStart === start)
    || (mine.length === 1 ? mine[0] : null);
}
