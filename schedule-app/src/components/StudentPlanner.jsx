import { Activity as PlannerActivity, Suspense, useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowRight, BarChart3, BellRing, Bus,
  CalendarClock, CalendarDays, CalendarOff, CalendarSync, CheckCircle2,
  ChevronRight, CircleGauge, Cloud, CloudOff, Sparkles, Target,
  Workflow,
} from "lucide-react";
import { loadAssignments } from "../lib/assignments.js";
import { useAppControls } from "../lib/appControls.js";
import { bidflowMilestones } from "../lib/bidflowPlan.js";
import { loadPlacements, upcomingDeadlines } from "../lib/placements.js";
import { fmtTime12, ymd } from "../lib/datetime.js";
import {
  ATTENDANCE_TARGET, buildAttendanceForecast, buildDailyBrief, buildPlannerInsights,
  buildAttendanceScenario, buildWeeklyPlanner, findFreeWindows, flattenAssignments, minutesLabel,
} from "../lib/studentPlanner.js";
import { OfflineSyncCenter, SmartCalendar } from "./StudentPlannerTools.jsx";
import CampusTravelBoard from "./CampusTravelBoard.jsx";
import BidFlowEntry from "./BidFlowEntry.jsx";
import FocusTimerCard from "./FocusTimerCard.jsx";
import "../styles/planner.css";

const MISSES_KEY = "pgp2.planner-misses";
const EFFORT_KEY = "pgp2.planner-effort";
const BUDGET_KEY = "pgp2.planner-daily-study-budget";
const TABS = [
  ["brief", "What's next", Sparkles],
  ["forecast", "Forecast", Target],
  ["workload", "Workload", CalendarClock],
  ["calendar", "Calendar", CalendarSync],
  ["changes", "Changes", BellRing],
  ["sync", "Sync", Cloud],
  ["insights", "Insights", BarChart3],
];

function loadObject(key) {
  try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch { return {}; }
}

function saveObject(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* local planning remains optional */ }
}

function loadBudget() {
  try {
    const value = Number(JSON.parse(localStorage.getItem(BUDGET_KEY)));
    return [60, 120, 180, 240].includes(value) ? value : 120;
  } catch { return 120; }
}

function hoursLabel(minutes) {
  const hours = Math.round(minutes / 60 * 10) / 10;
  return `${hours}h`;
}

function fmtDate(iso) {
  if (!iso) return "No date";
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}

function classTitle(item, legend) {
  return item?.name || legend[item?.code]?.name || item?.code || "Scheduled session";
}

function urgencyLabel(task) {
  if (task.urgency === "overdue") return `${Math.abs(task.days)}d overdue`;
  if (task.urgency === "today") return "Due today";
  if (task.urgency === "soon") return `Due in ${task.days}d`;
  return task.dueDate ? fmtDate(task.dueDate) : "No due date";
}

function Empty({ title, copy }) {
  return <div className="planner-empty"><CheckCircle2 size={22} /><strong>{title}</strong><span>{copy}</span></div>;
}

