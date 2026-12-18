import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight, BookOpenCheck, CalendarClock, CheckCircle2, ChevronDown,
  CircleDot, ClipboardCheck, Clock3, Focus, GraduationCap, ListChecks, MapPin, MoonStar,
  Plus, Sparkles, Target, X,
} from "lucide-react";
import { isExamSession, sessionKey } from "../lib/attendance.js";
import { loadAssignments } from "../lib/assignments.js";
import { courseHubId, courseHubStamp, updateCourseHubItems } from "../lib/courseHubStore.js";
import { useTodayCourseNotes } from "../lib/useTodayCourseNotes.js";
import { readToolkitValue, TOOLKIT_KEYS } from "../lib/studentToolkit.js";
import { fmtTime12 } from "../lib/datetime.js";
import { buildTodayCommandState, readTodayGoals, TODAY_FOCUS_KEY, writeTodayGoals } from "../lib/todayEnhancements.js";
import "../styles/today-command-center.css";

const labelDate = iso => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const goalId = () => `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

function ActionCard({ id, icon: Icon, eyebrow, title, children, onDismiss }) {
  return <article className={`today-action-card today-action-${id}`}>
    <div className="today-action-icon"><Icon size={15} /></div>
    <div className="today-action-copy"><span>{eyebrow}</span><h3>{title}</h3>{children}</div>
    <button type="button" className="today-action-dismiss" aria-label={`Dismiss ${title}`} onClick={() => onDismiss(id)}><X size={13} /></button>
  </article>;
}

export default function TodayCommandCenter({
  todayList = [], tomorrowList = [], examSessions, enrolled, attendance = {}, now, todayISO, termNumber,
  changeCount = 0, onNavigate, onOpenSession, onOpenCourse, onMarkAttendance, onOpenAssignment, onOpenExam,
  attendanceEnabled = true, examsEnabled = true,
  focusMode: controlledFocusMode, onFocusModeChange, onRemove,
}) {
  const [assignments, setAssignments] = useState(loadAssignments);
  const savedCourseItems = useTodayCourseNotes();
  const term = String(termNumber || "current");
  const courseItems = useMemo(() => savedCourseItems.filter(item => String(item.term || "current") === term), [savedCourseItems, term]);
  const [goals, setGoals] = useState(() => readTodayGoals(todayISO));
  const [goalDraft, setGoalDraft] = useState("");
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [showAllActions, setShowAllActions] = useState(false);
  const [dismissed, setDismissed] = useState(() => new Set());
  const [localFocusMode, setFocusMode] = useState(() => {
    try { return localStorage.getItem(TODAY_FOCUS_KEY) === "1"; } catch { return false; }
  });
  const focusMode = controlledFocusMode ?? localFocusMode;
  const [capture, setCapture] = useState({ takeaway: "", doubt: "", review: false });
  const [noteResult, setNoteResult] = useState("");
  const state = useMemo(() => buildTodayCommandState({ todayList, tomorrowList, examSessions, enrolled, attendance, assignments, courseItems, now }), [todayList, tomorrowList, examSessions, enrolled, attendance, assignments, courseItems, now]);
  const queue = state.academicQueue.filter(action => attendanceEnabled || action.kind !== "attendance");
  const exam = examsEnabled ? state.nextExam : null;
  const openExam = onOpenExam || onOpenSession;
  const openAssignment = task => { if (onOpenAssignment) onOpenAssignment(task.code, task); else onNavigate?.("assignments"); };
  const studyToday = readToolkitValue(TOOLKIT_KEYS.study, []).filter(item => item.date === todayISO && item.status !== "done");
  const careerDue = readToolkitValue(TOOLKIT_KEYS.careers, []).filter(item => item.deadline === todayISO && !["rejected", "withdrawn", "offered"].includes(item.stage));
  const reviewDue = courseItems.filter(item => !item.deleted && item.kind === "topic" && item.details?.flagged && (!item.details.reviewAt || item.details.reviewAt <= todayISO));
  const nextTaskForCourse = state.next ? state.pendingTasks.find(item => item.code === state.next.code) : null;
  const lastCourseNote = state.next ? courseItems.filter(item => !item.deleted && item.kind === "note" && item.code === state.next.code).sort((a, b) => b.updatedAt - a.updatedAt)[0] : null;
  const completedGoals = goals.filter(goal => goal.done).length;

  useEffect(() => { if (controlledFocusMode === undefined) onFocusModeChange?.(focusMode); }, [focusMode, controlledFocusMode, onFocusModeChange]);
  useEffect(() => {
    const refresh = () => setAssignments(loadAssignments());
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => { window.removeEventListener("focus", refresh); window.removeEventListener("storage", refresh); };
  }, []);
  const updateGoals = next => { setGoals(next); writeTodayGoals(todayISO, next); };
  const addGoal = event => {
    event.preventDefault();
    if (!goalDraft.trim() || goals.length >= 3) return;
    updateGoals([...goals, { id: goalId(), text: goalDraft.trim(), done: false }]);
    setGoalDraft("");
  };
  const toggleFocus = () => {
    const next = !focusMode;
    if (controlledFocusMode === undefined) setFocusMode(next);
    else onFocusModeChange?.(next);
    try { localStorage.setItem(TODAY_FOCUS_KEY, next ? "1" : "0"); } catch { /* optional preference */ }
  };
  const dismiss = id => setDismissed(current => new Set([...current, id]));

  const saveCapture = event => {
    event.preventDefault();
    if (!state.recent || (!capture.takeaway.trim() && !capture.doubt.trim())) return;
    const stamp = courseHubStamp();
    const base = {
      term, code: state.recent.code, url: "", deleted: false,
      updatedAt: stamp, pending: true, done: false,
    };
    const note = {
      ...base, id: courseHubId(), kind: "note", sessionKey: sessionKey(state.recent),
      title: `Class · ${labelDate(state.recent.date)} ${state.recent.start}`,
      details: { sessionDate: state.recent.date, takeaway: capture.takeaway.trim(), doubt: capture.doubt.trim(), followUp: capture.review ? "Review this class" : "" },
    };
    const nextItems = [note];
    if (capture.review) nextItems.push({
      ...base, id: courseHubId(), kind: "topic", sessionKey: "", title: `Review · ${state.recent.name || state.recent.code}`,
      details: { question: `What were the key ideas from ${state.recent.name || state.recent.code}?`, answer: capture.takeaway.trim(), flagged: true, reviewAt: todayISO, reviewStep: -1 },
    });
    if (!updateCourseHubItems(current => [...current, ...nextItems])) { setNoteResult("Couldn’t save on this device. Try again."); return; }
    setCapture({ takeaway: "", doubt: "", review: false });
    setNoteResult("Saved on this device. Course Learning will sync when connected.");
  };

  const contextCards = [];
  if (state.transition) contextCards.push({ id: "transition", priority: 1 });
  if (state.next && !isExamSession(state.next) && state.minutesToNext >= 0 && state.minutesToNext <= 60) contextCards.push({ id: "readiness", priority: 2 });
  if (state.recent) contextCards.push({ id: "capture", priority: 3 });
  if (state.endOfDay) contextCards.push({ id: "closeout", priority: 4 });
  if (state.freeDay) contextCards.push({ id: "free-day", priority: 5 });
  if ((now.getHours() >= 17 || state.endOfDay || state.freeDay) && state.tomorrowFirst) contextCards.push({ id: "tomorrow", priority: 6 });
  const visibleCards = contextCards.filter(card => !dismissed.has(card.id)).sort((a, b) => a.priority - b.priority).slice(0, 2);

  const renderCard = ({ id }) => {
    if (id === "transition") return <ActionCard key={id} id={id} icon={MapPin} eyebrow="ROOM TRANSITION" title={`${state.transition.gap} minutes to move`} onDismiss={dismiss}><p>{state.transition.previous.room} → {state.transition.next.room} before {state.transition.next.code || state.transition.next.name}.</p><button onClick={() => onOpenSession?.(state.transition.next)}>Open class details <ArrowRight size={14} /></button></ActionCard>;
    if (id === "readiness") return <ActionCard key={id} id={id} icon={BookOpenCheck} eyebrow="NEXT CLASS" title={`${state.next.code || state.next.name} in ${state.minutesToNext} min`} onDismiss={dismiss}><p>{state.next.room || "Room TBA"}{nextTaskForCourse ? ` · ${nextTaskForCourse.title} due ${nextTaskForCourse.dueDate || "soon"}` : lastCourseNote?.details?.takeaway ? ` · Last note: ${lastCourseNote.details.takeaway}` : " · No pending prep found"}</p><div className="today-action-buttons"><button onClick={() => onOpenSession?.(state.next)}>Class prep</button><button onClick={() => onOpenCourse?.(state.next.code)}>Course hub</button></div></ActionCard>;
    if (id === "capture") return <ActionCard key={id} id={id} icon={Sparkles} eyebrow="AFTER CLASS" title={`Capture ${state.recent.code || state.recent.name}`} onDismiss={dismiss}><form className="today-capture" onSubmit={saveCapture}><input aria-label="Key takeaway" maxLength="500" value={capture.takeaway} onChange={event => setCapture({ ...capture, takeaway: event.target.value })} placeholder="One key takeaway…" /><input aria-label="Doubt to clarify" maxLength="300" value={capture.doubt} onChange={event => setCapture({ ...capture, doubt: event.target.value })} placeholder="A doubt to clarify…" /><label><input type="checkbox" checked={capture.review} onChange={event => setCapture({ ...capture, review: event.target.checked })} /> Add to revision queue</label><button type="submit">Save to Course Learning</button></form></ActionCard>;
    if (id === "closeout") return <ActionCard key={id} id={id} icon={MoonStar} eyebrow="DAY CLOSEOUT" title="Classes wrapped for today" onDismiss={dismiss}><p>{state.nextTask ? `Next deadline · ${state.nextTask.title}${state.nextTask.dueDate ? ` · ${labelDate(state.nextTask.dueDate)}` : ""}` : state.tomorrowFirst ? `Tomorrow starts at ${fmtTime12(state.tomorrowFirst.start)}.` : "No pending academic tasks found."}</p></ActionCard>;
    if (id === "free-day") return <ActionCard key={id} id={id} icon={Target} eyebrow="FREE DAY" title="Shape the day your way" onDismiss={dismiss}><p>{state.pendingTasks.length} open task{state.pendingTasks.length === 1 ? "" : "s"} · {reviewDue.length} revision item{reviewDue.length === 1 ? "" : "s"} · {studyToday.length} study plan{studyToday.length === 1 ? "" : "s"}{careerDue.length ? ` · ${careerDue.length} placement deadline` : ""}</p><div className="today-action-buttons"><button onClick={() => onNavigate?.("assignments")}>Open tasks</button><button onClick={() => onNavigate?.("planner")}>Open planner</button></div></ActionCard>;
    if (id === "tomorrow") return <ActionCard key={id} id={id} icon={CalendarClock} eyebrow="TOMORROW PREVIEW" title={`${state.tomorrowFirst.code || state.tomorrowFirst.name} at ${fmtTime12(state.tomorrowFirst.start)}`} onDismiss={dismiss}><p>{state.tomorrowFirst.room || "Room TBA"}{state.tomorrowFirst.start < "09:00" ? " · Early start" : ""}{state.nextTask?.dueDate === state.tomorrowFirst.date ? ` · ${state.nextTask.title} is due` : ""}</p><button onClick={() => onNavigate?.("tomorrow")}>Open tomorrow <ArrowRight size={14} /></button></ActionCard>;
    return null;
  };

  return <section className={`today-command${focusMode ? " is-focus" : ""}`} aria-labelledby="today-command-title">
    <header className="today-command-head">
      <div className="today-command-title-wrap">
        <span className="today-command-badge"><Sparkles size={11} /> TODAY COMMAND</span>
        <h2 id="today-command-title">Keep the day moving</h2>
      </div>
      <div className="today-command-controls">
        <button type="button" className={`today-focus-toggle${focusMode ? " is-active" : ""}`} aria-pressed={focusMode} onClick={toggleFocus}>
          <Focus size={13} /> <span>{focusMode ? "Exit focus" : "Focus"}</span>
        </button>
        <button type="button" className="today-command-remove" onClick={onRemove} aria-label="Remove Today Command from the Today page" title="Remove from Today">
          <X size={14} />
        </button>
      </div>
    </header>
    <div className="today-progress" aria-label={`${state.progress}% of today's scheduled sessions complete`}>
      <div className="today-stat-pill"><span>Day:</span> <strong>{state.teaching.filter(item => new Date(`${item.date}T${item.end}`) <= now).length}/{state.teaching.length || 0}</strong></div>
      <div className="today-progress-track" title={`${state.progress}% complete`}><span style={{ width: `${state.progress}%` }} /></div>
      {attendanceEnabled && <div className="today-stat-pill"><span>Attendance</span> <strong>{state.marked.length}/{state.completed.length || 0}</strong></div>}
      <div className="today-stat-pill"><span>Goals:</span> <strong>{completedGoals}/{goals.length || 0}</strong></div>
    </div>
    <div className="today-brief" aria-label="Today's priority brief">
      <button type="button" onClick={() => state.current || state.next ? onOpenSession?.(state.current || state.next) : onNavigate?.("fullSchedule")}>
        <Clock3 size={14} />
        <span><small>Next</small><strong>{state.current ? `${state.current.code || state.current.name} now` : state.next ? `${state.next.code || state.next.name} · ${fmtTime12(state.next.start)}` : "No more classes"}</strong></span>
      </button>
      <button type="button" onClick={() => state.nextTask ? openAssignment(state.nextTask) : onNavigate?.("assignments")}>
        <ClipboardCheck size={14} />
        <span><small>Deadline</small><strong>{state.nextTask ? `${state.nextTask.title}${state.nextTask.dueDate ? ` · ${labelDate(state.nextTask.dueDate)}` : ""}` : "Nothing pending"}</strong></span>
      </button>
      <button type="button" disabled={!changeCount && (!attendanceEnabled || !state.unmarked.length)} onClick={() => onNavigate?.(changeCount ? "notifications" : "attendance")}>
        <CircleDot size={14} />
        <span><small>Updates</small><strong>{changeCount ? `${changeCount} schedule update${changeCount > 1 ? "s" : ""}` : attendanceEnabled && state.unmarked.length ? `${state.unmarked.length} attendance mark${state.unmarked.length > 1 ? "s" : ""}` : "No schedule updates"}</strong></span>
      </button>
    </div>
    {exam && <button type="button" className="today-exam-focus" onClick={() => openExam?.(exam)}>
      <GraduationCap size={19} aria-hidden="true" /><span><small>{exam.date === todayISO ? "Exam today" : "Next exam"}</small><strong>{exam.name || exam.code || "Scheduled exam"}</strong><span>{labelDate(exam.date)} · {exam.start ? fmtTime12(exam.start) : "Time TBA"}{exam.end ? `–${fmtTime12(exam.end)}` : ""} · {exam.room || "Room TBA"}</span></span><ArrowRight size={16} aria-hidden="true" />
    </button>}
    {queue.length > 0 && <section className="today-academic-queue" aria-label="Academic actions">
      <h3>Academic actions</h3>
      <ul>{(showAllActions ? queue : queue.slice(0, 4)).map(({ kind, id, item }) => <li key={id}>
        <span><strong>{kind === "attendance" ? item.name || item.code : item.title || "Assignment"}</strong><small>{kind === "attendance" ? `Attendance · ${fmtTime12(item.start)}` : kind === "revision" ? `${item.code} revision · Due to review` : `${item.code} assignment · ${item.dueDate < todayISO ? "Overdue" : `Due ${labelDate(item.dueDate)}`}`}</small></span>
        <div className="today-action-buttons">{kind === "attendance" && onMarkAttendance ? <><button type="button" onClick={() => onMarkAttendance(item, "present")} aria-label={`Mark ${item.code} at ${fmtTime12(item.start)} present`}>Present</button><button type="button" onClick={() => onMarkAttendance(item, "absent")} aria-label={`Mark ${item.code} at ${fmtTime12(item.start)} absent`}>Absent</button></> : <button type="button" onClick={() => kind === "revision" ? onOpenCourse?.(item.code) : kind === "attendance" ? onNavigate?.("attendance") : openAssignment(item)}>{kind === "revision" ? "Review" : "Open"}</button>}</div>
      </li>)}</ul>
      {queue.length > 4 && <button type="button" className="today-queue-toggle" aria-expanded={showAllActions} onClick={() => setShowAllActions(current => !current)}>{showAllActions ? "Show fewer" : `Show all ${queue.length} actions`}</button>}
    </section>}
    {noteResult && <div className="today-saved" role="status"><CheckCircle2 size={13} /> {noteResult}</div>}
    {visibleCards.length > 0 && <div className="today-action-grid">{visibleCards.map(renderCard)}</div>}
    <div className={`today-goals${goalsOpen ? " is-open" : ""}`}>
      <button type="button" className="today-goals-toggle" onClick={() => setGoalsOpen(value => !value)} aria-expanded={goalsOpen}>
        <span><ListChecks size={14} /><strong>Daily goals</strong><small>{goals.length ? `${completedGoals}/${goals.length} complete` : "Set up to 3 priorities"}</small></span>
        <ChevronDown size={14} />
      </button>
      {goalsOpen && <div className="today-goals-body">
        {goals.map(goal => <label key={goal.id}>
          <input type="checkbox" checked={goal.done} onChange={() => updateGoals(goals.map(item => item.id === goal.id ? { ...item, done: !item.done } : item))} />
          <span>{goal.text}</span>
          <button type="button" aria-label={`Remove ${goal.text}`} onClick={() => updateGoals(goals.filter(item => item.id !== goal.id))}><X size={13} /></button>
        </label>)}
        {goals.length < 3 && <form onSubmit={addGoal}>
          <input maxLength="100" value={goalDraft} onChange={event => setGoalDraft(event.target.value)} placeholder="Add today’s priority" aria-label="New daily goal" />
          <button type="submit"><Plus size={13} /> Add</button>
        </form>}
      </div>}
    </div>
  </section>;
}
