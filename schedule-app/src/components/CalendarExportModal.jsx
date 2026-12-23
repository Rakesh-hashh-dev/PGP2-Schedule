import { useState, useMemo, useEffect, useRef } from "react";
import "../styles/calendarExport.css";
import {
  Check,
  X,
  ChevronDown,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  GraduationCap,
  Copy,
  Download,
  Share2,
  CalendarClock,
  Link2,
  CircleCheck,
  TriangleAlert,
  Pencil,
} from "lucide-react";
import {
  filterEventsForExport,
  buildICS,
  shareOrDownloadICS,
  downloadICS,
  canShareICSFile,
  detectPlatform,
  collectDeadlines,
} from "../lib/calendarExport.js";
import { loadAssignments } from "../lib/assignments.js";
import { loadPlacements } from "../lib/placements.js";
import { subjectClass } from "../lib/subjectColors.js";
import { fmtTime12, ymd } from "../lib/datetime.js";
import { recordFeatureUse } from "../lib/featureUsage.js";
import {
  AppleCalendarSVG,
  GoogleCalendarSVG,
  OutlookCalendarSVG,
  Calendar3DGlowSVG,
  CalendarEventBadgeSVG,
  GlowingAlarmBellSVG,
} from "./CalendarSVGs.jsx";
import {
  subscribeLinkFor,
  feedUrlFor,
  loadCalendarPrefs,
  saveCalendarPrefs,
  FEED_CALENDAR_NAME,
} from "../lib/calendarSubscribe.js";
import { sessionMovesParam } from "../lib/sessionMoves.js";
import { useBackClose } from "../lib/backClose.js";
import { useDialog, dialogProps } from "../hooks/useDialog.js";

const AREA_LABELS = {
  "F&A": "Finance",
  "ISM": "ISM",
  "MKTG": "Marketing",
  "OB&HR": "OB & HR",
  "OPS": "Operations",
  "STM": "Strategy",
};

const PLATFORMS = {
  apple: { name: "Apple Calendar", sub: "iPhone / iPad / Mac", Icon: AppleCalendarSVG },
  google: { name: "Google Calendar", sub: "Android & Google Web", Icon: GoogleCalendarSVG },
  outlook: { name: "Outlook", sub: "Outlook.com & Microsoft 365", Icon: OutlookCalendarSVG },
};

const REMINDERS = [
  { value: 0, short: "Off", long: "No alert" },
  { value: 10, short: "10m", long: "10 minutes before" },
  { value: 15, short: "15m", long: "15 minutes before (recommended)" },
  { value: 30, short: "30m", long: "30 minutes before" },
  { value: 60, short: "1h", long: "1 hour before" },
];

const LAPTOP_QUERY = "(min-width: 1024px)";