function Metric({ label, value, detail, tone = "neutral" }) {
  return <div className={`planner-metric tone-${tone}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function CapacityPanel({ week, budgetMinutes, setBudgetMinutes, onNavigate }) {
  const dailyCapacity = week.days.map((day) => Math.min(day.potentialMinutes, budgetMinutes));
  const capacity = dailyCapacity.reduce((sum, minutes) => sum + minutes, 0);
  const firstShortfall = week.days.find((_, index) =>
    week.days.slice(0, index + 1).reduce((sum, day) => sum + day.estimatedMinutes, 0) >
    dailyCapacity.slice(0, index + 1).reduce((sum, minutes) => sum + minutes, 0)
  );
  return (
    <section className="planner-card planner-capacity-card" aria-labelledby="planner-capacity-title">
      <div className="planner-card-head">
        <div><div className="planner-card-label">NEXT 7 DAYS</div><h2 id="planner-capacity-title">Work vs potential study time</h2></div>
        <button className="planner-text-btn" onClick={() => onNavigate("planner", "workload")}>Set task estimates</button>
      </div>
      <div className="planner-capacity-controls">
        <label>Daily study limit <select value={budgetMinutes} onChange={(event) => setBudgetMinutes(Number(event.target.value))}>
          <option value="60">1 hour</option><option value="120">2 hours</option><option value="180">3 hours</option><option value="240">4 hours</option>
        </select></label>
        <span>Timetable gaps of at least 1 hour, from 08:00AM to 10:00PM</span>
      </div>
      <div className="planner-capacity-summary">
        <div><strong>{hoursLabel(week.estimatedMinutes)}</strong><span>estimated work due</span></div>
        <div><strong>{hoursLabel(capacity)}</strong><span>potential study time</span></div>
        <div><strong>{week.dueCount}</strong><span>tasks due this week</span></div>
      </div>
      <div className="planner-capacity-track" aria-hidden="true"><span style={{ width: `${capacity ? Math.min(100, week.estimatedMinutes / capacity * 100) : 0}%` }} /></div>
      <p className={`planner-capacity-note${firstShortfall ? " is-short" : ""}`}>
        {week.unestimatedCount ? `${week.unestimatedCount} due task${week.unestimatedCount === 1 ? " needs" : "s need"} an effort estimate. ` : ""}
        {firstShortfall ? `Estimated work may exceed this study limit by ${fmtDate(firstShortfall.date)}.` : "Timetable gaps are possible study time; personal commitments are not included."}
      </p>
    </section>
  );
}

function BriefTab({ brief, legend, week, budgetMinutes, setBudgetMinutes, onNavigate, onOpenChange, onOpenAssignment, placementDeadlines = [], biddingMilestones = [], onOpenBidFlow }) {
  const next = brief.nextClass;
  return (
    <div className="planner-grid planner-grid-brief">
      <CapacityPanel week={week} budgetMinutes={budgetMinutes} setBudgetMinutes={setBudgetMinutes} onNavigate={onNavigate} />
      <section className="planner-card planner-next-card">
        <div className="planner-card-label">NEXT UP</div>
        {next ? (
          <>
            <h2>{classTitle(next, legend)}</h2>
            <p>{fmtTime12(next.start)}–{fmtTime12(next.end)}{next.room ? ` · ${next.room}` : ""}</p>
            <div className="planner-card-actions">
              <button onClick={() => onNavigate("today")}>Open today <ArrowRight size={14} /></button>
              <span>{brief.classesLeft} class{brief.classesLeft === 1 ? "" : "es"} left today</span>
            </div>
          </>
        ) : <Empty title="No more classes today" copy={`${brief.tomorrowCount} class${brief.tomorrowCount === 1 ? "" : "es"} scheduled tomorrow.`} />}
      </section>

      <section className="planner-card">
        <div className="planner-card-head"><div><div className="planner-card-label">DEADLINES</div><h2>Needs attention</h2></div><button className="planner-text-btn" onClick={() => onNavigate("assignments")}>All tasks</button></div>
        {brief.tasks.length ? <div className="planner-list">{brief.tasks.map((task) => (
          <button key={`${task.code}-${task.id || task.title}`} className="planner-list-row" onClick={() => onOpenAssignment ? onOpenAssignment(task.code, task) : onNavigate("assignments")}>
            <span className={`planner-row-dot is-${task.urgency}`} />
            <span><strong>{task.title || "Untitled assignment"}</strong><small>{task.code} · {urgencyLabel(task)}</small></span>
            <ChevronRight size={15} />
          </button>
        ))}</div> : <Empty title="No urgent deadlines" copy="Nothing due in the next three days." />}
      </section>

      {(placementDeadlines.length > 0 || biddingMilestones.length > 0) && <section className="planner-card">
        <div className="planner-card-head"><h2>Placement and bidding deadlines</h2></div>
        <div className="planner-list">
          {placementDeadlines.map(({ app, days }) => <button type="button" className="planner-list-row" key={app.id} onClick={() => onNavigate("placements")}>
            <span className={`planner-row-dot is-${days < 0 ? "overdue" : days === 0 ? "today" : "soon"}`} />
            <span><strong>{app.company}{app.role ? ` · ${app.role}` : ""}</strong><small>{days < 0 ? "Overdue · " : ""}{fmtDate(app.deadline)} · {app.deadlineNote || app.stage}</small></span><ChevronRight size={15} />
          </button>)}
          {biddingMilestones.map(milestone => <button type="button" className="planner-list-row" key={milestone.id} onClick={onOpenBidFlow}>
            <span className="planner-row-dot is-soon" /><span><strong>{milestone.label}</strong><small>{fmtDate(milestone.date)} · BidFlow</small></span><ChevronRight size={15} />
          </button>)}
        </div>
      </section>}

      <section className="planner-card">
        <div className="planner-card-head"><div><div className="planner-card-label">ATTENDANCE</div><h2>Risk watch</h2></div><button className="planner-text-btn" onClick={() => onNavigate("attendance")}>Attendance</button></div>
        {brief.risks.length ? <div className="planner-list">{brief.risks.map((course) => (
          <button key={course.code} className="planner-list-row" onClick={() => onNavigate("planner", "forecast")}>
            <span className={`planner-score is-${course.risk}`}>{course.projectedPct ?? "—"}%</span>
            <span><strong>{course.code}</strong><small>{course.overLimit ? "Skip limit exceeded" : course.recoveryNeeded ? `${course.recoveryNeeded} to reach ${course.requiredPct}%` : "No additional safe misses"}</small></span>
            <ChevronRight size={15} />
          </button>
        ))}</div> : <Empty title="No attendance warnings" copy="Check Forecast for coverage and upcoming sessions." />}
      </section>

      <section className="planner-card">
        <div className="planner-card-head"><div><div className="planner-card-label">SCHEDULE</div><h2>Recent changes</h2></div><button className="planner-text-btn" onClick={() => onNavigate("notifications")}>All updates</button></div>
        {brief.changes.length ? <div className="planner-list">{brief.changes.map((change, index) => (
          <button key={change.id || `${change.ts}-${index}`} className="planner-list-row" onClick={() => onOpenChange(change)}>
            <span className={`planner-change-kind is-${change.kind || "update"}`}>{change.kind || "update"}</span>
            <span><strong>{change.code || fmtDate(change.date)}</strong><small>{change.text || "Schedule updated"}</small></span>
            <ChevronRight size={15} />
          </button>
        ))}</div> : <Empty title="No upcoming changes" copy="Your current schedule has no flagged updates." />}
      </section>
    </div>
  );
}

function ForecastTab({ forecast, setMisses }) {
  if (!forecast.length) return <Empty title="No attendance data" copy="Complete course setup to use forecasting." />;
  return (
    <div className="planner-stack">
      <div className="planner-callout"><CircleGauge size={20} /><div><strong>What-if simulator</strong><span>Adjust future misses below. This preview never changes your real attendance.</span></div></div>
      {forecast.map((course) => (
        <section className={`planner-card planner-forecast-row is-${course.risk}`} key={course.code}>
          <div className="planner-course-copy">
            <span className="planner-code">{course.code}</span>
            <div><h2>{course.name}</h2><p>{course.present}/{course.marked} marked present · {course.unmarked} unmarked · {course.upcoming} upcoming</p></div>
          </div>
          <div className="planner-forecast-values">
            <div><span>Now</span><strong>{course.currentPct == null ? "—" : `${course.currentPct}%`}</strong></div>
            <ArrowRight size={16} />
            <div><span>After planned misses</span><strong className="tf-motion-value" key={`${course.code}-${course.projectedPct}`}>{course.projectedPct == null ? "—" : `${course.projectedPct}%`}</strong></div>
          </div>
          <div className="planner-stepper" aria-label={`Planned future misses for ${course.code}`}>
            <button aria-label={`Decrease planned misses for ${course.code}`} disabled={!course.plannedMisses} onClick={() => setMisses(course.code, Math.max(0, course.plannedMisses - 1))}>−</button>
            <span><strong>{course.plannedMisses}</strong><small>planned misses</small></span>
            <button aria-label={`Increase planned misses for ${course.code}`} disabled={course.plannedMisses >= course.upcoming} onClick={() => setMisses(course.code, course.plannedMisses + 1)}>+</button>
          </div>
          <AttendanceScenarioChart course={course} />
          <div className="planner-forecast-note">
            {course.overLimit > 0 ? `${course.overLimit} over the skip limit.` : `${course.skipsRemaining} of ${course.totalAllowedSkips} skips left after planned misses.`}
            {course.projectedPct == null ? " Mark a completed class to calculate a percentage."
              : course.recoveryNeeded > 0 ? course.recoveryPossible ? ` Attend ${course.recoveryNeeded} remaining ${course.recoveryNeeded === 1 ? "class" : "classes"} to reach ${course.requiredPct}%.` : ` Reaching ${course.requiredPct}% would take ${course.recoveryNeeded} classes. Only ${course.remaining} are available after your planned misses.`
                : ` ${course.safeMisses} additional ${course.safeMisses === 1 ? "miss fits" : "misses fit"} at the ${course.requiredPct}% threshold.`}
          </div>
        </section>
      ))}
    </div>
  );
}

function AttendanceScenarioChart({ course }) {
  const scenario = buildAttendanceScenario(course);
  if (course.currentPct == null) return null;
  const rows = [
    ["Current", course.currentPct, "current"],
    [`Attend next ${scenario.count}`, scenario.count ? scenario.attendPct : null, "attend"],
    [`Miss next ${scenario.count}`, scenario.count ? scenario.missPct : null, "miss"],
  ];
  return (
    <div className="planner-scenario" aria-label={`${course.code} attendance scenarios, target ${course.requiredPct}%`}>
      <div className="planner-scenario-head"><strong>Next sessions at a glance</strong><span>{scenario.count ? `Comparing the next ${scenario.count} session${scenario.count === 1 ? "" : "s"}` : "Use + to compare outcomes"}</span></div>
      {rows.map(([label, value, tone]) => (
        <div className={`planner-scenario-row is-${tone}`} key={tone}>
          <span>{label}</span>
          <div className="planner-scenario-track" aria-hidden="true"><i style={{ width: `${value ?? 0}%` }} /><b style={{ left: `${course.requiredPct}%` }} /></div>
          <strong>{value == null ? "—" : `${value}%`}</strong>
        </div>
      ))}
      <small>The line marks the {course.requiredPct}% target. The forecast uses completed classes with marks.</small>
    </div>
  );
}

function WorkloadTab({ tasks, freeWindows, effort, setEffort, onNavigate }) {
  const open = tasks.filter((task) => !task.completed).sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));
  const available = [...freeWindows];
  const suggestions = open.flatMap((task) => {
    const minutes = Number(effort[task.id]);
    if (!minutes) return [];
    const index = available.findIndex((slot) => slot.minutes >= minutes);
    if (index < 0) return [];
    const [slot] = available.splice(index, 1);
    return [{ task, slot, minutes }];
  }).slice(0, 5);
  return (
    <div className="planner-grid planner-grid-workload">
      <section className="planner-card">
        <div className="planner-card-head"><div><div className="planner-card-label">OPEN WORK</div><h2>Estimate your effort</h2></div><button className="planner-text-btn" onClick={() => onNavigate("assignments")}>Edit tasks</button></div>
        {open.length ? <div className="planner-list">{open.map((task) => (
          <div className="planner-task-estimate" key={`${task.code}-${task.id || task.title}`}>
            <div><strong>{task.title || "Untitled assignment"}</strong><small>{task.code} · {urgencyLabel(task)}</small></div>
            <label><span className="sr-only">Estimated effort for {task.title}</span><select value={effort[task.id] || ""} onChange={(event) => setEffort(task.id, event.target.value)}>
              <option value="">Set estimate</option><option value="30">30 min</option><option value="60">1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option><option value="180">3 hours</option>
            </select></label>
          </div>
        ))}</div> : <Empty title="Workload clear" copy="There are no open assignments." />}
      </section>
      <section className="planner-card">
        <div className="planner-card-label">SUGGESTED STUDY WINDOWS</div><h2>Your week, fitted around class</h2>
        {suggestions.length ? <div className="planner-list">{suggestions.map(({ task, slot, minutes }) => (
          <div className="planner-study-slot" key={`${task.code}-${task.id}-${slot.date}`}>
            <span><CalendarDays size={16} /></span><div><strong>{task.title}</strong><small>{fmtDate(slot.date)} · {minutesLabel(slot.start)}–{minutesLabel(slot.start + minutes)} · {minutes} min</small></div>
          </div>
        ))}</div> : <Empty title="Add effort estimates" copy="TermFlow will place estimated work into free timetable windows. Suggestions stay local to this device." />}
      </section>
    </div>
  );
}

function ChangesTab({ changes, readKeys, keyOf, onOpenChange, onOpenAll }) {
  return (
    <section className="planner-card planner-changes-card">
      <div className="planner-card-head"><div><div className="planner-card-label">SCHEDULE CHANGE CENTRE</div><h2>What changed</h2></div><button className="planner-text-btn" onClick={onOpenAll}>Notification controls</button></div>
      {changes.length ? <div className="planner-change-list">{changes.map((change, index) => {
        const unread = !readKeys?.has(keyOf(change));
        return <button key={change.id || `${change.ts}-${index}`} className={`planner-change-row${unread ? " is-unread" : ""}`} onClick={() => onOpenChange(change)}>
          <span className={`planner-change-icon is-${change.kind || "update"}`}><Workflow size={16} /></span>
          <span className="planner-change-copy"><span><strong>{change.code || "Schedule"}</strong>{unread && <i>New</i>}</span><small>{change.text || "Schedule information updated"}</small><em>{fmtDate(change.date)}{change.start ? ` · ${fmtTime12(change.start)}` : ""}</em></span>
          <ChevronRight size={16} />
        </button>;
      })}</div> : <Empty title="No schedule changes" copy="Updates that affect your enrolled courses will appear here." />}
    </section>
  );
}

function WeeklyLoadChart({ week }) {
  const maxMinutes = Math.max(60, ...week.days.map((day) => day.classMinutes));
  return (
    <section className="planner-card planner-week-card" aria-labelledby="planner-week-title">
      <div className="planner-card-label">COMING WEEK</div><h2 id="planner-week-title">Weekly load</h2>
      <p>Scheduled class and exam hours, with assignment deadlines on each day.</p>
      <div className="planner-week-chart">
        {week.days.map((day) => (
          <div className="planner-week-day" key={day.date}>
            <strong>{fmtDate(day.date).split(",")[0]}</strong>
            <div className="planner-week-track" aria-label={`${hoursLabel(day.classMinutes)} scheduled, ${day.dueCount} tasks due`}><span style={{ height: `${day.classMinutes ? Math.max(5, day.classMinutes / maxMinutes * 100) : 0}%` }} /></div>
            <span>{hoursLabel(day.classMinutes)}</span>
            <small>{day.dueCount ? `${day.dueCount} due` : "—"}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function InsightsTab({ insights, week }) {
  const busiest = week.days.reduce((max, day) => day.classMinutes > max.classMinutes ? day : max, week.days[0]);
  return (
    <div className="planner-stack">
      <div className="planner-metrics-grid">
        <Metric label="Average attendance" value={insights.averageAttendance == null ? "—" : `${insights.averageAttendance}%`} detail="Across marked courses" tone={insights.averageAttendance != null && insights.averageAttendance < ATTENDANCE_TARGET ? "risk" : "good"} />
        <Metric label="Assignment completion" value={insights.completionRate == null ? "—" : `${insights.completionRate}%`} detail={`${insights.completed} completed · ${insights.open} open`} tone="violet" />
        <Metric label="Due this week" value={insights.dueThisWeek} detail={`${insights.overdue} currently overdue`} tone={insights.overdue ? "risk" : "neutral"} />
        <Metric label="Busiest next 7 days" value={busiest.classMinutes ? fmtDate(busiest.date).split(",")[0] : "—"} detail={`${hoursLabel(busiest.classMinutes)} scheduled`} tone="blue" />
      </div>
      <WeeklyLoadChart week={week} />
      <div className="planner-callout"><Activity size={20} /><div><strong>Private by design</strong><span>These insights are calculated in your browser from your own timetable, assignments and attendance. They are not a leaderboard.</span></div></div>
    </div>
  );
}

export default function StudentPlanner({
  visible = [], today = [], tomorrow = [], now, attendance, enrolled, sessionMoves, legend,
  changes = [], readChangeKeys, changeKeyOf, isOffline, syncing, scheduleStatus, writeSync,
  onSync, onNavigate, onOpenChange, onOpenAssignment,
  section = "schedule", onSectionChange, leavePlanner,
  userId, userName, onOpenBidFlow, onSplitDraft, placementsEnabled = true,
  onFocusComplete, focusXp = 0,
  exploration = false,
}) {
  const [tab, setTab] = useState("brief");
  const [assignments, setAssignments] = useState(() => exploration ? {} : loadAssignments());
  const [placements, setPlacements] = useState(() => exploration ? [] : loadPlacements());
  const { payload } = useAppControls();
  const [misses, setMissesState] = useState(() => exploration ? {} : loadObject(MISSES_KEY));
  const [effort, setEffortState] = useState(() => exploration ? {} : loadObject(EFFORT_KEY));
  const [budgetMinutes, setBudgetState] = useState(() => exploration ? 120 : loadBudget());

  useEffect(() => {
    if (exploration) return;
    const refresh = () => { setAssignments(loadAssignments()); setPlacements(loadPlacements()); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [exploration]);

  const todayISO = ymd(now);
  const placementDeadlines = placementsEnabled && !exploration ? upcomingDeadlines(placements, todayISO, 7).slice(0, 4) : [];
  const biddingMilestones = onOpenBidFlow ? bidflowMilestones(payload.bidflow).filter(item => item.date >= todayISO) : [];

  const forecast = useMemo(() => buildAttendanceForecast({ allClasses: visible, enrolled, attendance, legend, now, plannedMisses: misses }), [visible, enrolled, attendance, legend, now, misses]);
  const brief = useMemo(() => buildDailyBrief({ today, tomorrow, assignments, changes, attendanceForecast: forecast, legend, now }), [today, tomorrow, assignments, changes, forecast, legend, now]);
  const tasks = useMemo(() => flattenAssignments(assignments, legend, now), [assignments, legend, now]);
  const freeWindows = useMemo(() => findFreeWindows(visible, now), [visible, now]);
  const insights = useMemo(() => buildPlannerInsights({ visible, assignments, attendanceForecast: forecast, now }), [visible, assignments, forecast, now]);
  const week = useMemo(() => buildWeeklyPlanner({ visible, assignments, effort, now }), [visible, assignments, effort, now]);

  const setMisses = (code, value) => setMissesState((current) => { const next = { ...current, [code]: value }; if (!exploration) saveObject(MISSES_KEY, next); return next; });
  const setEffort = (id, value) => setEffortState((current) => { const next = { ...current, [id]: value }; if (!exploration) saveObject(EFFORT_KEY, next); return next; });
  const setBudgetMinutes = (value) => { setBudgetState(value); if (!exploration) saveObject(BUDGET_KEY, value); };
  const navigate = (view, plannerTab) => { if (plannerTab) setTab(plannerTab); else onNavigate(view); };
  const openChange = (change) => change?.date ? onOpenChange(change) : onNavigate("notifications");
  const handleSectionKey = (event) => {
    if (exploration) return;
    const keys = ["schedule", "leave", "travel"];
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const currIdx = keys.indexOf(section);
    let nextIdx = currIdx;
    if (event.key === "Home") nextIdx = 0;
    else if (event.key === "End") nextIdx = keys.length - 1;
    else if (event.key === "ArrowRight") nextIdx = (currIdx + 1) % keys.length;
    else if (event.key === "ArrowLeft") nextIdx = (currIdx - 1 + keys.length) % keys.length;
    const next = keys[nextIdx];
    onSectionChange(next);
    document.getElementById(`planner-tab-${next}`)?.focus();
  };

  return (
    <div className="planner-page">
      <header className="planner-head">
        <div><span className="planner-kicker"><Sparkles size={14} /> PERSONAL PLANNER</span><h1>Your academic command centre</h1><p>{exploration ? "Today’s priorities, attendance scenarios and workload—built from your TermFlow data." : "Today’s priorities, attendance scenarios, workload, leave plans and campus cab pooling—built from your existing TermFlow data."}</p></div>
        <div className={`planner-live-pill${isOffline ? " is-offline" : ""}`} title={scheduleStatus?.detail}>{isOffline ? <CloudOff size={14} /> : <Cloud size={14} />}{scheduleStatus?.label || "Saved timetable"}</div>
      </header>
      {(!exploration || onOpenBidFlow) && <BidFlowEntry showBeforePublish onOpen={onOpenBidFlow} />}
      {!exploration && <nav className="planner-tabs planner-primary-tabs" aria-label="Planner" role="tablist">
        {[["schedule", "Schedule", CalendarDays], ["leave", "Leave Planner", CalendarOff], ["travel", "Travel & Pool", Bus]].map(([id, label, Icon]) => (
          <button key={id} id={`planner-tab-${id}`} type="button" role="tab" tabIndex={section === id ? 0 : -1} aria-selected={section === id} aria-controls={`planner-panel-${id}`} className={section === id ? "is-active" : ""} onClick={() => onSectionChange(id)} onKeyDown={handleSectionKey}><Icon size={16} />{label}</button>
        ))}
      </nav>}
      <PlannerActivity mode={section === "schedule" ? "visible" : "hidden"}>
      <div id="planner-panel-schedule" role={exploration ? undefined : "tabpanel"} aria-labelledby={exploration ? undefined : "planner-tab-schedule"}>
      <nav className="planner-tabs" aria-label="Schedule planning sections">{TABS.filter(([id]) => !exploration || id !== 'sync').map(([id, label, Icon]) => (
        <button key={id} className={tab === id ? "is-active" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}><Icon size={16} />{label}</button>
      ))}</nav>
      <div className="planner-content">
        {tab === "brief" && !exploration && <FocusTimerCard onComplete={onFocusComplete} xpPerSession={focusXp} />}
        {tab === "brief" && <BriefTab brief={brief} legend={legend} week={week} budgetMinutes={budgetMinutes} setBudgetMinutes={setBudgetMinutes} onNavigate={navigate} onOpenChange={openChange} onOpenAssignment={onOpenAssignment} placementDeadlines={placementDeadlines} biddingMilestones={biddingMilestones} onOpenBidFlow={onOpenBidFlow} />}
        {tab === "forecast" && <ForecastTab forecast={forecast} setMisses={setMisses} />}
        {tab === "workload" && <WorkloadTab tasks={tasks} freeWindows={freeWindows} effort={effort} setEffort={setEffort} onNavigate={navigate} />}
        {tab === "calendar" && <SmartCalendar enrolled={enrolled} moves={sessionMoves} />}
        {tab === "changes" && <ChangesTab changes={changes} readKeys={readChangeKeys} keyOf={changeKeyOf} onOpenChange={openChange} onOpenAll={() => onNavigate("notifications")} />}
        {tab === "sync" && <OfflineSyncCenter isOffline={isOffline} syncing={syncing} scheduleStatus={scheduleStatus} writeSync={writeSync} onSync={onSync} />}
        {tab === "insights" && <InsightsTab insights={insights} week={week} />}
      </div>
      </div>
      </PlannerActivity>
      <PlannerActivity mode={section === "leave" ? "visible" : "hidden"}>
      <div id="planner-panel-leave" role="tabpanel" aria-labelledby="planner-tab-leave">
        <Suspense fallback={<div className="planner-empty" role="status">Loading Leave Planner…</div>}>{leavePlanner}</Suspense>
      </div>
      </PlannerActivity>
      {!exploration && <PlannerActivity mode={section === "travel" ? "visible" : "hidden"}>
      <div id="planner-panel-travel" role="tabpanel" aria-labelledby="planner-tab-travel">
        <CampusTravelBoard userId={userId} userName={userName} onSplitDraft={onSplitDraft} />
      </div>
      </PlannerActivity>}
    </div>
  );
}
