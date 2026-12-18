import { isExamSession, sessionKey } from "./attendance.js";
import { ymd } from "./datetime.js";

export const TODAY_GOALS_KEY = "pgp2.today-goals";
export const TODAY_FOCUS_KEY = "pgp2.today-focus-mode";

const at = (session, field) => {
  const [year, month, day] = String(session?.date || "").split("-").map(Number);
  const [hour, minute] = String(session?.[field] || "00:00").split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute);
};

const isTeaching = session => session?.type === "class" || session?.type === "exam";
const isAttendanceClass = session => session?.type === "class" && !isExamSession(session);

export function flattenPendingAssignments(assignments = {}) {
  return Object.entries(assignments).flatMap(([code, items]) => (Array.isArray(items) ? items : [])
    .filter(item => !item.completed)
    .map(item => ({ ...item, code })))
    .sort((a, b) => (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31"));
}

export function findRoomTransition(list = [], now = new Date()) {
  const teaching = list.filter(isTeaching).slice().sort((a, b) => at(a, "start") - at(b, "start"));
  for (let index = 1; index < teaching.length; index += 1) {
    const previous = teaching[index - 1];
    const next = teaching[index];
    const gap = Math.round((at(next, "start") - at(previous, "end")) / 60000);
    const minutesToNext = Math.round((at(next, "start") - now) / 60000);
    if (minutesToNext >= 0 && minutesToNext <= 60 && gap >= 0 && gap <= 20 && previous.room && next.room && previous.room !== next.room) {
      return { previous, next, gap, minutesToNext };
    }
  }
  return null;
}

export function buildTodayCommandState({ todayList = [], tomorrowList = [], examSessions = [...todayList, ...tomorrowList], enrolled, attendance = {}, assignments = {}, courseItems = [], now = new Date() } = {}) {
  const teaching = todayList.filter(isTeaching);
  const classes = todayList.filter(isAttendanceClass);
  const completed = classes.filter(session => at(session, "end") <= now);
  const marked = completed.filter(session => Boolean(attendance[sessionKey(session)]));
  const unmarked = completed.filter(session => !attendance[sessionKey(session)]);
  const current = teaching.find(session => at(session, "start") <= now && now < at(session, "end")) || null;
  const upcoming = teaching.filter(session => at(session, "start") > now).sort((a, b) => at(a, "start") - at(b, "start"));
  const next = upcoming[0] || null;
  const minutesToNext = next ? Math.round((at(next, "start") - now) / 60000) : null;
  const recent = [...completed].sort((a, b) => at(b, "end") - at(a, "end"))[0] || null;
  const recentAge = recent ? Math.round((now - at(recent, "end")) / 60000) : null;
  const hasRecentNote = recent ? courseItems.some(item => !item.deleted && item.kind === "note" && item.sessionKey === sessionKey(recent)) : false;
  const inCourse = code => enrolled == null || Object.hasOwn(enrolled, code);
  const pendingTasks = flattenPendingAssignments(assignments).filter(task => inCourse(task.code));
  const today = ymd(now);
  const deadline = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3));
  const dueTasks = pendingTasks.filter(task => task.dueDate && task.dueDate <= deadline);
  const dueReviews = courseItems.filter(item => inCourse(item.code) && !item.deleted && !item.done && item.kind === "topic"
    && item.details?.flagged && (!item.details.reviewAt || item.details.reviewAt <= today));
  const nextWeek = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
  const nextExam = examSessions.filter(item => isExamSession(item) && !/^(?:term registration|lunch\s+break)$/i.test(item.name || "")
    && (!item.code || (inCourse(item.code) && (enrolled == null || !item.section || item.section === "All" || item.section === "Single" || item.section === enrolled[item.code])))
    && item.date >= today && item.date <= nextWeek && (item.date > today || !item.end || at(item, "end") > now))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start || "24:00").localeCompare(b.start || "24:00"))[0] || null;
  const academicQueue = [
    ...dueTasks.filter(task => task.dueDate <= today).map(item => ({ kind: "assignment", id: `assignment:${item.code}:${item.id || item.title}`, item })),
    ...unmarked.map(item => ({ kind: "attendance", id: `attendance:${sessionKey(item)}`, item })),
    ...dueReviews.map(item => ({ kind: "revision", id: `revision:${item.id}`, item })),
    ...dueTasks.filter(task => task.dueDate > today).map(item => ({ kind: "assignment", id: `assignment:${item.code}:${item.id || item.title}`, item })),
  ];
  const tomorrowFirst = tomorrowList.filter(isTeaching).sort((a, b) => at(a, "start") - at(b, "start"))[0] || null;
  const endOfDay = teaching.length > 0 && !current && upcoming.length === 0;
  const progress = teaching.length ? Math.round((teaching.filter(session => at(session, "end") <= now).length / teaching.length) * 100) : 0;
  return {
    teaching,
    classes,
    completed,
    marked,
    unmarked,
    current,
    next,
    minutesToNext,
    recent: recentAge != null && recentAge >= 0 && recentAge <= 90 && !hasRecentNote ? recent : null,
    pendingTasks,
    academicQueue,
    nextExam,
    nextTask: pendingTasks[0] || null,
    tomorrowFirst,
    endOfDay,
    freeDay: teaching.length === 0,
    transition: findRoomTransition(todayList, now),
    progress,
  };
}

export function readTodayGoals(date, storage = localStorage) {
  try {
    const all = JSON.parse(storage.getItem(TODAY_GOALS_KEY) || "{}");
    return Array.isArray(all?.[date]) ? all[date].slice(0, 3) : [];
  } catch { return []; }
}

export function writeTodayGoals(date, goals, storage = localStorage) {
  try {
    const all = JSON.parse(storage.getItem(TODAY_GOALS_KEY) || "{}");
    storage.setItem(TODAY_GOALS_KEY, JSON.stringify({ ...all, [date]: goals.slice(0, 3) }));
    return true;
  } catch { return false; }
}
