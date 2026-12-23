import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Pause, Play, RotateCcw, Share2, X } from "lucide-react";
import { useBackClose } from "../../lib/backClose.js";
import { WeeklyRhythmHeatmap } from "./WrappedCharts.jsx";
import { WrappedArt, CountUp } from "./WrappedArt.jsx";

export default function WrappedStory({ stats, name, label, companion, cameo, comparison, onClose, onShare, onDetail, suspended }) {
  useBackClose(onClose);
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const stage = useRef(null);
  const touch = useRef(null);
  const playback = useRef({ index: 0, remaining: 8000 });
  const peak = stats.busiestWeek;
  const day = stats.busiestDay;
  const windowPeak = stats.rhythm.busiest;
  const top = stats.courses[0];
  const hours = comparison?.metrics?.find(metric => metric.id === "hours");
  const chapters = [
    { title: label, headline: name ? `Hey, ${name}.` : "Your term, replayed.",
      visual: <WrappedArt />, note: "Let’s look back at the classes, days and weeks that shaped your term." },
    { title: "In numbers", headline: <><CountUp value={stats.totalHours} /> hours</>,
      note: "of classroom time", visual: <div className="wrap-numbers">
        <b><CountUp value={stats.heldSessions} /> classes</b><b><CountUp value={stats.courseCount} /> courses</b>
      </div> },
    { title: "Where your time went", headline: top.name, note: `${top.hours} hours across ${top.held} classes`,
      visual: <div className="wrap-ranks">{stats.courses.slice(0, 3).map(course =>
        <button key={course.code} onClick={() => onDetail({ type: "course", data: course })}>
          {course.code} · {course.hours}h<i style={{ width: 100 * course.hours / Math.max(1, top.hours) + "%" }} />
        </button>)}</div> },
    { title: "Your busiest week", headline: `${peak.hours} hours`, note: `${peak.rangeLabel} · ${peak.sessions} classes · ${peak.exams.length} exams`,
      visual: <button className="wrap-peaks" aria-label="Explore this week" onClick={() => onDetail({ type: "week", data: peak })}>
        {stats.weeklyLoad.map(week => <i key={week.startISO} data-peak={week.startISO === peak.startISO}
          style={{ height: Math.max(2, 100 * week.hours / Math.max(1, peak.hours)) + "%" }} />)}
        <span>Explore this week ↗</span>
      </button> },
    { title: "A day to remember", headline: day.label, note: `${day.count} classes · ${day.hours} hours`,
      visual: <div className="wrap-day">{day.classes.map((row, i) => <div key={i}>{row.start} · {row.name}</div>)}</div> },
    windowPeak && { title: "Your weekly rhythm", headline: `${windowPeak.day} ${windowPeak.bandLabel.toLowerCase()}`,
      note: `${windowPeak.sessions} classes in your busiest recurring window`, visual: <WeeklyRhythmHeatmap rhythm={stats.rhythm} compact /> },
    stats.marked > 0 && { title: "Attendance", headline: "Showing up", note: `${stats.present} present · ${stats.absent} skipped · ${stats.unmarked} unmarked`,
      visual: <div className="wrap-ring" style={{ "--rate": stats.attendancePct + "%" }}>{stats.attendancePct}%<small>of marked classes</small></div> },
    { title: "Your academic personality", headline: stats.archetype.title, note: stats.archetype.description,
      visual: <WrappedArt identity={stats.archetype.id} /> },
    hours && { title: "How your term changed", headline: `${hours.delta > 0 ? "+" : ""}${hours.delta} classroom hours`,
      visual: <div className="wrap-numbers"><b>{hours.previous}h · {comparison.previousLabel}</b><b>{hours.current}h · {comparison.currentLabel}</b></div>,
      note: `${comparison.previousLabel} through ${comparison.previousThrough} vs ${comparison.currentLabel} through ${comparison.currentThrough}` },
    companion && { title: "Your companion", headline: companion.name, visual: <WrappedArt>{cameo}</WrappedArt>,
      note: `${companion.days} day${companion.days === 1 ? "" : "s"} together this term` },
    { title: label, headline: "That’s a wrap.", note: stats.archetype.title, visual: <div className="wrap-finale">
      <WrappedArt identity={stats.archetype.id} /><b>{stats.totalHours}h · {stats.heldSessions} classes · {stats.courseCount} courses</b>
      <button onClick={() => onShare("summary")}><Share2 size={16} /> Share recap</button></div> },
  ].filter(Boolean);
  const last = chapters.length - 1;
  const current = Math.min(index, last);
  const chapter = chapters[current];
  const finish = current === last;

  useEffect(() => {
    const origin = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const visibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", visibility);

    return () => {
      document.removeEventListener("visibilitychange", visibility);
      document.body.style.overflow = overflow;
      origin?.focus();
    };
  }, []);
  useEffect(() => {
    if (!suspended && !stage.current.contains(document.activeElement)) stage.current.focus();
    if (playback.current.index !== current) {
      playback.current = { index: current, remaining: 8000 };
      stage.current.querySelector(".wrap-frame").scrollTop = 0;
    }
    if (!auto || suspended || hidden || finish) return;
    const started = performance.now();
    const timer = setTimeout(() => setIndex(current + 1), playback.current.remaining);
    return () => {
      clearTimeout(timer);
      playback.current.remaining = Math.max(0, playback.current.remaining - (performance.now() - started));
    };
  }, [current, auto, suspended, hidden, finish]);

  function step(offset) {
    stage.current.focus();
    setIndex(Math.max(0, Math.min(last, current + offset)));
  }
  function keys(event) {
    if (suspended) return;
    if (event.key === "Escape") onClose();
    if (event.key === "ArrowRight") step(1);
    if (event.key === "ArrowLeft") step(-1);
    if (event.key === "Tab") {
      const controls = stage.current.querySelectorAll("button:enabled");
      const first = controls[0];
      const end = controls[controls.length - 1];
      if (event.shiftKey && [first, stage.current].includes(event.target)) {
        event.preventDefault();
        end.focus();
      } else if (!event.shiftKey && event.target === end) {
        event.preventDefault();
        first.focus();
      }
    }
  }
  return createPortal(
    <div className="wrap-theatre" inert={suspended} data-paused={hidden || suspended}>
      <section className="wrap-stage" role="dialog" aria-modal="true" aria-label="Term Wrapped story" tabIndex={-1}
        ref={stage} onKeyDown={keys} data-palette={current % 4}
        onTouchStart={event => { touch.current = event.touches[0]; }}
        onTouchEnd={event => {
          const end = event.changedTouches[0];
          const start = touch.current;
          if (!start) return;
          const dx = end.clientX - start.clientX;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(end.clientY - start.clientY)) step(dx < 0 ? 1 : -1);
        }}>
        <div className="wrap-progress">{chapters.map((item, i) => <i key={i} data-filled={i <= current} />)}</div>
        <header>
          <span>{current + 1} / {chapters.length}</span>
          {!finish && <button onClick={() => setAuto(!auto)}>{auto ? <Pause size={15} /> : <Play size={15} />}{auto ? "Pause" : "Auto-play"}</button>}
          <button aria-label="Exit recap" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="wrap-frame" aria-live="polite" onClick={event => {
          if (event.target.closest("button")) return;
          const rect = event.currentTarget.getBoundingClientRect();
          step(event.clientX < rect.left + rect.width / 2 ? -1 : 1);
        }}>
          <article key={current}>
            <small>{chapter.title}</small>
            <h2>{chapter.headline}</h2>
            <p>{chapter.note}</p>
            {chapter.visual}
          </article>
        </div>
        <footer>
          <button disabled={!current} onClick={() => step(-1)}><ArrowLeft size={16} /> Previous</button>
          {finish && <button onClick={() => { setIndex(0); setAuto(false); }}><RotateCcw size={16} /> Replay</button>}
          <button onClick={() => finish ? onClose() : step(1)}>{finish ? "Done" : "Next"} <ArrowRight size={16} /></button>
        </footer>
      </section>
    </div>, document.body);
}
