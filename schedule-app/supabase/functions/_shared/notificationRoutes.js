const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;
const codePattern = /^[\w. -]{1,80}$/;
const sectionPattern = /^[\w-]{1,24}$/;
const noticePattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const changePattern = /^[\w-]{1,100}$/;

function focus(noticeId, changeId) {
  return {
    ...(noticePattern.test(noticeId || "") ? { noticeId } : {}),
    ...(changePattern.test(changeId || "") ? { changeId } : {}),
  };
}

function sessionTarget({ date, code, start, section, originalStart } = {}, linked = {}) {
  if (!datePattern.test(date || "") || !codePattern.test(code || "") || !timePattern.test(start || "")) return null;
  return {
    date, code, start: start.padStart(5, "0"),
    ...(sectionPattern.test(section || "") ? { section } : {}),
    ...(timePattern.test(originalStart || "") ? { originalStart: originalStart.padStart(5, "0") } : {}),
    ...linked,
  };
}

function queryLink(view, values) {
  return "/?" + new URLSearchParams({ view, ...values });
}

export function pushSessionFromParams(params) {
  if (params.get("view") !== "fullSchedule") return null;
  return sessionTarget(Object.fromEntries(params), focus(params.get("notice"), params.get("change")));
}

export function notificationFocusFromParams(params) {
  if (params.get("view") !== "notifications") return null;
  const linked = focus(params.get("notice"), params.get("change"));
  return Object.keys(linked).length ? linked : null;
}

export function scheduleAnnouncementFocus(detail = {}, noticeId, dedupKey = "") {
  const legacyChangeId = /^change:([\w-]+)$/.exec(dedupKey || "")?.[1];
  return focus(noticeId, detail?.feed_change_id || legacyChangeId);
}

export function scheduleNotificationSession(type, detail = {}, noticeId, dedupKey) {
  if (!detail) return null;
  const effective = detail.effective || detail;
  const exact = type === "class_reminder"
    || (type === "class_cancelled" && detail.restored === true && detail.session_verified === true)
    || (type === "schedule_change" && (detail.session_verified === true || (detail.publication_revision != null && /@\d{1,2}:\d{2}$/.test(dedupKey || ""))));
  if (!exact || effective.type === "cancelled") return null;
  return sessionTarget({
    date: effective.date || detail.date,
    code: effective.code || detail.code,
    start: effective.start || detail.start,
    section: effective.section || detail.section,
    originalStart: detail.original_start || detail.before?.start,
  }, scheduleAnnouncementFocus(detail, noticeId, dedupKey));
}

export function scheduleNoticeLink(view, { noticeId, changeId, ...session } = {}) {
  return queryLink(view, {
    ...session,
    ...(noticeId ? { notice: noticeId } : {}),
    ...(changeId ? { change: changeId } : {}),
  });
}
