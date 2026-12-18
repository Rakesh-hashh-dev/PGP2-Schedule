import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, History, Image, Play, Share2, Sparkles } from "lucide-react";
import { buildWrapped, buildWrappedComparison, wrappedClassCount, wrappedComparisonWindow, WRAPPED_MIN_CLASSES } from "../lib/wrapped.js";
import PetCameo from "./PetCameo.jsx";
import { getPetByKey } from "./greetingPets.jsx";
import { isAdopted } from "../lib/pet.js";
import {
  AttendanceDonut,
  BeyondClassroom,
  CourseLoadBars,
  MomentsTimeline,
  WeeklyLoadChart,
  WeeklyRhythmHeatmap,
} from "./wrapped/WrappedCharts.jsx";
import WrappedShareSheet from "./wrapped/WrappedShareSheet.jsx";
import WrappedDetailModal from "./wrapped/WrappedDetailModal.jsx";
import { WrappedComparison, WrappedIdentity } from "./wrapped/WrappedInsights.jsx";
import "../styles/wrapped.css";

export default function WrappedView({
  visible, legend, attendance, now, termLabel, termStart, termEnd, termNumber, termOptions = [], onSelectTerm,
  userName, isArchived = false, archiveLoading, archiveLoadFailed, onRetryArchive, previousTerm, previousTermNumber,
  onBack, pet, petSettings, petContext,
}) {
  const termEndTime = useMemo(() => termEnd ? new Date(`${termEnd}T23:59:00`) : null, [termEnd]);
  const recapNow = termEndTime && termEndTime < now ? termEndTime : now;
  const liveRecap = !isArchived && (!termEndTime || now <= termEndTime);
  const stats = useMemo(
    () => buildWrapped(visible, legend, attendance, recapNow, { includeLocalExtras: !isArchived }),
    [visible, legend, attendance, recapNow, isArchived],
  );
  const [comparisonMode, setComparisonMode] = useState("aligned");
  const comparison = useMemo(() => {
    if (!stats || !previousTerm) return null;
    const aligned = liveRecap && comparisonMode === "aligned" && termStart && previousTerm.start;
    const window = aligned ? wrappedComparisonWindow(termStart, previousTerm.start, recapNow, previousTerm.now) : null;
    const options = { includeLocalExtras: false, minimumClasses: 0 };
    const prior = buildWrapped(previousTerm.visible, previousTerm.legend, attendance, window?.previous ?? previousTerm.now, options);
    const current = window ? buildWrapped(visible, legend, attendance, window.current, options) : stats;
    const result = buildWrappedComparison(current, prior, termNumber ? `Term ${termNumber}` : "This term", previousTerm.termLabel);
    const format = (date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return {
      ...result,
      currentThrough: format(window?.current ?? recapNow),
      previousThrough: format(window?.previous ?? previousTerm.now),
    };
  }, [stats, previousTerm, liveRecap, termStart, comparisonMode, recapNow, visible, legend, attendance, termNumber]);
  const [shareOpen, setShareOpen] = useState(false);
  const closeShare = useCallback(() => setShareOpen(false), []);
  const [detail, setDetail] = useState(null);
  const [recap, setRecap] = useState(null);
  const chapter = recap?.chapter ?? null;
  const chapterHeading = useRef(null);
  const playButton = useRef(null);
  useEffect(() => {
    if (chapter !== null) chapterHeading.current?.focus();
  }, [chapter]);

  const termPicker = termOptions.length > 1 && (
    <label className="wrapped-term-picker">
      <span>Recap term</span>
      <select value={termNumber ?? ""} onChange={(event) => onSelectTerm(event.target.value)}>
        {termOptions.map(({ number }) => <option key={number} value={number}>Term {number}</option>)}
      </select>
    </label>
  );

  if (!stats) {
    const count = wrappedClassCount(visible, recapNow);
    return (
      <div className="wrapped wrapped-empty">
        <header className="wrapped-topbar">
          <button type="button" className="wrapped-back" onClick={onBack}><ArrowLeft size={15} /> Back</button>
          {termPicker}
        </header>
        <section className="wrapped-empty-card">
          <span className="wrapped-empty-icon"><Sparkles size={24} aria-hidden="true" /></span>
          <span className="wrapped-eyebrow">TermFlow Wrapped</span>
          <h1>{archiveLoadFailed ? "Couldn’t load your recap" : archiveLoading ? "Loading your recap" : isArchived ? "Recap unavailable" : "Your recap is taking shape"}</h1>
          {archiveLoadFailed && <button type="button" className="wrapped-prev-cta" onClick={onRetryArchive}>Try again</button>}
          {!archiveLoading && !archiveLoadFailed && <>
            <p>{isArchived ? "This archive needs ten completed classes from your saved courses to build a recap." : "Wrapped unlocks after ten regular classes finish."}</p>
            <label className="wrapped-unlock">
              <strong>{count} of {WRAPPED_MIN_CLASSES} classes complete</strong>
              <progress max={WRAPPED_MIN_CLASSES} value={count} />
            </label>
          </>}
          {previousTermNumber && onSelectTerm && (
            <button type="button" className="wrapped-prev-cta" onClick={() => onSelectTerm(previousTermNumber)}>
              <History size={15} aria-hidden="true" /> See your Term {previousTermNumber} Wrapped
            </button>
          )}
        </section>
      </div>
    );
  }

  const attendanceValue = stats.attendancePct === null ? "—" : `${stats.attendancePct}%`;
  const displayName = userName?.trim();
  const peak = stats.busiestWeek;
  const topCourse = stats.courses[0];
  const petArt = isAdopted(pet) && getPetByKey(pet.petKey);
  const petName = petArt && (pet.name || petArt.label);
  const petSince = termStart && pet?.adoptedAt && (pet.adoptedAt > termStart ? pet.adoptedAt : termStart);
  const [year, month, day] = [recapNow.getFullYear(), recapNow.getMonth() + 1, recapNow.getDate()];
  const petDays = petSince ? Math.floor((Date.UTC(year, month - 1, day) - Date.parse(petSince)) / 86400000) + 1 : 0;
  const chapters = [
    { title: "Your busiest week", value: `${peak.hours} classroom hours`,
      note: `${peak.rangeLabel} · ${peak.sessions} classes · ${peak.exams.length} exams`,
      action: () => setDetail({ type: "week", data: peak }), actionLabel: "Explore this week" },
    { title: "Where your time went", value: topCourse.name,
      note: `${topCourse.hours} classroom hours across ${topCourse.held} classes`,
      action: () => setDetail({ type: "course", data: topCourse }), actionLabel: "Explore this course" },
    { title: "A day to remember", value: `${stats.busiestDay.count} classes in one day`,
      note: `${stats.busiestDay.label} · ${stats.busiestDay.hours} classroom hours` },
    petName && petDays > 0 && { title: "Your Companion", value: petName,
      note: `${petDays} day${petDays === 1 ? "" : "s"} together during Term ${termNumber}`,
      art: <PetCameo pet={pet} now={now} petContext={petContext} petSettings={petSettings} size={72} greetOnMount /> },
  ].filter(Boolean);
  const currentChapter = chapters[chapter];
  function closeRecap() {
    setRecap(null);
    playButton.current?.focus();
  }

  return (
    <div className="wrapped">
      <header className="wrapped-topbar">
        <button type="button" className="wrapped-back" onClick={onBack}><ArrowLeft size={15} /> Back</button>
        <div className="wrapped-topbar-title">
          <strong>Term Wrapped</strong>
          <span>{isArchived ? <><History size={12} aria-hidden="true" /> Archived recap</> : liveRecap ? "Your recap so far" : "End-of-term recap"}</span>
        </div>
        <button type="button" className="wrapped-top-share" onClick={() => setShareOpen(true)}><Share2 size={15} /> Share recap</button>
        {termPicker}
      </header>

      <section className="wrapped-hero">
        <div className="wrapped-hero-glow" aria-hidden="true" />
        <span className="wrapped-eyebrow"><Sparkles size={13} aria-hidden="true" /> TermFlow Wrapped</span>
        <h1>Your busiest week packed {peak.hours} classroom hours into {peak.classDays} {peak.classDays === 1 ? "day" : "days"}.</h1>
        <p>{termLabel || "Your term"} · {peak.rangeLabel}</p>
        <div className="wrapped-hero-metrics">
          <div><strong>{stats.totalHrs}</strong><span>classroom hours</span></div>
          <div><strong>{attendanceValue}</strong><span>attendance · {stats.marked} of {stats.heldSessions} sessions marked</span></div>
          <div><strong>{stats.courseCount}</strong><span>courses</span></div>
        </div>
        <button ref={playButton} type="button" className="wrapped-play" onClick={() => setRecap({ chapter: 0, direction: "forward" })} aria-expanded={chapter !== null} aria-controls={chapter !== null ? "wrapped-chapters" : undefined}>
          <Play size={16} aria-hidden="true" /> Play my recap
        </button>
      </section>

      {currentChapter && (
        <section className="wrapped-panel wrapped-chapters" id="wrapped-chapters" aria-labelledby="wrapped-chapter-title">
          <div className="wrapped-chapter-progress" data-starting={chapter === 0 && recap.direction === "forward" || undefined} aria-hidden="true">
            {chapters.map(({ title }, index) => <span key={title} className={index <= chapter ? "is-filled" : undefined} />)}
          </div>
          <div className="wrapped-chapter-body" key={chapter} data-direction={recap.direction}>
            <p className="wrapped-chapter-step">{chapter + 1} of {chapters.length} · {currentChapter.title}</p>
            {currentChapter.art}
            <h2 ref={chapterHeading} tabIndex={-1} id="wrapped-chapter-title" aria-describedby="wrapped-chapter-note">{currentChapter.value}</h2>
            <p id="wrapped-chapter-note">{currentChapter.note}</p>
            {currentChapter.action && <button type="button" className="wrapped-back" onClick={currentChapter.action}>{currentChapter.actionLabel}</button>}
          </div>
          <div className="wrapped-chapter-actions">
            {chapter > 0 && <button type="button" className="wrapped-back" onClick={() => setRecap({ chapter: chapter - 1, direction: "backward" })}><ArrowLeft size={15} /> Previous</button>}
            <button type="button" className="wrapped-back" onClick={closeRecap}>{chapter === chapters.length - 1 ? "Done" : "Skip recap"}</button>
            {chapter < chapters.length - 1 && <button type="button" className="wrapped-back" onClick={() => setRecap({ chapter: chapter + 1, direction: "forward" })}>Next <ArrowRight size={15} /></button>}
          </div>
        </section>
      )}
      <WrappedIdentity archetype={stats.archetype} insights={stats.insights} />

      <WrappedComparison comparison={comparison} mode={comparisonMode} onModeChange={liveRecap && previousTerm?.start && termStart ? setComparisonMode : undefined} />

      <div className="wrapped-dashboard">
        <div className="wrapped-column wrapped-column-main">
          <section className="wrapped-panel">
            <div className="wrapped-panel-head">
              <div><h2>Your workload, week by week</h2><p>Completed classes and exams through {recapNow.toLocaleDateString(undefined, { month: "short", day: "numeric" })}.</p></div>
              <button type="button" className="wrapped-insight wrapped-peak-button" onClick={() => setDetail({ type: "week", data: peak })}>Peak · {peak.hours}h · {peak.exams.length} exams</button>
            </div>
            <WeeklyLoadChart weeks={stats.weeklyLoad} selectedWeek={detail?.type === "week" ? detail.data.startISO : null} onSelectWeek={(week) => setDetail({ type: "week", data: week })} />
          </section>

          <section className="wrapped-panel">
            <div className="wrapped-panel-head">
              <div><h2>Where your time went</h2><p>Top courses ranked by classroom hours.</p></div>
              {stats.topCourse && <span className="wrapped-insight">{stats.topCourse.code} led</span>}
            </div>
            <CourseLoadBars courses={stats.courses} mostSkipped={stats.mostSkipped} onSelectCourse={(course) => setDetail({ type: "course", data: course })} />
          </section>
        </div>

        <div className="wrapped-column wrapped-column-side">
          <section className="wrapped-panel">
            <div className="wrapped-panel-head">
              <div><h2>Attendance</h2><p>Attendance rate and marking coverage.</p></div>
            </div>
            <AttendanceDonut attendance={stats.attendance} confidence={stats.confidence} />
          </section>

          <section className="wrapped-panel">
            <div className="wrapped-panel-head">
              <div><h2>Your weekly rhythm</h2><p>Class density by weekday and time of day.</p></div>
            </div>
            <WeeklyRhythmHeatmap rhythm={stats.rhythm} />
          </section>

          <section className="wrapped-panel">
            <div className="wrapped-panel-head">
              <div><h2>Moments that defined it</h2></div>
            </div>
            <MomentsTimeline stats={stats} />
          </section>
        </div>
      </div>

      <BeyondClassroom stats={stats} />

      <section className="wrapped-story-cta">
        <span className="wrapped-story-icon"><Image size={20} aria-hidden="true" /></span>
        <div><h2>Turn this recap into a story</h2><p>Choose up to three slides, preview the topics, then share or download them.</p></div>
        <button type="button" onClick={() => setShareOpen(true)}>Create story</button>
      </section>

      <WrappedShareSheet
        open={shareOpen}
        onClose={closeShare}
        stats={stats}
        termLabel={termLabel}
        userName={displayName}
      />
      <WrappedDetailModal detail={detail} onClose={() => setDetail(null)} />
    </div>
  );
}