function useIsLaptop() {
  const get = () => typeof window !== "undefined" && !!window.matchMedia?.(LAPTOP_QUERY).matches;
  const [is, setIs] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia?.(LAPTOP_QUERY);
    if (!mq) return undefined;
    const on = () => setIs(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return is;
}

function fmtEventDay(iso) {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const today = ymd(new Date());
  const tomorrow = ymd(new Date(Date.now() + 86_400_000));
  if (iso === today) return "Today";
  if (iso === tomorrow) return "Tomorrow";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

function fmtShortDate(ts) {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Honest, platform-specific "what happens next" copy for the done state. */
function doneSteps(platform, isAndroid) {
  if (platform === "apple") {
    return [
      <>Confirm with <strong>Subscribe</strong> in the dialog Calendar opens.</>,
      <>It shows up as <strong>{FEED_CALENDAR_NAME}</strong> under Calendars.</>,
      <>Changes sync automatically, usually within a few hours.</>,
    ];
  }
  if (platform === "outlook") {
    return [
      <>Sign in if asked, then confirm <strong>Import</strong>.</>,
      <>It appears under <strong>Other calendars</strong>.</>,
      <>Outlook refreshes subscribed calendars every few hours.</>,
    ];
  }
  return [
    <>Confirm <strong>Add</strong> on the Google Calendar page that opened.</>,
    isAndroid
      ? <>Then in the Google Calendar app: <strong>Settings → {FEED_CALENDAR_NAME} → Sync</strong> on. Without this it only shows on the web.</>
      : <>On Android, also turn on <strong>Sync</strong> for {FEED_CALENDAR_NAME} in the app's Settings.</>,
    <>Google refreshes subscriptions on its own schedule (a few hours up to a day).</>,
  ];
}

/** Hands the feed to the calendar app and remembers the subscription. */
function openSubscription(which, url, subscribedMoves) {
  if (which === "apple") window.location.assign(url); // webcal:// opens Calendar's Subscribe dialog
  else window.open(url, "_blank", "noopener,noreferrer");
  return saveCalendarPrefs({ platform: which, subscribedAt: Date.now(), subscribedPlatform: which, subscribedMoves });
}

/** The main action: icon tile, what it does, what the calendar will carry. */
function SubscribeButton({ platform, summary, nothingSelected, opened, subscribed, onClick }) {
  const { name, Icon } = PLATFORMS[platform];
  const title = opened ? `Opened ${name}` : subscribed ? `Subscribe again in ${name}` : `Subscribe in ${name}`;
  const detail = nothingSelected ? "Pick at least one course first" : opened ? "Finish there, or open it again" : summary;
  return (
    <button type="button" className={`cal-cta ${opened ? "is-opened" : ""}`} onClick={onClick} disabled={nothingSelected}>
      <span className="cal-cta-tile" aria-hidden="true"><Icon size={platform === "google" ? 42 : 34} /></span>
      <span className="cal-cta-text">
        <span className="cal-cta-title">{title}</span>
        <span className="cal-cta-detail">{detail}</span>
      </span>
      {opened
        ? <Check size={20} className="cal-cta-end" aria-hidden="true" />
        : <ArrowRight size={20} className="cal-cta-end cal-cta-arrow" aria-hidden="true" />}
    </button>
  );
}

function Switch({ on }) {
  return (
    <div className={`cal-switch ${on ? "on" : ""}`} aria-hidden="true">
      <div className="cal-switch-thumb" />
    </div>
  );
}

function ToggleRow({ checked, onChange, icon, title, desc }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="cal-toggle-row" onClick={() => onChange(!checked)}>
      <div className="cal-toggle-left">
        <div className="cal-toggle-icon-wrap">{icon}</div>
        <div>
          <div className="cal-toggle-title">{title}</div>
          {desc && <div className="cal-toggle-desc">{desc}</div>}
        </div>
      </div>
      <Switch on={checked} />
    </button>
  );
}

function NextEventLine({ event }) {
  if (!event) return <span className="cal-next cal-next-empty">No upcoming classes for this selection.</span>;
  return (
    <span className="cal-next">
      <span className={`cal-next-dot ${subjectClass(event.code)}`} aria-hidden="true" />
      <span className="cal-next-label">Next</span>
      <span className="cal-next-text">
        <strong>{event.code}</strong> · {fmtEventDay(event.date)} {fmtTime12(event.start)}
        {event.room ? ` · ${event.room}` : ""}
      </span>
    </span>
  );
}

export default function CalendarExportModal({
  isOpen,
  userId,
  onClose,
  allClasses = [],
  enrolled = {},
  moves = [],
  attendanceLinks = null,
  legend = {},
  termLabel = "PGP2",
  initialSelectedCodes = null,
  initialIncludeExams = true,
}) {
  useBackClose(onClose, isOpen);
  const dialogRef = useDialog(isOpen, onClose);
  const isLaptop = useIsLaptop();
  const detectedPlatform = useMemo(() => detectPlatform(), []);
  const isAndroid = detectedPlatform === "android";
  const enrolledCodes = useMemo(() => Object.keys(enrolled || {}), [enrolled]);
  const [saved, setSaved] = useState(() => loadCalendarPrefs());

  const devicePlatform = detectedPlatform === "ios" || detectedPlatform === "mac" ? "apple" : "google";
  const [platform, setPlatform] = useState(() => saved.platform || devicePlatform);
  const [timeframe, setTimeframe] = useState("upcoming"); // download only
  const [customCodes, setCustomCodes] = useState(null);
  const [includeExams, setIncludeExams] = useState(() => saved.includeExams ?? initialIncludeExams);
  const [reminderMinutes, setReminderMinutes] = useState(() => (Number.isFinite(saved.reminder) ? saved.reminder : 15));
  const [includeDeadlines, setIncludeDeadlines] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  // { kind: "subscribe" | "download", platform } once an action has run.
  const [done, setDone] = useState(null);
  // Mobile: "main" | "customize" | "download" | "done". Laptop ignores it.
  const [step, setStep] = useState("main");
  // Laptop: one-time-copy panel in the side column.
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(() => !saved.subscribedAt);
  const downloadPanelRef = useRef(null);
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  // Browser/device Back from a mobile sub-step returns to the main step.
  useBackClose(() => { setStep("main"); setDone(null); }, isOpen && !isLaptop && step !== "main");

  // Read once per open: personal deadlines live on this device (localStorage).
  const [deadlineSource] = useState(() => ({ assignments: loadAssignments(), placements: loadPlacements() }));

  const selectedCodes = useMemo(() => {
    if (customCodes !== null) return customCodes;
    return new Set(initialSelectedCodes || enrolledCodes);
  }, [customCodes, initialSelectedCodes, enrolledCodes]);
  const selectedList = useMemo(() => Array.from(selectedCodes), [selectedCodes]);

  const toggleCode = (code) => {
    setCustomCodes((prev) => {
      const next = new Set(prev !== null ? prev : new Set(initialSelectedCodes || enrolledCodes));
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };
  const selectAll = () => setCustomCodes(new Set(enrolledCodes));
  const clearAll = () => setCustomCodes(new Set());

  // What the live feed will carry from now on (used for counts + "Next").
  const upcomingEvents = useMemo(() => filterEventsForExport(allClasses, enrolled, {
    selectedCodes: selectedList, includeExams, includeClasses: true, timeframe: "upcoming", legend,
  }), [allClasses, enrolled, selectedList, includeExams, legend]);

  // What a one-time download would contain.
  const downloadEvents = useMemo(() => (timeframe === "upcoming" ? upcomingEvents : filterEventsForExport(allClasses, enrolled, {
    selectedCodes: selectedList, includeExams, includeClasses: true, timeframe, legend,
  })), [timeframe, upcomingEvents, allClasses, enrolled, selectedList, includeExams, legend]);

  // Personal deadlines go into the downloaded file only — the live
  // subscription URL is anonymous (course codes only), so it can't carry them.
  const deadlines = useMemo(() => collectDeadlines({
    ...deadlineSource,
    selectedCodes: selectedList,
    fromISO: timeframe === "upcoming" ? ymd(new Date()) : null,
    legend,
  }), [deadlineSource, selectedList, timeframe, legend]);
  const exportDeadlines = includeDeadlines ? deadlines : [];
  const downloadCount = downloadEvents.length + exportDeadlines.length;

  const nextEvent = useMemo(() => {
    const now = new Date();
    const today = ymd(now);
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    return upcomingEvents.find((e) => e.date > today || (e.date === today && String(e.start) >= hhmm)) || null;
  }, [upcomingEvents]);

  const classCount = upcomingEvents.filter((e) => e.type === "class").length;
  const examCount = upcomingEvents.filter((e) => e.type === "exam").length;
  const nothingSelected = selectedCodes.size === 0;
  const reminderLabel = reminderMinutes ? `${REMINDERS.find((r) => r.value === reminderMinutes)?.short || `${reminderMinutes}m`} alert` : "no alert";
  const summaryText = `${selectedCodes.size} course${selectedCodes.size === 1 ? "" : "s"}${includeExams ? " · exams" : ""} · ${reminderLabel}`;

  // Remember the user's picks for next time.
  useEffect(() => {
    if (!isOpen) return;
    saveCalendarPrefs({ includeExams, reminder: reminderMinutes });
  }, [isOpen, includeExams, reminderMinutes]);

  const feedOpts = () => ({
    origin: typeof window !== "undefined" ? window.location.origin : undefined,
    enrolled,
    selectedCodes: selectedList,
    includeExams,
    reminderMinutes: Number(reminderMinutes),
    moves,
  });

  const handleSubscribe = (which = platform) => {
    if (nothingSelected) return;
    setSaved(openSubscription(which, subscribeLinkFor(which, feedOpts()), sessionMovesParam(moves, enrolled, selectedList)) || saved);
    recordFeatureUse(userId, "calendar_subscribe");
    setPlatform(which);
    setDone({ kind: "subscribe", platform: which });
    setGuideOpen(true);
    if (!isLaptop) setStep("done");
  };

  const handleCopyFeed = async () => {
    if (nothingSelected) return;
    try {
      await navigator.clipboard.writeText(feedUrlFor(feedOpts()));
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2500);
      recordFeatureUse(userId, "calendar_copy_feed");
    } catch (err) {
      console.warn("Copy feed link failed:", err);
    }
  };

  const handleDownload = async () => {
    if (downloadCount === 0) return;
    setIsExporting(true);
    try {
      const ics = buildICS(downloadEvents, {
        calendarName: `TermFlow ${termLabel} Timetable`,
        reminderMinutes: Number(reminderMinutes),
        termLabel,
        legend,
        deadlines: exportDeadlines,
        attendanceLinks,
      });
      const filename = `termflow_${termLabel.toLowerCase().replace(/\s+/g, "_")}_schedule.ics`;
      let ok = true;
      if (isLaptop) downloadICS(ics, filename);
      else {
        const result = await shareOrDownloadICS(ics, filename, `TermFlow ${termLabel} Schedule`);
        ok = !!(result.shared || result.downloaded); // cancelled share sheet = no success state
      }
      if (ok) {
        recordFeatureUse(userId, "calendar_export");
        setDone({ kind: "download", platform });
        if (!isLaptop) setStep("done");
      }
    } catch (err) {
      console.error("Calendar export error:", err);
    } finally {
      setIsExporting(false);
    }
  };

  const openDownloadPanel = () => {
    setDownloadOpen(true);
    requestAnimationFrame(() => downloadPanelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  if (!isOpen) return null;

  const subscribedNote = saved.subscribedAt ? (
    <div className="cal-subscribed-note">
      <CircleCheck size={16} aria-hidden="true" />
      <div>
        <strong>Subscribed{saved.subscribedPlatform ? ` in ${PLATFORMS[saved.subscribedPlatform]?.name}` : ""}</strong>
        <span> since {fmtShortDate(saved.subscribedAt)}. Changed your courses? Subscribe again, then remove the old {FEED_CALENDAR_NAME} calendar.</span>
      </div>
    </div>
  ) : null;

  const duplicateWarning = saved.subscribedAt ? (
    <div className="cal-warn" role="note">
      <TriangleAlert size={15} aria-hidden="true" />
      <span>You're already subscribed on this device. Importing a copy as well will show every class twice.</span>
    </div>
  ) : null;

  const deadlinesToggle = deadlines.length > 0 && (
    <ToggleRow
      checked={includeDeadlines}
      onChange={setIncludeDeadlines}
      icon={<CalendarClock size={17} color="var(--violet, #6D5BD0)" />}
      title={`Include my deadlines (${deadlines.length})`}
      desc="Assignments & placement dates as all-day events, reminder at 9 AM the day before."
    />
  );

  const scopeSeg = (
    <div className="cal-seg" role="radiogroup" aria-label="Which classes">
      {[["upcoming", "Upcoming only"], ["all", "Entire term"]].map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={timeframe === v}
          className={`cal-seg-btn ${timeframe === v ? "on" : ""}`} onClick={() => setTimeframe(v)}>
          {label}
        </button>
      ))}
    </div>
  );

  /* ══════════════════════════ LAPTOP (≥1024px) ══════════════════════════
     Layout approved 2026-12-07 — keep the structure; only the flow changed. */
  if (isLaptop) {
    const P = PLATFORMS[platform];
    const justSubscribed = done?.kind === "subscribe";
    return (
      <div className="cal-modal-backdrop" onClick={onClose}>
        <div className="cal-modal" ref={dialogRef} {...dialogProps(null, { labelledBy: "cal-modal-title" })} onClick={(e) => e.stopPropagation()}>
          <div className="cal-modal-header">
            <div className="cal-header-left">
              <div className="cal-glow-icon-wrap">
                <div className="cal-glow-pulse" aria-hidden="true" />
                <Calendar3DGlowSVG size={44} />
              </div>
              <div>
                <div className="cal-header-tag-row">
                  <span className="cal-term-tag">{termLabel} · IIM Sambalpur</span>
                </div>
                <h2 className="cal-modal-title" id="cal-modal-title">Sync Timetable to Calendar</h2>
                <p className="cal-modal-sub">A live calendar: cancellations and room changes update on their own.</p>
              </div>
            </div>
            <button type="button" className="cal-modal-close" onClick={onClose} aria-label="Close calendar sync">
              <X size={16} />
            </button>
          </div>

          <div className="cal-platforms-bar" role="group" aria-label="Calendar app">
            {Object.entries(PLATFORMS).map(([key, { name, sub, Icon }]) => (
              <button key={key} type="button" className={`cal-platform-tab ${platform === key ? "on" : ""}`}
                aria-pressed={platform === key} onClick={() => { setPlatform(key); setDone(null); }}>
                <Icon size={22} />
                <div className="cal-platform-tab-text">
                  <span className="cal-tab-name">{name}</span>
                  <span className="cal-tab-sub">{key === devicePlatform ? "This device" : sub}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="cal-modal-body">
            <div className="cal-col cal-col-main">
              <div className="cal-section">
                <div className="cal-section-header">
                  <span className="cal-section-label">
                    <Layers size={13} /> Courses ({selectedCodes.size} of {enrolledCodes.length})
                  </span>
                  <div className="cal-section-actions">
                    <button type="button" className="cal-text-btn" onClick={selectAll}>Select all</button>
                    <button type="button" className="cal-text-btn" onClick={clearAll}>Clear all</button>
                  </div>
                </div>
                <div className="cal-chips-grid">
                  {enrolledCodes.map((code) => {
                    const isSelected = selectedCodes.has(code);
                    const info = legend[code] || {};
                    const section = enrolled[code];
                    const area = info.area || "Other";
                    return (
                      <button key={code} type="button" className={`cal-chip-card ${isSelected ? "on" : ""}`}
                        aria-pressed={isSelected} onClick={() => toggleCode(code)}>
                        <div className="cal-chip-head">
                          <span className={`cal-chip-badge ${subjectClass(code)}`}>{code}</span>
                          {section && section !== "Single" && <span className="cal-chip-sec-tag">Sec {section}</span>}
                          <div className={`cal-chip-checkbox ${isSelected ? "on" : ""}`} aria-hidden="true">
                            {isSelected && <Check size={11} strokeWidth={3} />}
                          </div>
                        </div>
                        <div className="cal-chip-name">{info.name || code}</div>
                        <div className="cal-chip-meta">
                          <span className="cal-chip-area">{AREA_LABELS[area] || area}</span>
                          {info.credits && <span className="cal-chip-credit">{info.credits} cr</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="cal-col cal-col-side">
              {justSubscribed ? (
                <div className="cal-done-banner" role="status">
                  <div className="cal-done-banner-head">
                    <CircleCheck size={18} aria-hidden="true" />
                    <strong>Opened {PLATFORMS[done.platform].name}</strong>
                    <button type="button" className="cal-icon-btn" onClick={() => setDone(null)} aria-label="Dismiss">
                      <X size={14} />
                    </button>
                  </div>
                  <ol className="cal-guide-steps">
                    {doneSteps(done.platform, isAndroid).map((s, i) => (
                      <li key={i} className="cal-guide-step"><span className="cal-step-num">{i + 1}</span><div>{s}</div></li>
                    ))}
                  </ol>
                </div>
              ) : subscribedNote}

              <div className="cal-section">
                <div className="cal-section-header">
                  <span className="cal-section-label">
                    <GlowingAlarmBellSVG size={14} /> Exams &amp; reminders
                  </span>
                </div>
                <ToggleRow
                  checked={includeExams}
                  onChange={setIncludeExams}
                  icon={<GraduationCap size={17} color="var(--violet, #6D5BD0)" />}
                  title="Include exams & quizzes"
                  desc="Mid-terms, end-terms and quizzes with rooms"
                />
                <div className="cal-alarm-picker-card">
                  <label className="cal-alarm-left" htmlFor="cal-reminder-select">
                    <GlowingAlarmBellSVG size={16} /> Alert before each class
                  </label>
                  <select id="cal-reminder-select" className="cal-select-fancy" value={reminderMinutes}
                    onChange={(e) => setReminderMinutes(Number(e.target.value))}>
                    {REMINDERS.map((r) => <option key={r.value} value={r.value}>{r.long}</option>)}
                  </select>
                </div>
              </div>

              <div className="cal-preview-section">
                <div className="cal-preview-header">
                  <span className="cal-preview-label">
                    <CalendarEventBadgeSVG size={13} /> Your next event
                  </span>
                  <span className="cal-preview-count-badge">
                    {classCount} classes{includeExams && examCount > 0 ? ` · ${examCount} exams` : ""} ahead
                  </span>
                </div>
                {nextEvent ? (
                  <div className="cal-preview-card">
                    <div className="cal-preview-accent-line" />
                    <div className="cal-preview-card-body">
                      <div className="cal-preview-title">
                        {nextEvent.code} · {nextEvent.name || "Session"}
                        {nextEvent.session ? ` · Session ${nextEvent.session}` : ""}
                      </div>
                      <div className="cal-preview-details">
                        <span>{fmtEventDay(nextEvent.date)}, {fmtTime12(nextEvent.start)} – {fmtTime12(nextEvent.end)}</span>
                        {nextEvent.room && <span>Room {nextEvent.room}</span>}
                        {reminderMinutes > 0 && <span className="cal-preview-alarm">Alert {reminderMinutes}m before</span>}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="cal-next cal-next-empty">No upcoming classes for this selection.</div>
                )}
              </div>

              {!justSubscribed && (
                <div className="cal-guide-card">
                  <button type="button" className="cal-guide-toggle" aria-expanded={guideOpen} onClick={() => setGuideOpen((p) => !p)}>
                    <div className="cal-guide-toggle-left">
                      <P.Icon size={18} />
                      <span>How subscribing works in {P.name}</span>
                    </div>
                    <ChevronDown size={14} className={`cal-chevron ${guideOpen ? "open" : ""}`} />
                  </button>
                  {guideOpen && (
                    <div className="cal-guide-body">
                      <ol className="cal-guide-steps">
                        <li className="cal-guide-step"><span className="cal-step-num">1</span><div>Click the <strong>{P.name}</strong> button below.</div></li>
                        {doneSteps(platform, isAndroid).map((s, i) => (
                          <li key={i} className="cal-guide-step"><span className="cal-step-num">{i + 2}</span><div>{s}</div></li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}

              {downloadOpen && (
                <div className="cal-download-card" ref={downloadPanelRef}>
                  <div className="cal-download-head">
                    <span className="cal-section-label"><Download size={13} /> One-time copy (.ics)</span>
                    <button type="button" className="cal-icon-btn" onClick={() => setDownloadOpen(false)} aria-label="Close one-time copy options">
                      <X size={14} />
                    </button>
                  </div>
                  <p className="cal-download-desc">A snapshot file. It won't pick up later cancellations or room changes.</p>
                  {scopeSeg}
                  {deadlinesToggle}
                  {duplicateWarning}
                  <button type="button" className="cal-btn-sec cal-btn-download" onClick={handleDownload}
                    disabled={downloadCount === 0 || isExporting}>
                    {done?.kind === "download" ? <Check size={15} /> : <Download size={15} />}
                    <span>{done?.kind === "download" ? "Downloaded — open the file to import" : `Download ${downloadCount} events`}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="cal-modal-footer">
            <SubscribeButton platform={platform} summary={summaryText} nothingSelected={nothingSelected}
              opened={justSubscribed && done.platform === platform && !nothingSelected} subscribed={saved.subscribedPlatform === platform}
              onClick={() => handleSubscribe(platform)} />
            <div className="cal-footer-secondary">
              <button type="button" className="cal-btn-sec" onClick={handleCopyFeed} disabled={nothingSelected}
                title="For any other calendar app: paste this link into its 'subscribe by URL' option">
                {copied ? <Check size={15} color="#10B981" /> : <Link2 size={15} />}
                <span aria-live="polite">{copied ? "Link copied" : "Copy feed link"}</span>
              </button>
              <button type="button" className="cal-btn-sec" onClick={openDownloadPanel} aria-expanded={downloadOpen}>
                <Download size={15} />
                <span>Download one-time copy</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ══════════════════════════ MOBILE (<1024px) ══════════════════════════ */
  const platformOrder = [devicePlatform, ...Object.keys(PLATFORMS).filter((k) => k !== devicePlatform)];
  const stepTitle = { main: "Add timetable to your calendar", customize: "What's included", download: "One-time copy", done: done?.kind === "download" ? "File ready" : "Almost done" }[step];

  return (
    <div className="cal-modal-backdrop cal-sheet-backdrop" onClick={onClose}>
      <div className="cal-modal cal-sheet" ref={dialogRef} {...dialogProps(null, { labelledBy: "cal-modal-title" })} onClick={(e) => e.stopPropagation()}>
        <div className="cal-sheet-handle" aria-hidden="true" />
        <div className="cal-sheet-header">
          {step !== "main" && step !== "done" ? (
            <button type="button" className="cal-icon-btn" onClick={() => setStep("main")} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
          ) : null}
          <h2 className="cal-sheet-title" id="cal-modal-title">{stepTitle}</h2>
          <button type="button" className="cal-icon-btn cal-sheet-close" onClick={onClose} aria-label="Close calendar sync">
            <X size={18} />
          </button>
        </div>

        <div className="cal-sheet-body" key={step}>
          {step === "main" && (
            <>
              <p className="cal-sheet-lede">Stays up to date: cancellations and room changes sync on their own.</p>

              <button type="button" className="cal-summary" onClick={() => setStep("customize")}>
                <span className="cal-summary-main">
                  <span className="cal-summary-text">{nothingSelected ? "No courses selected" : summaryText}</span>
                  <span className="cal-summary-edit"><Pencil size={13} aria-hidden="true" /> Edit</span>
                </span>
                {!nothingSelected && <NextEventLine event={nextEvent} />}
              </button>

              {subscribedNote}

              <div className="cal-app-list" role="group" aria-label="Subscribe in">
                <SubscribeButton platform={devicePlatform} summary="This device" nothingSelected={nothingSelected}
                  subscribed={saved.subscribedPlatform === devicePlatform} onClick={() => handleSubscribe(devicePlatform)} />
                {platformOrder.slice(1).map((key) => {
                  const { name, Icon } = PLATFORMS[key];
                  return (
                    <button key={key} type="button" className="cal-app-btn" onClick={() => handleSubscribe(key)} disabled={nothingSelected}>
                      <Icon size={26} />
                      <span className="cal-app-name">{name}</span>
                      <ChevronRight size={16} className="cal-app-chev" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>

              <div className="cal-sheet-links">
                <button type="button" className="cal-link-btn" onClick={handleCopyFeed} disabled={nothingSelected}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span aria-live="polite">{copied ? "Link copied" : "Copy feed link"}</span>
                </button>
                <span className="cal-dot-sep" aria-hidden="true">·</span>
                <button type="button" className="cal-link-btn" onClick={() => setStep("download")}>
                  <Download size={14} /> <span>One-time copy</span>
                </button>
              </div>
            </>
          )}

          {step === "customize" && (
            <>
              <div className="cal-section">
                <div className="cal-section-header">
                  <span className="cal-section-label">Courses · {selectedCodes.size} of {enrolledCodes.length}</span>
                  <div className="cal-section-actions">
                    <button type="button" className="cal-text-btn" onClick={selectAll}>All</button>
                    <button type="button" className="cal-text-btn" onClick={clearAll}>None</button>
                  </div>
                </div>
                <ul className="cal-course-list">
                  {enrolledCodes.map((code) => {
                    const on = selectedCodes.has(code);
                    const info = legend[code] || {};
                    const section = enrolled[code];
                    return (
                      <li key={code}>
                        <button type="button" role="checkbox" aria-checked={on} className={`cal-course-row ${on ? "on" : ""}`} onClick={() => toggleCode(code)}>
                          <span className={`cal-chip-badge ${subjectClass(code)}`}>{code}</span>
                          <span className="cal-course-name">{info.name || code}</span>
                          {section && section !== "Single" && <span className="cal-chip-sec-tag">{section}</span>}
                          <span className={`cal-chip-checkbox ${on ? "on" : ""}`} aria-hidden="true">
                            {on && <Check size={11} strokeWidth={3} />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <ToggleRow
                checked={includeExams}
                onChange={setIncludeExams}
                icon={<GraduationCap size={17} color="var(--violet, #6D5BD0)" />}
                title="Exams & quizzes"
                desc="Mid-terms, end-terms and quizzes with rooms"
              />

              <div className="cal-section">
                <span className="cal-section-label" id="cal-rem-label">Alert before each class</span>
                <div className="cal-seg cal-seg-tight" role="radiogroup" aria-labelledby="cal-rem-label">
                  {REMINDERS.map((r) => (
                    <button key={r.value} type="button" role="radio" aria-checked={reminderMinutes === r.value}
                      aria-label={r.long} className={`cal-seg-btn ${reminderMinutes === r.value ? "on" : ""}`}
                      onClick={() => setReminderMinutes(r.value)}>
                      {r.short}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === "download" && (
            <>
              <p className="cal-sheet-lede">A snapshot file. It won't pick up later cancellations or room changes. Subscribing is better for most people.</p>
              <div className="cal-section">
                <span className="cal-section-label">Which classes</span>
                {scopeSeg}
              </div>
              {deadlinesToggle}
              {duplicateWarning}
            </>
          )}

          {step === "done" && done && (
            <div className="cal-done">
              <div className="cal-done-icon" aria-hidden="true"><CircleCheck size={30} /></div>
              {done.kind === "subscribe" ? (
                <>
                  <p className="cal-done-title">Finish in {PLATFORMS[done.platform].name}</p>
                  <ol className="cal-guide-steps">
                    {doneSteps(done.platform, isAndroid).map((s, i) => (
                      <li key={i} className="cal-guide-step"><span className="cal-step-num">{i + 1}</span><div>{s}</div></li>
                    ))}
                  </ol>
                </>
              ) : (
                <>
                  <p className="cal-done-title">Open the file to import it</p>
                  <p className="cal-sheet-lede">
                    {canShareICSFile()
                      ? "Pick your calendar app from the share sheet, then tap Add All."
                      : "Tap the downloaded .ics file and choose your calendar app."}
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {(step === "customize" || step === "done") && (
          <div className="cal-sheet-footer">
            <button type="button" className="cal-btn-hero" onClick={() => (step === "done" ? onClose() : setStep("main"))}>
              Done
            </button>
          </div>
        )}
        {step === "download" && (
          <div className="cal-sheet-footer">
            <button type="button" className="cal-btn-hero" onClick={handleDownload} disabled={downloadCount === 0 || isExporting}>
              <Share2 size={18} aria-hidden="true" />
              <span>Save {downloadCount} events</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
