import { useEffect, useEffectEvent, useState } from "react";
import { Timer, Play, Square, PawPrint } from "lucide-react";
import {
  FOCUS_DAILY_CAP, FOCUS_MINUTES, cancelFocus, completeFocus, fmtRemaining,
  focusStatus, loadFocus, saveFocus, startFocus,
} from "../lib/focusTimer.js";

/**
 * 25-minute focus session. Finishing one calls onComplete({ day, session })
 * (session = 1..FOCUS_DAILY_CAP when it pays XP, else null). Leaving the page
 * or closing the app doesn't stop the clock: the end time is persisted.
 */
export default function FocusTimerCard({ onComplete, xpPerSession = 0 }) {
  const [state, setState] = useState(() => loadFocus());
  const [now, setNow] = useState(() => Date.now());
  const status = focusStatus(state, new Date(now));
  const reportComplete = useEffectEvent((result) => onComplete?.(result));

  // Tick once a second while a session is running (or already finished, so the
  // completion below fires on the next tick, e.g. after the app reopens).
  useEffect(() => {
    if (!state.endAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    const first = setTimeout(() => setNow(Date.now()), 0);
    return () => { clearInterval(id); clearTimeout(first); };
  }, [state.endAt]);

  useEffect(() => {
    if (!status.done) return;
    const t = setTimeout(() => {
      const { state: next, day, session } = completeFocus(state, new Date());
      saveFocus(next);
      setState(next);
      reportComplete({ day, session });
    }, 0);
    return () => clearTimeout(t);
  }, [status.done, state]);

  const start = () => { const next = startFocus(loadFocus()); saveFocus(next); setState(next); setNow(Date.now()); };
  const stop = () => { const next = cancelFocus(state); saveFocus(next); setState(next); };

  const paidLeft = Math.max(0, FOCUS_DAILY_CAP - state.completed);
  const pct = status.running ? 100 - (status.remainingMs / (FOCUS_MINUTES * 60_000)) * 100 : 0;

  return (
    <section className="planner-card planner-focus-card" aria-labelledby="planner-focus-title">
      <div className="planner-card-head">
        <div>
          <div className="planner-card-label">FOCUS</div>
          <h2 id="planner-focus-title">{status.running ? "Focus session in progress" : `${FOCUS_MINUTES}-minute focus session`}</h2>
        </div>
        <div className="planner-focus-clock" role="timer" aria-live="off" aria-label={status.running ? `${fmtRemaining(status.remainingMs)} left` : undefined}>
          <Timer size={16} aria-hidden="true" />
          {status.running ? fmtRemaining(status.remainingMs) : `${FOCUS_MINUTES}:00`}
        </div>
      </div>
      <div className="planner-focus-track" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      <div className="planner-focus-foot">
        <p>
          {state.completed > 0 ? `${state.completed} session${state.completed === 1 ? "" : "s"} today. ` : ""}
          {xpPerSession > 0 && (paidLeft > 0
            ? <span className="planner-focus-xp"><PawPrint size={12} aria-hidden="true" /> +{xpPerSession} XP each, {paidLeft} more today</span>
            : "Daily companion XP reached. Sessions still count.")}
          {xpPerSession === 0 && !state.completed && "Keeps running if you leave this page."}
        </p>
        {status.running
          ? <button type="button" className="planner-focus-btn is-stop" onClick={stop}><Square size={14} /> Stop</button>
          : <button type="button" className="planner-focus-btn" onClick={start}><Play size={14} /> Start focus</button>}
      </div>
    </section>
  );
}
