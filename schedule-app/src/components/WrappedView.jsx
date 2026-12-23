import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowDown, History, Image, Play, Share2, Sparkles } from "lucide-react";
import { buildWrapped, buildWrappedComparison, wrappedClassCount, wrappedComparisonWindow, WRAPPED_MIN_CLASSES } from "../lib/wrapped.js";
import WrappedStory from "./wrapped/WrappedStory.jsx";
import { CountUp, WrappedArt } from "./wrapped/WrappedArt.jsx";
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
    if (!result) return null;
    const format = (date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return {
      ...result,
      currentThrough: format(window?.current ?? recapNow),
      previousThrough: format(window?.previous ?? previousTerm.now),
    };
  }, [stats, previousTerm, liveRecap, termStart, comparisonMode, recapNow, visible, legend, attendance, termNumber]);
  const [shareCard, setShareCard] = useState(null);
  const closeShare = useCallback(() => setShareCard(null), []);
  const [detail, setDetail] = useState(null);
  const [playing, setPlaying] = useState(false);
  const dashboard = useRef(null);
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
          <h1>{archiveLoadFailed ? "Couldn’t load your recap" : archiveLoading ? "Loading your recap" : isArchived ? "Recap unavailable" : termStart && now < new Date(termStart + "T00:00:00") ? "Your term starts soon" : "Your recap is taking shape"}</h1>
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

  const petArt = isAdopted(pet) && pet.companionEnabled !== false && petSettings?.enabled !== false && getPetByKey(pet.petKey);
  const petName = petArt && (pet.name || petArt.label);
  const petSince = termStart && pet?.adoptedAt && (pet.adoptedAt > termStart ? pet.adoptedAt : termStart);
  const [year, month, day] = [recapNow.getFullYear(), recapNow.getMonth() + 1, recapNow.getDate()];
  const petDays = petSince ? Math.floor((Date.UTC(year, month - 1, day) - Date.parse(petSince)) / 86400000) + 1 : 0;
  const companion = petName && petDays > 0 ? { name: petName, days: petDays } : null;
  const cameo = companion && <PetCameo pet={pet} now={now} petContext={petContext} petSettings={petSettings} size={96} motion={false} />;
  const label = termLabel || (termNumber ? `Term ${termNumber}` : "Your term");
  return (
    <div className="wrapped">
      <header className="wrapped-topbar">
        <button type="button" className="wrapped-back" onClick={onBack}><ArrowLeft size={15} /> Back</button>
        <div className="wrapped-topbar-title">
          <strong>Term Wrapped</strong>
          <span>{isArchived ? <><History size={12} aria-hidden="true" /> Archived recap</> : liveRecap ? "Your recap so far" : "End-of-term recap"}</span>
        </div>
        <button type="button" className="wrapped-top-share" onClick={() => setShareCard("highlights")}><Share2 size={15} /> Share recap</button>
        {termPicker}
      </header>

      <section className="wrapped-hero">
        <WrappedArt term={termNumber}>{cameo || <b>{termNumber || "✦"}</b>}</WrappedArt>
        <span className="wrapped-eyebrow"><Sparkles size={13} /> {label} · {isArchived ? "Archive" : liveRecap ? "So far" : "Complete"}</span>
        <h1>Your term<br />Wrapped.</h1>
        <p>{displayName ? `Hey ${displayName}, here’s` : "Here’s"} how your term unfolded.</p>
        <div className="wrapped-hero-metrics">
          <div><strong><CountUp value={stats.totalHours} /></strong><span>classroom hours</span></div>
          <div><strong>{attendanceValue}</strong><span>attendance · {stats.marked} of {stats.heldSessions} sessions marked</span></div>
          <div><strong><CountUp value={stats.courseCount} /></strong><span>courses</span></div>
        </div>
        <div className="wrap-actions">
          <button className="wrapped-play" onClick={() => setPlaying(true)}><Play size={16} /> Play my recap</button>
          <button className="wrap-explore" onClick={() => {
            dashboard.current.focus({ preventScroll: true });
            dashboard.current.scrollIntoView({ block: "start" });
          }}><ArrowDown size={16} /> Explore stats</button>
        </div>
      </section>

      {playing && <WrappedStory stats={stats} name={displayName} label={label} companion={companion}
        cameo={companion && <PetCameo pet={pet} now={now} petContext={petContext} petSettings={petSettings} size={96} greetOnMount />}
        comparison={comparison} onClose={() => setPlaying(false)} suspended={!!(shareCard || detail)}
        onDetail={setDetail} onShare={setShareCard} />}
      <div className="wrap-overview" ref={dashboard} tabIndex={-1}>
        <WrappedIdentity archetype={stats.archetype} insights={stats.insights} onShare={() => setShareCard("personality")} />
        <section className="wrapped-panel">
          <div className="wrapped-panel-head"><h2>Attendance</h2></div>
          <AttendanceDonut attendance={stats.attendance} confidence={stats.confidence} />
        </section>
      </div>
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
              <div><h2>Your weekly rhythm</h2><p>Class density by weekday and time of day.</p></div>
            </div>
            <WeeklyRhythmHeatmap rhythm={stats.rhythm} />
          </section>

          <section className="wrapped-panel">
            <div className="wrapped-panel-head">
              <div><h2>Moments that defined it</h2></div>
            </div>
            <MomentsTimeline companion={companion} stats={stats} />
          </section>
        </div>
      </div>

      <WrappedComparison comparison={comparison} mode={comparisonMode} onModeChange={liveRecap && previousTerm?.start && termStart ? setComparisonMode : undefined} />
      <BeyondClassroom stats={stats} />

      <section className="wrapped-story-cta">
        <span className="wrapped-story-icon"><Image size={20} aria-hidden="true" /></span>
        <div><h2>Make your recap yours</h2><p>Choose your cards, colours and size. Preview every image before sharing.</p></div>
        <button type="button" onClick={() => setShareCard("highlights")}>Share recap</button>
      </section>

      {shareCard && <WrappedShareSheet
        initialCard={shareCard}
        companion={companion}
        comparison={comparison}
        open
        onClose={closeShare}
        stats={stats}
        termLabel={label}
        userName={displayName}
      />}
      <WrappedDetailModal detail={detail} onClose={() => setDetail(null)} />
    </div>
  );
}
