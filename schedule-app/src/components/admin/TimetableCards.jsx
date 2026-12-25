// Timetable: the day view, class editing, bulk tools and overrides.
// `admin` is the shared state and actions from useAdminWorkspace.
import {
  Trash2, Check, Search, RefreshCw, AlertTriangle, CalendarDays, XCircle, Clock, FileText, X, Pencil, PartyPopper,
  Shield, ChevronRight, ListFilter, History,
} from 'lucide-react';
import { PlacementIcon, ExamIcon, CelebrationIcon, CancelClassIcon } from '../PremiumIcons.jsx';
import { detectCrossScheduleClashes } from '../../lib/scheduleConflicts.js';
import { classesInRoom, classStart, sessionsToShift } from '../../lib/bulkChanges.js';
import { logAdminAction } from '../../lib/adminAudit.js';
import { dialogProps } from '../../hooks/useDialog.js';
import { LEGEND } from '../../data/schedule.js';
import {
  classIdent, makeOverrideKey, classOverrideKey, classMatchesKey, lookupOverride, parseOverrideKey, buildOverrideAdds,
  cancellationVisibility, cancelOverride, restoreCancelledOverride,
} from '../../lib/overrides.js';
import { scheduleEntryKind } from '../../lib/adminSchedule.js';
import CancellationVisibilitySelect from '../CancellationVisibilitySelect.jsx';
import { CancellationStripe } from '../CancelledClassNotice.jsx';
import { ymd } from '../../lib/datetime.js';
import { previewScheduleChange } from '../../lib/adminWorkflow.js';
import { editOverrideKey } from './adminShared.js';
import { DataQualityMonitor, ScheduleChangePreview, ScheduleImpactWeek } from './adminParts.jsx';

export function ScheduleCommandCentre({ admin }) {
  const {
    admin_id, cancelClass, cancelVisibility, cmdQuickRoom, cmdQuickRoomValue, cmdSection, cmdUndoStack,
    draggedIdx, flags, handleAddOverride, isReadOnlyAdmin, liveEditorDate, liveSchedule, openLiveEditorModal,
    overrideClass, overrideSection, restoreClass, scheduleView, selectedDayClasses, selectedDayLabel,
    selectedDayOverrides, setCancelVisibility, setCmdQuickRoom, setCmdQuickRoomValue, setCmdSection,
    setCmdUndoStack, setDraggedIdx, setFlags, setLiveEditorDate, setOverrideClass, setOverrideSection,
    updateCancellationVisibility,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-schedule scc-shell" style={{ gridColumn: "1 / -1" }}>
      {/* Header */}
      <div className="scc-head">
        <div className="scc-head-copy">
          <span className="scc-eyebrow"><CalendarDays size={14} /> Schedule workspace</span>
          <h2>Schedule Command Centre</h2>
          <p>Review a day, adjust individual classes, and prepare changes for deployment.</p>
        </div>
        <div className="scc-head-actions">
          <CancellationVisibilitySelect value={cancelVisibility} onChange={setCancelVisibility} label="New cancellations" />
          <button className="admin-btn primary scc-head-btn" disabled={isReadOnlyAdmin}
            onClick={() => openLiveEditorModal({ date: liveEditorDate, code: "", name: "", type: "class", section: "All" }, true)}>
            <CalendarDays size={15} /> Add class
          </button>
          <button className="admin-btn outline scc-head-btn scc-head-btn--danger" disabled={isReadOnlyAdmin}
            onClick={() => {
              const dayClasses = liveSchedule.filter(c => c.date === liveEditorDate && c.type !== "break");
              if (dayClasses.length === 0) return alert("No classes to cancel on this date.");
              if (!window.confirm(`Mark all ${dayClasses.length} classes on ${liveEditorDate} as Holiday?`)) return;
              const prev = flags.classOverrides;
              const next = { ...flags.classOverrides };
              next[liveEditorDate] = { ...(next[liveEditorDate] || {}) };
              dayClasses.forEach(c => { const k = classOverrideKey(c); next[liveEditorDate][k] = { ...cancelOverride(lookupOverride(next[liveEditorDate], c) || {}, cancelVisibility), modifiedAt: new Date().toISOString(), modifiedBy: admin_id }; });
              setFlags({ ...flags, classOverrides: next });
              setCmdUndoStack(s => [{ label: `Holiday: all classes on ${liveEditorDate} cancelled`, prevOverrides: prev }, ...s.slice(0, 9)]);
            }}>
            <XCircle size={15} /> Cancel day
          </button>
        </div>
      </div>
    
      <div className="scc-summary" aria-label="Selected schedule day summary">
        <div className="scc-summary-date"><span>Selected day</span><strong>{selectedDayLabel}</strong><small>{scheduleView._source === "live" ? "Cached live feed" : "Bundled schedule snapshot"}</small></div>
        <div><span>Classes</span><strong>{selectedDayClasses}</strong><small>listed for this date</small></div>
        <div><span>Overrides</span><strong>{selectedDayOverrides}</strong><small>on this date</small></div>
      </div>
    
      {/* Week View Ribbon */}
      {(() => {
        const today = ymd(new Date());
        const selectedDate = new Date(`${liveEditorDate}T12:00:00`);
        const mondayOffset = (selectedDate.getDay() + 6) % 7;
        const weekDays = Array.from({ length: 7 }, (_, i) => {
          const d = new Date(selectedDate); d.setDate(d.getDate() - mondayOffset + i);
          const iso = ymd(d);
          const count = liveSchedule.filter(c => c.date === iso && c.type !== "break").length;
          const hasOverride = !!(flags.classOverrides?.[iso] && Object.keys(flags.classOverrides[iso]).length > 0);
          return { iso, label: d.toLocaleDateString("en-IN", { weekday: "short" }), num: d.getDate(), count, hasOverride, isToday: iso === today };
        });
        return (
          <div className="scc-week-wrap">
            <div className="scc-week-heading"><span>Week of {weekDays[0].iso === today ? "today" : new Date(`${weekDays[0].iso}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span><button type="button" onClick={() => setLiveEditorDate(today)}>Jump to today <ChevronRight size={13} /></button></div>
            <div className="scc-week-ribbon" role="group" aria-label="Choose schedule date">
            {weekDays.map(d => (
              <button key={d.iso} type="button" aria-pressed={liveEditorDate === d.iso} aria-label={`${d.label} ${d.iso}, ${d.count} classes${d.hasOverride ? ", overrides present" : ""}`}
                onClick={() => setLiveEditorDate(d.iso)}
                className={`scc-day${liveEditorDate === d.iso ? " is-active" : ""}${d.isToday ? " is-today" : ""}`}>
                <div className="scc-day-label">{d.label}</div>
                <div className="scc-day-num">{d.num}</div>
                <div className="scc-day-count">{d.count > 0 ? `${d.count} classes` : "No classes"}</div>
                {d.hasOverride && <span className="scc-day-override" title="Has overrides" />}
                {d.isToday && <div className="scc-day-today" />}
              </button>
            ))}
            </div>
          </div>
        );
      })()}
    
      {/* Day toolbar: date picker + section filter */}
      <div className="scc-toolbar">
        <div className="scc-datenav">
          <button aria-label="Previous day" onClick={() => { const d = new Date(liveEditorDate); d.setDate(d.getDate() - 1); setLiveEditorDate(ymd(d)); }}
            className="scc-datenav-step">‹</button>
          <input type="date" className="admin-input scc-dateinput" aria-label="Editor date" value={liveEditorDate} onChange={e => { if (e.target.value) setLiveEditorDate(e.target.value); }} />
          <button aria-label="Next day" onClick={() => { const d = new Date(liveEditorDate); d.setDate(d.getDate() + 1); setLiveEditorDate(ymd(d)); }}
            className="scc-datenav-step">›</button>
        </div>
        <div className="scc-sections" role="group" aria-label="Section filter">
          {["All", "A", "B"].map(s => (
            <button key={s} onClick={() => setCmdSection(s)}
              className={`scc-section-btn${cmdSection === s ? " is-active" : ""}`} aria-pressed={cmdSection === s}>
              {s === "All" ? "All Sections" : `Sec ${s}`}
            </button>
          ))}
        </div>
      </div>
    
      {/* Undo stack bar */}
      {cmdUndoStack.length > 0 && (
        <div className="scc-undo">
          <span className="scc-undo-label">Staged: <b>{cmdUndoStack[0].label}</b></span>
          <div className="scc-undo-actions">
            <button onClick={() => {
              setFlags(f => ({ ...f, classOverrides: cmdUndoStack[0].prevOverrides }));
              setCmdUndoStack(s => s.slice(1));
            }} className="scc-undo-btn">↩ Undo</button>
            {cmdUndoStack.length > 1 && <span className="scc-undo-more">(+{cmdUndoStack.length - 1} more)</span>}
            <button onClick={() => setCmdUndoStack([])} className="scc-undo-clear">Clear all</button>
          </div>
        </div>
      )}
    
      <div className="scc-list-head"><div><span className="scc-eyebrow">Day plan</span><h3>Classes for {selectedDayLabel}</h3></div><p>Drag a card onto another to swap times, or use Edit to change a class.</p></div>
    
      {/* Class grid */}
      {(() => {
        const overridesForDate = flags.classOverrides?.[liveEditorDate] || {};
        const baseClasses = liveSchedule.filter(c => c.date === liveEditorDate && c.type !== "break");
        const newClasses = buildOverrideAdds({ [liveEditorDate]: overridesForDate }, baseClasses, { includeHidden: true });
        let displayClasses = [...baseClasses, ...newClasses]
          .sort((a, b) => (a.start || "").localeCompare(b.start || "") || (a.code || "").localeCompare(b.code || ""));
        if (cmdSection !== "All") displayClasses = displayClasses.filter(c => c.section === cmdSection || c.section === "Single" || c.section === "All");
    
        // Conflict detector
        function toMin(t) { if (!t) return 0; const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); }
        const conflicts = [];
        for (let i = 0; i < displayClasses.length; i++) {
          for (let j = i + 1; j < displayClasses.length; j++) {
            const c1 = displayClasses[i]; const c2 = displayClasses[j];
            const o1 = lookupOverride(overridesForDate, c1); const o2 = lookupOverride(overridesForDate, c2);
            if (o1?.type === "cancelled" || o2?.type === "cancelled") continue;
            const r1 = o1?.room || c1.room; const r2 = o2?.room || c2.room;
            const s1 = toMin(o1?.start || c1.start); const e1 = toMin(o1?.end || c1.end);
            const s2 = toMin(o2?.start || c2.start); const e2 = toMin(o2?.end || c2.end);
            if (s1 < e2 && s2 < e1) {
              if (r1 && r2 && r1.toLowerCase() === r2.toLowerCase() && r1.toLowerCase() !== "tbd") conflicts.push(`Room double-booked: ${r1} (${c1.code} & ${c2.code})`);
              else if (c1.section === c2.section || c1.section === "All" || c2.section === "All") conflicts.push(`Section overlap: Sec ${c1.section === "All" ? c2.section : c1.section} — ${c1.code} & ${c2.code}`);
            }
          }
        }
    
        if (displayClasses.length === 0) return <div className="scc-empty"><CalendarDays size={22} /><strong>No classes listed</strong><span>{cmdSection !== "All" ? `Nothing is listed for Section ${cmdSection} on this date.` : "Choose another day or add a class."}</span>{cmdSection !== "All" && <button type="button" className="admin-btn outline" onClick={() => setCmdSection("All")}>Show all sections</button>}</div>;
    
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {conflicts.length > 0 && (
              <div style={{ background: "rgba(231,76,60,0.08)", border: "1px solid var(--danger)", borderRadius: 10, padding: "10px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--danger)", marginBottom: 6 }}><AlertTriangle size={15} /> Conflict Warning</div>
                {Array.from(new Set(conflicts)).map((c, i) => <div key={i} style={{ fontSize: 12, color: "var(--danger)" }}>• {c}</div>)}
              </div>
            )}
            {displayClasses.map((c, idx) => {
              const override = lookupOverride(overridesForDate, c);
              const isCancelled = override?.type === "cancelled";
              const displayType = scheduleEntryKind(c, override);
              const isExam = displayType === "exam";
              const isEvent = displayType === "event";
              const isPlacement = displayType === "placement";
              const hasRoomChange = !!override?.room;
              const hasTimeChange = !!override?.start || !!override?.end;
              const isModified = hasRoomChange || hasTimeChange || (override?.type && override.type !== "cancelled");
              const isGuest = (c.session || "").toLowerCase().includes("guest");
              const displayRoom = override?.room || c.room;
              const displayStart = override?.start || c.start;
              const displayEnd = override?.end || c.end;
              const ident = classIdent(c);
              const isBeingDragged = draggedIdx === idx;
              const sessionKey = classOverrideKey(c);
              const isQuickRoomOpen = cmdQuickRoom?.date === liveEditorDate && cmdQuickRoom?.classKey === sessionKey;
    
              return (
                <div key={idx} className={`scc-class-card${isCancelled ? " is-cancelled" : ""}${isEvent ? " is-event" : ""}${isExam ? " is-exam" : ""}${isPlacement ? " is-placement" : ""}${isModified ? " is-modified" : ""}${isGuest ? " is-guest" : ""}${isBeingDragged ? " is-dragging" : ""}`}
                  draggable
                  onDragStart={() => setDraggedIdx(idx)}
                  onDragEnd={() => setDraggedIdx(null)}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => {
                    if (draggedIdx === null || draggedIdx === idx) return;
                    const src = displayClasses[draggedIdx];
                    const dst = c;
                    if (!src || !dst) return;
                    // Swap the start/end times between the two classes
                    const srcOvr = lookupOverride(overridesForDate, src);
                    const srcStart = srcOvr?.start || src.start; const srcEnd = srcOvr?.end || src.end;
                    const dstOvr = lookupOverride(overridesForDate, dst);
                    const dstStart = dstOvr?.start || dst.start; const dstEnd = dstOvr?.end || dst.end;
                    const prev = flags.classOverrides;
                    const next = { ...flags.classOverrides };
                    next[liveEditorDate] = { ...(next[liveEditorDate] || {}) };
                    const srcKey = classOverrideKey(src);
                    const dstKey = classOverrideKey(dst);
                    next[liveEditorDate][srcKey] = { ...(next[liveEditorDate][srcKey] || {}), start: dstStart, end: dstEnd, modifiedAt: new Date().toISOString(), modifiedBy: admin_id };
                    next[liveEditorDate][dstKey] = { ...(next[liveEditorDate][dstKey] || {}), start: srcStart, end: srcEnd, modifiedAt: new Date().toISOString(), modifiedBy: admin_id };
                    setFlags({ ...flags, classOverrides: next });
                    setCmdUndoStack(s => [{ label: `Swapped times: ${src.code} ↔ ${dst.code}`, prevOverrides: prev }, ...s.slice(0, 9)]);
                    setDraggedIdx(null);
                    logAdminAction(admin_id, "swap_time_slots", { date: liveEditorDate, src: srcKey, dst: dstKey });
                  }}
                  >
                  {isCancelled && <CancellationStripe />}
                  {/* Card main row */}
                  <div className="sched-class-row">
                    {/* Drag handle */}
                    <div className="sched-class-handle" title="Drag to swap time slot">⇅</div>
                    {/* Class info */}
                    <div className="sched-class-info">
                      <div className="sched-class-title" style={{ textDecoration: isCancelled ? "line-through" : "none" }}>
                        {c.code ? `${c.code} — ` : ""}{c.name || LEGEND[c.code]?.name || "Class"}
                        {isCancelled && <span className="scc-cancellation-status">{cancellationVisibility(override) === "hide" ? "Hidden from schedule" : "Shown as cancelled"}</span>}
                        {isEvent && (
                          <span style={{
                            fontSize: 10,
                            fontWeight: 800,
                            background: "linear-gradient(135deg, #10B981, #059669)",
                            color: "#fff",
                            padding: "1px 8px",
                            borderRadius: 4,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            boxShadow: "0 1px 4px rgba(16,185,129,0.3)"
                          }}>
                            <PartyPopper size={11} /> CELEBRATION
                          </span>
                        )}
                        {isPlacement && (
                          <span style={{
                            fontSize: 10,
                            fontWeight: 800,
                            background: "linear-gradient(135deg, #2563EB, #1D4ED8)",
                            color: "#fff",
                            padding: "1px 8px",
                            borderRadius: 4,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            boxShadow: "0 1px 4px rgba(37,99,235,0.3)"
                          }}>
                            <PlacementIcon size={12} /> PLACEMENT
                          </span>
                        )}
                        {isExam && !isEvent && !isPlacement && <span style={{ fontSize: 10, fontWeight: 800, background: "var(--violet)", color: "#fff", padding: "1px 7px", borderRadius: 4 }}>EXAM</span>}
                        {isModified && !isCancelled && !isExam && !isEvent && !isPlacement && <span style={{ fontSize: 10, fontWeight: 800, background: "var(--amber)", color: "#000", padding: "1px 7px", borderRadius: 4 }}>OVERRIDDEN</span>}
                        {isGuest && <span style={{ fontSize: 10, fontWeight: 800, background: "var(--violet)", color: "#fff", padding: "1px 7px", borderRadius: 4 }}>GUEST</span>}
                      </div>
                      <div className="sched-class-meta" style={{ textDecoration: isCancelled ? "line-through" : "none" }}>
                        {displayStart}–{displayEnd} · Sec: {c.section === "Single" ? "All" : c.section} · Room: {displayRoom || "TBD"}
                      </div>
                    </div>
                    {/* Action buttons */}
                    <div className="sched-class-actions">
                      {isCancelled && <CancellationVisibilitySelect value={cancellationVisibility(override)} onChange={value => updateCancellationVisibility(liveEditorDate, sessionKey, override, value)} />}
                      {isCancelled ? (
                        <button title="Restore class" disabled={isReadOnlyAdmin} onClick={() => {
                          const prev = flags.classOverrides;
                          restoreClass(liveEditorDate, ident, c.section, c.start);
                          setCmdUndoStack(s => [{ label: `Restored: ${c.code} on ${liveEditorDate}`, prevOverrides: prev }, ...s.slice(0, 9)]);
                        }} className="sched-class-btn" style={{ color: "var(--live-text)" }}>
                          <RefreshCw size={12} /> Restore
                        </button>
                      ) : (
                        <button title="Quick cancel this class" disabled={isReadOnlyAdmin} onClick={() => {
                          if (!window.confirm(`Cancel ${c.code} on ${liveEditorDate}?`)) return;
                          const prev = flags.classOverrides;
                          if (c._ovrKey) {
                            // Override-created row: cancel it under its own key.
                            const next = { ...flags.classOverrides, [liveEditorDate]: { ...flags.classOverrides[liveEditorDate] } };
                            next[liveEditorDate][c._ovrKey] = { ...cancelOverride(next[liveEditorDate][c._ovrKey], cancelVisibility), modifiedAt: new Date().toISOString(), modifiedBy: admin_id };
                            setFlags({ ...flags, classOverrides: next });
                          } else cancelClass(liveEditorDate, ident, c.section, c.start);
                          setCmdUndoStack(s => [{ label: `Cancelled: ${c.code} on ${liveEditorDate}`, prevOverrides: prev }, ...s.slice(0, 9)]);
                        }} className="sched-class-btn" style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>
                          <XCircle size={12} /> Cancel
                        </button>
                      )}
                      <button disabled={isCancelled || isReadOnlyAdmin} title={isCancelled ? "Restore the class to change its room" : "Quick room change"} onClick={() => {
                        setCmdQuickRoom(isQuickRoomOpen ? null : { date: liveEditorDate, classKey: sessionKey });
                        setCmdQuickRoomValue(displayRoom || "");
                      }} className="sched-class-btn" style={{ borderColor: isQuickRoomOpen ? "var(--blue)" : "var(--border)", background: isQuickRoomOpen ? "rgba(59,130,246,0.10)" : "var(--bg)", color: isQuickRoomOpen ? "var(--blue)" : "var(--muted)" }}>
                        📍 Room
                      </button>
                      <button disabled={isCancelled || isReadOnlyAdmin} title={isCancelled ? "Restore the class to edit it" : "Full edit (timing, name, section, exam)"} onClick={() => openLiveEditorModal(c)} className="sched-class-btn">
                        <Pencil size={12} /> Edit
                      </button>
                    </div>
                  </div>
                  {/* Quick room inline input */}
                  {isQuickRoomOpen && !isCancelled && (
                    <div className="sched-quickroom">
                      <input autoFocus type="text" placeholder="New room (e.g. C-104)" className="admin-input"
                        value={cmdQuickRoomValue} onChange={e => setCmdQuickRoomValue(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") document.getElementById("cmd-quick-room-save-" + idx)?.click(); if (e.key === "Escape") setCmdQuickRoom(null); }}
                        style={{ padding: "6px 10px", fontSize: 13 }} />
                      <button id={"cmd-quick-room-save-" + idx}
                        onClick={() => {
                          if (!cmdQuickRoomValue.trim()) return;
                          const prev = flags.classOverrides;
                          const next = { ...flags.classOverrides };
                          next[liveEditorDate] = { ...(next[liveEditorDate] || {}) };
                          const key = sessionKey;
                          next[liveEditorDate][key] = { ...(next[liveEditorDate][key] || {}), room: cmdQuickRoomValue.trim(), modifiedAt: new Date().toISOString(), modifiedBy: admin_id };
                          setFlags({ ...flags, classOverrides: next });
                          setCmdUndoStack(s => [{ label: `Room: ${c.code} → ${cmdQuickRoomValue.trim()}`, prevOverrides: prev }, ...s.slice(0, 9)]);
                          logAdminAction(admin_id, "quick_room_change", { date: liveEditorDate, class: key, room: cmdQuickRoomValue.trim() });
                          setCmdQuickRoom(null); setCmdQuickRoomValue("");
                        }}
                        className="admin-btn primary" style={{ padding: "6px 14px", fontSize: 13 }}>Save</button>
                      <button onClick={() => setCmdQuickRoom(null)} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", padding: 4 }}><X size={14} /></button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}
    
      {/* Manual entry for classes not in snapshot */}
      <details style={{ marginTop: 16 }}>
        <summary style={{ fontSize: 13, color: "var(--muted)", cursor: "pointer", fontWeight: 600 }}>Manual entry (class not listed above?)</summary>
        <div className="admin-field-row" style={{ marginTop: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div className="admin-field">
            <label>Class Code</label>
            <input aria-label="Class Code" type="text" list="cancel-course-codes" placeholder="e.g. BM" className="admin-input" value={overrideClass} onChange={e => setOverrideClass(e.target.value)} />
            <datalist id="cancel-course-codes">
              {Object.entries(LEGEND).map(([code, info]) => <option key={code} value={code}>{info.name}</option>)}
            </datalist>
          </div>
          <div className="admin-field">
            <label>Section</label>
            <select aria-label="Section" className="admin-input" value={overrideSection} onChange={e => setOverrideSection(e.target.value)}>
              <option value="All">All Sections</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
            </select>
          </div>
          <button className="admin-btn danger" disabled={isReadOnlyAdmin} onClick={handleAddOverride} style={{ flex: "0 0 auto", marginBottom: 10, padding: "9px 16px" }}>
            <CancelClassIcon size={16} /> Cancel Class
          </button>
        </div>
        <CancellationVisibilitySelect value={cancelVisibility} onChange={setCancelVisibility} />
      </details>
    </section>
  );
}

export function DataQualityCard({ admin }) {
  const { flags, liveSchedule, setActiveTab, setLiveEditorDate } = admin;
  return (
    <DataQualityMonitor classes={liveSchedule} overrides={flags.classOverrides} onOpenSchedule={date => { if (date) setLiveEditorDate(date); setActiveTab("schedule"); document.querySelector(".scc-shell")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} onOpenSystem={() => setActiveTab("system")} />
  );
}

export function ScheduleImpactCard({ admin }) {
  const { flags, liveSchedule, scheduleToday, setLiveEditorDate } = admin;
  return (
    <ScheduleImpactWeek classes={liveSchedule} overrides={flags.classOverrides} announcements={flags.scheduledAnnouncements || []} today={scheduleToday} onOpenDate={date => { setLiveEditorDate(date); document.querySelector(".scc-shell")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} />
  );
}

export function ScheduleOperations({ admin }) {
  const {
    feedDiffError, feedDiffLoading, feedDiffPreview, lastBulkOverrideBackup, liveSchedule, runFeedDiffPreview,
    scheduleConflicts, scheduleOverrideCount, scheduleToday, setFeedDiffPreview, setHolidayEnd, setHolidayStart,
    setOvrFilterType, setRoomOverrideDate, undoLastBulkOverrides, upcomingOverrideCount,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-schedule schedule-ops-overview" style={{ gridColumn: "1 / -1" }}>
      <div className="schedule-ops-head"><div><span className="schedule-ops-eyebrow">Change control</span><h2><Shield size={20} color="var(--blue-text)" /> Schedule operations</h2><p className="admin-subtext">See what is staged before deployment and start the most common interventions from one place.</p></div><div className="schedule-ops-live"><span /> Staged locally</div></div>
      <div className="schedule-ops-metrics">
        <div><strong>{scheduleOverrideCount}</strong><span>total overrides</span></div>
        <div><strong>{upcomingOverrideCount}</strong><span>upcoming changes</span></div>
        <div className={scheduleConflicts.length ? "has-warning" : ""}><strong>{scheduleConflicts.length}</strong><span>room/time conflicts</span></div>
        <div><strong>{liveSchedule.filter(c => c.date >= scheduleToday && c.type !== "break").length}</strong><span>classes remaining</span></div>
      </div>
      <div className="schedule-ops-actions">
        <button type="button" className="admin-btn outline" onClick={() => { setHolidayStart(scheduleToday); setHolidayEnd(scheduleToday); }}><XCircle size={14} /> Prepare day-off</button>
        <button type="button" className="admin-btn outline" onClick={() => setRoomOverrideDate(scheduleToday)}><Pencil size={14} /> Edit today&apos;s class</button>
        <button type="button" className="admin-btn outline" onClick={() => setOvrFilterType("all")}><ListFilter size={14} /> Review overrides</button>
        <button type="button" className="admin-btn outline" onClick={runFeedDiffPreview} disabled={feedDiffLoading}>
          <RefreshCw size={14} /> {feedDiffLoading ? "Checking feed…" : "Preview feed diff"}
        </button>
        {lastBulkOverrideBackup && (
          <button type="button" className="admin-btn outline" onClick={undoLastBulkOverrides}>
            <History size={14} /> Undo ({lastBulkOverrideBackup.label})
          </button>
        )}
      </div>
      {feedDiffError && <p className="system-field-error" role="alert" style={{ marginTop: 10 }}>{feedDiffError}</p>}
      {feedDiffPreview && (
        <div style={{ marginTop: 12, padding: 12, borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <strong style={{ fontSize: 13 }}>
              Feed dry-run: +{feedDiffPreview.added.length} added · -{feedDiffPreview.removed.length} removed · ~{feedDiffPreview.modified.length} modified
            </strong>
            <button type="button" className="admin-btn outline" style={{ padding: "2px 8px", fontSize: 11 }} onClick={() => setFeedDiffPreview(null)}>Dismiss</button>
          </div>
          {feedDiffPreview.added.length === 0 && feedDiffPreview.removed.length === 0 && feedDiffPreview.modified.length === 0 ? (
            <small className="admin-subtext">Live Google Sheet matches your current snapshot with no differences.</small>
          ) : (
            <div style={{ display: "grid", gap: 4, maxHeight: 160, overflowY: "auto", fontSize: 12 }}>
              {feedDiffPreview.added.slice(0, 4).map((c, i) => (
                <div key={`add-${i}`} style={{ color: "var(--live-text)" }}>+ {c.date} {classStart(c)} · {c.code} ({c.section || "All"}) {c.room || ""}</div>
              ))}
              {feedDiffPreview.modified.slice(0, 4).map((m, i) => (
                <div key={`mod-${i}`} style={{ color: "var(--amber-text)" }}>~ {m.incoming.date} {classStart(m.incoming)} · {m.incoming.code}: {m.changes.join(", ")}</div>
              ))}
              {feedDiffPreview.removed.slice(0, 4).map((c, i) => (
                <div key={`rem-${i}`} style={{ color: "var(--danger)" }}>- {c.date} {classStart(c)} · {c.code} ({c.section || "All"})</div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function HolidayTool({ admin }) {
  const {
    applyHolidayCancel, applyHolidayCsv, cancelVisibility, holidayCsvInput, holidayEnd, holidayStart,
    isReadOnlyAdmin, liveSchedule, setCancelVisibility, setHolidayCsvInput, setHolidayEnd, setHolidayStart,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-schedule schedule-action-card schedule-action-card--holiday" style={{ gridColumn: "1 / -1" }}>
      <h2><XCircle size={20} color="var(--danger)" /> Holiday / Day-off</h2>
      <p className="admin-subtext">Cancel every class across a date range in one action (e.g. a festival break). Stages overrides — Review &amp; Deploy Config to apply.</p>
      <CancellationVisibilitySelect value={cancelVisibility} onChange={setCancelVisibility} />
      <div className="admin-field-row sched-range-row">
        <div className="admin-field"><label>From</label><input aria-label="From" type="date" className="admin-input" value={holidayStart} onChange={e => setHolidayStart(e.target.value)} /></div>
        <div className="admin-field"><label>To</label><input aria-label="To" type="date" className="admin-input" value={holidayEnd} onChange={e => setHolidayEnd(e.target.value)} /></div>
        <button className="admin-btn danger sched-range-btn" disabled={isReadOnlyAdmin} onClick={applyHolidayCancel}><XCircle size={15} /> Cancel All</button>
      </div>
      {holidayStart && holidayEnd && holidayEnd >= holidayStart && (
        <div className="sched-range-note">{liveSchedule.filter(c => c.date >= holidayStart && c.date <= holidayEnd && c.type !== "break").length} class(es) will be cancelled in this range.</div>
      )}
      <div className="system-subsection" style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
        <div className="system-subhead"><span className="system-kicker">Holiday CSV bulk import</span></div>
        <p className="admin-subtext">Paste CSV lines formatted as <code>YYYY-MM-DD,Label</code> to cancel multiple holidays at once.</p>
        <textarea
          className="admin-textarea"
          rows={3}
          placeholder={"date,label\n2026-10-02,Gandhi Jayanti\n2026-11-01,Diwali"}
          value={holidayCsvInput}
          onChange={e => setHolidayCsvInput(e.target.value)}
          style={{ fontFamily: "var(--mono, monospace)", fontSize: 12, width: "100%", marginBottom: 8 }}
          aria-label="Holiday CSV dates to cancel"
        />
        <button
          type="button"
          className="admin-btn primary sched-range-btn"
          onClick={applyHolidayCsv}
          disabled={isReadOnlyAdmin || !holidayCsvInput.trim()}
        >
          <XCircle size={14} /> Import &amp; cancel all
        </button>
      </div>
    </section>
  );
}

export function RoomRelocationTool({ admin }) {
  const {
    applyRoomRelocation, flags, isReadOnlyAdmin, liveSchedule, parseRelocationEmail, relocEmail, relocEnd, relocFrom,
    relocStart, relocTo, setRelocEmail, setRelocEnd, setRelocFrom, setRelocStart, setRelocTo,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-schedule schedule-action-card schedule-action-card--relocation" style={{ gridColumn: "1 / -1" }}>
      <h2><CalendarDays size={20} color="var(--blue-text)" /> Room Relocation</h2>
      <p className="admin-subtext">Move every class from one room to another across a date range (e.g. "all A01 classes → A04 until 2 Aug"). Stages room overrides — Review &amp; Deploy to apply.</p>
      <details className="sched-paste">
        <summary className="sched-paste-summary">📋 Paste from email / notice</summary>
        <div className="sched-paste-body">
          <textarea className="admin-input sched-paste-input" rows={3} value={relocEmail} onChange={e => setRelocEmail(e.target.value)} placeholder="e.g. Kindly note that room A01 will be shifted to A04 from 5 Aug to 12 Aug 2026." aria-label="Paste a room-change notice" />
          <button className="admin-btn outline sched-paste-btn" onClick={parseRelocationEmail}><Search size={14} /> Parse &amp; pre-fill</button>
        </div>
      </details>
      <div className="admin-field-row sched-range-row">
        <div className="admin-field"><label>From room</label><input aria-label="From room" className="admin-input" value={relocFrom} onChange={e => setRelocFrom(e.target.value)} placeholder="A01" /></div>
        <div className="admin-field"><label>To room</label><input aria-label="To room" className="admin-input" value={relocTo} onChange={e => setRelocTo(e.target.value)} placeholder="A04" /></div>
        <div className="admin-field"><label>From date</label><input aria-label="From date" type="date" className="admin-input" value={relocStart} onChange={e => setRelocStart(e.target.value)} /></div>
        <div className="admin-field"><label>To date</label><input aria-label="To date" type="date" className="admin-input" value={relocEnd} onChange={e => setRelocEnd(e.target.value)} /></div>
        <button className="admin-btn primary sched-range-btn" disabled={isReadOnlyAdmin} onClick={applyRoomRelocation}><CalendarDays size={15} /> Relocate</button>
      </div>
      {relocFrom.trim() && relocStart && relocEnd && relocEnd >= relocStart && (
        <div className="sched-range-note">{classesInRoom(liveSchedule, flags.classOverrides, relocFrom, relocStart, relocEnd).length} class(es) in {relocFrom.trim()} will move.</div>
      )}
    </section>
  );
}

export function TimeShiftTool({ admin }) {
  const {
    applyBulkTimeShift, isReadOnlyAdmin, liveSchedule, setShiftCourseCode, setShiftFromDate, setShiftMinutes,
    shiftCourseCode, shiftFromDate, shiftMinutes,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-schedule schedule-action-card schedule-time-shift" style={{ gridColumn: "1 / -1" }}>
      <h2><Clock size={20} color="var(--violet)" /> Bulk Course Time-Shift</h2>
      <p className="admin-subtext">Move all sessions of a course forward or backward by N minutes from a given date onwards.</p>
      <div className="admin-field-row sched-range-row">
        <div className="admin-field" style={{ minWidth: 160 }}>
          <label>Course</label>
          <select aria-label="Course" className="admin-input" value={shiftCourseCode} onChange={e => setShiftCourseCode(e.target.value)}>
            <option value="">Pick course…</option>
            {[...new Set(liveSchedule.map(c => c.code))].filter(Boolean).sort().map(code => (
              <option key={code} value={code}>{code}</option>
            ))}
          </select>
        </div>
        <div className="admin-field" style={{ width: 110 }}>
          <label>Shift (±min)</label>
          <input aria-label="Shift (±min)"
            type="number"
            className="admin-input"
            value={shiftMinutes}
            onChange={e => setShiftMinutes(Number(e.target.value))}
            placeholder="±min"
            min={-180}
            max={180}
            step={5}
          />
        </div>
        <div className="admin-field">
          <label>From date</label>
          <input aria-label="From date"
            type="date"
            className="admin-input"
            value={shiftFromDate}
            onChange={e => setShiftFromDate(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="admin-btn primary sched-range-btn"
          disabled={isReadOnlyAdmin || !shiftCourseCode || !shiftMinutes || !shiftFromDate}
          onClick={applyBulkTimeShift}
        >
          <Clock size={15} /> Apply shift
        </button>
      </div>
      {shiftCourseCode && shiftFromDate && (
        <div className="sched-range-note">
          {sessionsToShift(liveSchedule, shiftCourseCode, shiftFromDate).length} session(s) will be shifted by {shiftMinutes > 0 ? `+${shiftMinutes}` : shiftMinutes} minutes.
        </div>
      )}
    </section>
  );
}

export function ConflictsCard({ admin }) {
  const { flags, liveSchedule, scheduleConflicts } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-schedule schedule-conflicts-card" style={{ gridColumn: "1 / -1" }}>
      <h2><AlertTriangle size={20} color="var(--amber-text)" /> Room &amp; Time Conflicts</h2>
      <p className="admin-subtext">Same room booked for different classes at the same date &amp; time in the bundled schedule, plus Exam/BidFlow clashes against active overrides.</p>
      {(() => {
        const examClashes = detectCrossScheduleClashes(liveSchedule, flags.classOverrides);
        if (scheduleConflicts.length === 0 && examClashes.length === 0) {
          return <div className="admin-empty">No conflicts or exam clashes detected.</div>;
        }
        return (
          <div className="sched-conflict-list">
            {scheduleConflicts.map((c, i) => (
              <div key={`room-${i}`} className="sched-conflict-row">
                <span className="sched-conflict-where"><b>{c.room}</b> @ {c.start} · {c.date}</span>
                <span className="sched-conflict-codes">{c.codes.join(" vs ")}</span>
              </div>
            ))}
            {examClashes.map((c, i) => (
              <div key={`exam-${i}`} className="sched-conflict-row">
                <span className="sched-conflict-where"><b>Exam/BidFlow Clash</b> · {c.date} {c.special.startTime}</span>
                <span className="sched-conflict-codes">{c.special.code} vs {c.regular.code} ({c.reason})</span>
              </div>
            ))}
          </div>
        );
      })()}
    </section>
  );
}

export function ClassEditorCard({ admin }) {
  const {
    conflictWarnings, flags, handleAddRoomOverride, isReadOnlyAdmin, roomOverrideClass, roomOverrideDate,
    roomOverrideEnd, roomOverrideRoom, roomOverrideSection, roomOverrideStart, setFlags, setRoomOverrideClass,
    setRoomOverrideDate, setRoomOverrideEnd, setRoomOverrideRoom, setRoomOverrideSection, setRoomOverrideStart,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-schedule schedule-action-card schedule-action-card--editor" style={{ gridColumn: "1 / -1" }}>
      <h2><CalendarDays size={20} color="var(--blue-text)" /> Class Editor</h2>
      <p className="admin-subtext">Globally change the classroom or timings for a specific class on a given date.</p>
      <div className="admin-field-row sched-editor-row" style={{ marginTop: 10 }}>
        <div className="admin-field sched-ed-wide">
          <label>Date</label>
          <input aria-label="Date" type="date" className="admin-input" value={roomOverrideDate} onChange={e => setRoomOverrideDate(e.target.value)} />
        </div>
        <div className="admin-field">
          <label>Class Code</label>
          <input aria-label="Class Code" type="text" placeholder="e.g. BM" className="admin-input" value={roomOverrideClass} onChange={e => setRoomOverrideClass(e.target.value)} />
        </div>
        <div className="admin-field">
          <label>Section</label>
          <select aria-label="Section" className="admin-input" value={roomOverrideSection} onChange={e => setRoomOverrideSection(e.target.value)}>
            <option value="All">All Sections</option>
            <option value="A">Section A</option>
            <option value="B">Section B</option>
          </select>
        </div>
      </div>
      <div className="admin-field-row sched-editor-row">
        <div className="admin-field">
          <label>New Start <span className="admin-optional">(optional)</span></label>
          <input aria-label="New Start" type="time" className="admin-input" value={roomOverrideStart} onChange={e => setRoomOverrideStart(e.target.value)} />
        </div>
        <div className="admin-field">
          <label>New End <span className="admin-optional">(optional)</span></label>
          <input aria-label="New End" type="time" className="admin-input" value={roomOverrideEnd} onChange={e => setRoomOverrideEnd(e.target.value)} />
        </div>
        <div className="admin-field sched-ed-wide">
          <label>New Classroom <span className="admin-optional">(optional)</span></label>
          <input aria-label="New Classroom" type="text" placeholder="e.g. C-104" className="admin-input" value={roomOverrideRoom} onChange={e => setRoomOverrideRoom(e.target.value)} />
        </div>
      </div>
      {conflictWarnings.length > 0 && (
        <div className="admin-conflict-warn" role="alert" style={{ margin: "10px 0 6px", padding: "8px 12px", borderRadius: 8, background: "var(--amber-dim)", color: "var(--amber-text)", fontSize: 12, fontWeight: 600 }}>
          ⚠️ Room conflict: clashes with {conflictWarnings.map(c => `${c.code} (${c.startTime || c.start}–${c.endTime || c.end})`).join(", ")} in room {roomOverrideRoom}
        </div>
      )}
      <div className="sched-editor-actions">
         <button className="admin-btn blue" onClick={handleAddRoomOverride} disabled={isReadOnlyAdmin}><CalendarDays size={15} /> Save Change</button>
         {roomOverrideDate && roomOverrideClass && flags.classOverrides?.[roomOverrideDate]?.[makeOverrideKey(roomOverrideClass, roomOverrideSection)] && (
           <button onClick={() => {
              const overrideKey = makeOverrideKey(roomOverrideClass, roomOverrideSection);
              const next = {...flags.classOverrides};
              next[roomOverrideDate] = { ...next[roomOverrideDate] };
              delete next[roomOverrideDate][overrideKey];
              if (Object.keys(next[roomOverrideDate]).length === 0) delete next[roomOverrideDate];
              setFlags({...flags, classOverrides: next});
              setRoomOverrideClass("");
              setRoomOverrideRoom("");
              setRoomOverrideStart("");
              setRoomOverrideEnd("");
              setRoomOverrideSection("All");
           }} className="admin-btn outline" style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>Remove Override</button>
         )}
      </div>
    </section>
  );
}

export function BulkOverrideTools({ admin }) {
  const {
    admin_id, bulkCsv, cancelVisibility, copySourceDate, copyTargetDate, csvPreview, flags, isReadOnlyAdmin,
    previewCsvImport, setBulkCsv, setCancelVisibility, setCopySourceDate, setCopyTargetDate, setCsvPreview,
    setFlags,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-schedule schedule-bulk-tools" style={{ gridColumn: "1 / -1" }}>
       <div>
          <h2><CalendarDays size={20} color="var(--violet)" /> Copy Overrides</h2>
          <p className="admin-subtext">Duplicate all overrides (cancellations/rooms) from one day to another.</p>
          <div className="admin-field-row sched-editor-row" style={{ marginTop: 12 }}>
             <div className="admin-field">
                <label>Source Date</label>
                <input aria-label="Source Date" type="date" className="admin-input" value={copySourceDate} onChange={e => setCopySourceDate(e.target.value)} />
             </div>
             <div className="admin-field">
                <label>Target Date</label>
                <input aria-label="Target Date" type="date" className="admin-input" value={copyTargetDate} onChange={e => setCopyTargetDate(e.target.value)} />
             </div>
          </div>
          <button className="admin-btn outline sched-bulk-btn" disabled={isReadOnlyAdmin} onClick={() => {
             if(!copySourceDate || !copyTargetDate) return alert("Select both dates.");
             if(!flags.classOverrides?.[copySourceDate]) return alert("No overrides found on source date.");
             if(!window.confirm(`Copy all overrides from ${copySourceDate} to ${copyTargetDate}?`)) return;
             
             const next = {...flags.classOverrides};
             next[copyTargetDate] = JSON.parse(JSON.stringify(next[copySourceDate]));
             setFlags({...flags, classOverrides: next});
             setCopySourceDate(""); setCopyTargetDate("");
          }} >Copy to Target Date</button>
       </div>
       <div>
          <h2><FileText size={20} color="var(--blue-text)" /> Bulk CSV Importer</h2>
          <p className="admin-subtext">Format: Date,Code,Section,Room,Start,End,Cancel(true/false)</p>
          <CancellationVisibilitySelect value={cancelVisibility} onChange={setCancelVisibility} />
          <textarea className="admin-textarea sched-csv-input" value={bulkCsv} onChange={e => setBulkCsv(e.target.value)} placeholder="2026-07-20,BM,A,C-104,10:00,11:30,false&#10;2026-07-21,QM,B,,,,true" rows={4} aria-label="Bulk override CSV"></textarea>
          <div className="sched-bulk-actions">
          <button className="admin-btn outline" disabled={isReadOnlyAdmin} onClick={() => {
             if (!bulkCsv.trim()) return;
             try {
                const next = {...flags.classOverrides};
                const lines = bulkCsv.trim().split("\n");
                let count = 0;
                for (const line of lines) {
                   const [date, code, section, room, start, end, cancelStr] = line.split(",").map(s => s?.trim());
                   if (!date || !code || !section) continue;
                   next[date] = { ...(next[date] || {}) };
                   const sectionKey = section === "All" || section === "Single" ? code : `${code}_${section}`;
                   
                   if (cancelStr?.toLowerCase() === "true") {
                      next[date][sectionKey] = { ...cancelOverride(next[date][sectionKey] || {}, cancelVisibility), modifiedAt: new Date().toISOString(), modifiedBy: admin_id };
                   } else {
                      next[date][sectionKey] = {
                         ...(room && { room }),
                         ...(start && { start }),
                         ...(end && { end }),
                         modifiedAt: new Date().toISOString(),
                         modifiedBy: admin_id
                      };
                   }
                   count++;
                }
                setFlags({...flags, classOverrides: next});
                setBulkCsv(""); setCsvPreview(null);
                alert(`Imported ${count} overrides successfully.`);
             } catch (e) {
                alert("Invalid CSV format. " + e.message);
             }
          }}>Import CSV</button>
          <button className="admin-btn outline" onClick={previewCsvImport}>Preview (dry run)</button>
          </div>
          {csvPreview && (
             <div className="sched-csv-preview">
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  {csvPreview.valid} valid row(s)
                  {csvPreview.invalid.length > 0 && <span style={{ color: "var(--danger)" }}> · {csvPreview.invalid.length} invalid (line {csvPreview.invalid.join(", ")})</span>}
                </div>
                {csvPreview.sample.map((s, i) => <div key={i} style={{ color: "var(--muted)", fontFamily: "var(--mono)" }}>{s}</div>)}
                {csvPreview.valid > csvPreview.sample.length && <div style={{ color: "var(--muted)" }}>…and {csvPreview.valid - csvPreview.sample.length} more</div>}
             </div>
          )}
       </div>
    </section>
  );
}

export function ActiveOverrides({ admin }) {
  const {
    admin_id, allUsers, flags, isReadOnlyAdmin, liveSchedule, ovrEditKey, ovrEditValues, ovrFilterType,
    ovrSearch, purgeStaleOverrides, removeWithUndo, setFlags, setOvrEditKey, setOvrEditValues, setOvrFilterType,
    setOvrSearch, staleOverrideDates, updateCancellationVisibility,
  } = admin;
  return (
    flags.classOverrides && Object.keys(flags.classOverrides).length > 0 && (
      <section className="admin-card admin-span-all admin-g-schedule" style={{ gridColumn: "1 / -1" }}>
        <h2><Pencil size={20} color="var(--blue-text)" /> Active Class Overrides</h2>
    
        {/* Summary metrics */}
        {(() => {
          let nCancelled = 0, nRoom = 0, nTime = 0, nExam = 0, nEvent = 0, nPlacement = 0, nCustom = 0;
          Object.values(flags.classOverrides).forEach(day => Object.values(day).forEach(ovr => {
            if (ovr.type === "cancelled") nCancelled++;
            else if (ovr.type === "exam") nExam++;
            else if (ovr.type === "event") nEvent++;
            else if (ovr.type === "placement") nPlacement++;
            else if (ovr.type === "class") nCustom++;
            else { if (ovr.room) nRoom++; if (ovr.start || ovr.end) nTime++; }
          }));
          const total = nCancelled + nRoom + nTime + nExam + nEvent + nPlacement + nCustom;
          return (
            <div className="aco-filters">
              {[
                { label: `${total} Total`, color: "var(--text)", bg: "var(--bg)", filter: "all" },
                { label: `${nCancelled} Cancelled`, color: "var(--danger)", bg: "rgba(231,76,60,0.06)", filter: "cancelled" },
                { label: `${nRoom} Room`, color: "var(--blue-text)", bg: "rgba(59,130,246,0.06)", filter: "room" },
                { label: `${nTime} Time`, color: "var(--amber-text)", bg: "rgba(245,158,11,0.06)", filter: "time" },
                { label: `${nExam} Exam`, color: "var(--violet)", bg: "rgba(109,91,208,0.08)", filter: "exam" },
                { label: `${nEvent} Event`, color: "var(--live, #10B981)", bg: "rgba(16,185,129,0.08)", filter: "event" },
                { label: `${nPlacement} Placement`, color: "#2563EB", bg: "rgba(37,99,235,0.08)", filter: "placement" },
                { label: `${nCustom} Custom`, color: "var(--live-text)", bg: "rgba(31,169,113,0.06)", filter: "custom" },
              ].map(chip => (
                <button key={chip.filter} onClick={() => setOvrFilterType(chip.filter)} className="aco-chip" aria-pressed={ovrFilterType === chip.filter}
                  style={{ borderColor: ovrFilterType === chip.filter ? chip.color : "var(--border)", background: ovrFilterType === chip.filter ? chip.bg : "transparent", color: ovrFilterType === chip.filter ? chip.color : "var(--muted)" }}>
                  {chip.label}
                </button>
              ))}
              <input type="text" placeholder="Search code or room…" value={ovrSearch} onChange={e => setOvrSearch(e.target.value)} aria-label="Search overrides"
                className="admin-input aco-search" />
            </div>
          );
        })()}
    
        {/* Stale overrides alert */}
        {staleOverrideDates.length > 0 && (
          <div className="aco-stale">
            <span><AlertTriangle size={15} color="var(--amber-text)" style={{ verticalAlign: "middle", marginRight: 6 }} />{staleOverrideDates.length} override date(s) are in the past — students still download them.</span>
            <button className="admin-btn outline" disabled={isReadOnlyAdmin} onClick={purgeStaleOverrides} style={{ borderColor: "var(--amber)", color: "var(--amber-text)" }}><Trash2 size={14} /> Purge expired</button>
          </div>
        )}
    
        {/* Override rows */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {Object.entries(flags.classOverrides).flatMap(([date, classes]) =>
            Object.entries(classes).map(([code, override]) => {
              const isCancelled = override.type === "cancelled";
              const isExam = override.type === "exam";
              const isEvent = override.type === "event";
              const isPlacement = override.type === "placement";
              const isCustom = override.type === "class";
              const hasRoom = !!override.room;
              const hasTime = !!override.start || !!override.end;
              const parsedKey = parseOverrideKey(code);
              const { ident: keyIdent, section: keySection, start: keyStart } = parsedKey;
              const displayBase = keyIdent || "⚠ legacy";
              const displayCode = `${keySection !== "All" ? `${displayBase} (Sec ${keySection})` : displayBase}${keyStart ? ` · ${keyStart} session` : ""}`;
              // Legacy whole-day key that now spans several same-day sessions —
              // it edits all of them at once; re-edit per session to split it.
              const sessionsCovered = keyStart ? 1 : liveSchedule.filter(c => c.date === date && classMatchesKey(c, parsedKey)).length;
              const rowKey = `${date}::${code}`;
              const isEditing = ovrEditKey === rowKey;
    
              // Filter logic
              const matchesType = ovrFilterType === "all"
                || (ovrFilterType === "cancelled" && isCancelled)
                || (ovrFilterType === "exam" && isExam)
                || (ovrFilterType === "event" && isEvent)
                || (ovrFilterType === "placement" && isPlacement)
                || (ovrFilterType === "custom" && isCustom)
                || (ovrFilterType === "room" && hasRoom && !isCancelled && !isExam && !isEvent)
                || (ovrFilterType === "time" && hasTime && !isCancelled && !isExam && !isEvent);
              const matchesSearch = !ovrSearch || displayCode.toLowerCase().includes(ovrSearch.toLowerCase()) || (override.room || "").toLowerCase().includes(ovrSearch.toLowerCase());
              if (!matchesType || !matchesSearch) return null;
    
              // Type badge
              const typeBadge = isCancelled ? { label: "CANCELLED", color: "var(--danger)", bg: "rgba(231,76,60,0.10)" }
                : isEvent ? { label: "EVENT", Icon: CelebrationIcon, color: "var(--live, #10B981)", bg: "rgba(16,185,129,0.14)" }
                : isPlacement ? { label: "PLACEMENT", Icon: PlacementIcon, color: "#2563EB", bg: "rgba(37,99,235,0.14)" }
                : isExam ? { label: "EXAM", Icon: ExamIcon, color: "var(--violet)", bg: "rgba(109,91,208,0.10)" }
                : isCustom ? { label: "CUSTOM CLASS", color: "var(--live-text)", bg: "rgba(31,169,113,0.10)" }
                : hasRoom && hasTime ? { label: `ROOM+TIME`, color: "var(--amber-text)", bg: "rgba(245,158,11,0.10)" }
                : hasRoom ? { label: `ROOM: ${override.room}`, color: "var(--blue-text)", bg: "rgba(59,130,246,0.10)" }
                : { label: `TIME: ${override.start || "?"}–${override.end || "?"}`, color: "var(--amber-text)", bg: "rgba(245,158,11,0.10)" };
    
              return (
                <div key={rowKey} className={`aco-row${isEditing ? " is-editing" : ""}`}>
                  {/* Main row */}
                  <div className="aco-row-main">
                    {/* Type badge */}
                    <span className="aco-badge" style={{ background: typeBadge.bg, color: typeBadge.color }}>{typeBadge.Icon && <typeBadge.Icon size={11} />}{typeBadge.label}</span>
                    {/* Info */}
                    <div className="aco-info">
                      <div className="aco-title">
                        {new Date(date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })} — {displayCode}
                      </div>
                      {sessionsCovered > 1 && (
                        <div className="aco-meta" style={{ color: "var(--amber-text)" }}>
                          <AlertTriangle size={11} style={{ verticalAlign: "-1px", marginRight: 4 }} />Applies to all {sessionsCovered} sessions this day — delete and re-edit each session to split
                        </div>
                      )}
                      {override.modifiedAt && (
                        <div className="aco-meta">
                          Modified {new Date(override.modifiedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                          {override.modifiedBy ? ` · ${allUsers.find(u => u.user_id === override.modifiedBy)?.name || "admin"}` : ""}
                        </div>
                      )}
                    </div>
                    {/* Actions */}
                    <div className="aco-actions">
                      {isCancelled && <CancellationVisibilitySelect value={cancellationVisibility(override)} onChange={value => updateCancellationVisibility(date, code, override, value)} />}
                      {isCancelled && (
                        <button title="Restore class" disabled={isReadOnlyAdmin} onClick={() => {
                          const prev = flags.classOverrides;
                          const next = { ...flags.classOverrides };
                          const forDate = { ...next[date] };
                          const restored = restoreCancelledOverride(forDate[code]);
                          if (restored) forDate[code] = restored; else delete forDate[code];
                          if (Object.keys(forDate).length === 0) delete next[date]; else next[date] = forDate;
                          setFlags({ ...flags, classOverrides: next });
                          removeWithUndo(`Override removed — ${displayCode}`, () => setFlags(f => ({ ...f, classOverrides: prev })));
                        }} className="aco-btn" style={{ borderColor: "var(--live)", color: "var(--live-text)" }}>
                          <RefreshCw size={12} /> Restore
                        </button>
                      )}
                      {!isCancelled && (
                        <button title="Edit inline" disabled={isReadOnlyAdmin} onClick={() => {
                          if (isEditing) { setOvrEditKey(null); return; }
                          setOvrEditKey(rowKey);
                          setOvrEditValues({ room: override.room || "", start: override.start || "", end: override.end || "" });
                        }} className="aco-btn" style={{ borderColor: isEditing ? "var(--blue)" : "var(--border)", color: isEditing ? "var(--blue)" : "var(--muted)" }}>
                          <Pencil size={12} /> {isEditing ? "Close" : "Edit"}
                        </button>
                      )}
                      <button title="Delete override" disabled={isReadOnlyAdmin} onClick={() => {
                        const prev = flags.classOverrides;
                        const next = { ...prev };
                        next[date] = { ...next[date] };
                        delete next[date][code];
                        if (Object.keys(next[date]).length === 0) delete next[date];
                        setFlags({ ...flags, classOverrides: next });
                        removeWithUndo(`Override removed — ${displayCode}`, () => setFlags(f => ({ ...f, classOverrides: prev })));
                        if (isEditing) setOvrEditKey(null);
                      }} className="aco-del" aria-label="Delete override">
                        <Trash2 size={15} color="var(--danger)" />
                      </button>
                    </div>
                  </div>
                  {/* Inline edit form */}
                  {isEditing && (
                    <div className="aco-edit">
                      <div className="admin-field aco-edit-field aco-edit-field--wide">
                        <label>Room</label>
                        <input aria-label="Room" type="text" placeholder="e.g. C-104" className="admin-input" value={ovrEditValues.room} onChange={e => setOvrEditValues(v => ({ ...v, room: e.target.value }))} />
                      </div>
                      <div className="admin-field aco-edit-field">
                        <label>New Start</label>
                        <input aria-label="New Start" type="time" className="admin-input" value={ovrEditValues.start} onChange={e => setOvrEditValues(v => ({ ...v, start: e.target.value }))} />
                      </div>
                      <div className="admin-field aco-edit-field">
                        <label>New End</label>
                        <input aria-label="New End" type="time" className="admin-input" value={ovrEditValues.end} onChange={e => setOvrEditValues(v => ({ ...v, end: e.target.value }))} />
                      </div>
                      <button className="admin-btn primary aco-edit-btn"
                        onClick={() => {
                          if (!ovrEditValues.room && !ovrEditValues.start && !ovrEditValues.end) return alert("Enter at least one change.");
                          const next = { ...flags.classOverrides };
                          next[date] = { ...next[date] };
                          const existing = next[date][code] || {};
                          const changes = { ...existing };
                          if (ovrEditValues.room) changes.room = ovrEditValues.room;
                          if (ovrEditValues.start) changes.start = ovrEditValues.start;
                          if (ovrEditValues.end) changes.end = ovrEditValues.end;
                          changes.modifiedAt = new Date().toISOString();
                          changes.modifiedBy = admin_id;
                          next[date][code] = changes;
                          setFlags({ ...flags, classOverrides: next });
                          logAdminAction(admin_id, "inline_edit_override", { date, class: code, changes: ovrEditValues });
                          setOvrEditKey(null);
                        }}>
                        <Check size={14} /> Save Changes
                      </button>
                      <button className="admin-btn outline aco-edit-btn" onClick={() => setOvrEditKey(null)}>Cancel</button>
                    </div>
                  )}
                </div>
              );
            }).filter(Boolean)
          )}
        </div>
      </section>
    )
  );
}

export function ClassEditorWindow({ admin }) {
  const {
    admin_id, allUsers, flags, liveEditorDialogRef, liveEditorModal, liveSchedule, modalCancelVisibility,
    modalCode, modalEnd, modalIsNew, modalName, modalNewType, modalRoom, modalSection, modalStart, setFlags,
    setLiveEditorModal, setModalCancelVisibility, setModalCode, setModalEnd, setModalName, setModalNewType,
    setModalRoom, setModalSection, setModalStart,
  } = admin;
  return (
    liveEditorModal && (
      <>
        <div className="notif-backdrop" onClick={() => setLiveEditorModal(null)} style={{ zIndex: 10000 }} />
        <div ref={liveEditorDialogRef} {...dialogProps(null, { labelledBy: "admin-live-editor-title" })} className="admin-mobile-dialog" style={{ position: "fixed", top: "50%", left: "50%", transform: "translate(-50%, -50%)", background: "var(--card)", padding: 24, borderRadius: 16, width: "90%", maxWidth: 400, maxHeight: "85vh", overflowY: "auto", zIndex: 10001, border: "1px solid var(--border)", boxShadow: "0 10px 40px rgba(0,0,0,0.2)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h2 id="admin-live-editor-title" style={{ margin: 0, fontSize: 18, display: "flex", gap: 8, alignItems: "center" }}><CalendarDays size={18} color="var(--blue-text)" /> Edit Class</h2>
            <button type="button" aria-label="Close" onClick={() => setLiveEditorModal(null)} style={{ background: "transparent", border: "none", color: "var(--muted)", cursor: "pointer" }}><XCircle size={18} /></button>
          </div>
    
          <div style={{ marginBottom: 16 }}>
            {modalIsNew ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="admin-field">
                  <label>Course Code</label>
                  <input aria-label="Course Code" type="text" className="admin-input" value={modalCode} onChange={e => setModalCode(e.target.value)} placeholder="e.g. WAI" />
                </div>
                <div className="admin-field">
                  <label>Title</label>
                  <input aria-label="Title" type="text" className="admin-input" value={modalName} onChange={e => setModalName(e.target.value)} placeholder="e.g. WAI End Term" />
                </div>
                <div className="admin-field">
                  <label>Type</label>
                  <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                    {[["class", "Class"], ["exam", "Exam", ExamIcon], ["event", "Celebration Event", CelebrationIcon], ["placement", "Placement", PlacementIcon]].map(([val, label, TypeIcon]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setModalNewType(val)}
                        style={{
                          flex: 1,
                          padding: "8px 0",
                          borderRadius: 8,
                          border: `2px solid ${modalNewType === val ? "var(--blue)" : "var(--border)"}`,
                          background: modalNewType === val ? "color-mix(in srgb, var(--blue) 12%, transparent)" : "var(--bg)",
                          color: modalNewType === val ? "var(--blue)" : "var(--muted)",
                          fontWeight: modalNewType === val ? 700 : 500,
                          fontSize: 13,
                          cursor: "pointer",
                          transition: "all 0.15s",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                        }}
                      >
                        {TypeIcon && <TypeIcon size={15} />}{label}
                      </button>
                    ))}
                  </div>
                  <span style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4, display: "block" }}>Exams don't count toward attendance or “sessions left”.</span>
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                  <div style={{ fontWeight: 700, color: "var(--text)" }}>{liveEditorModal.code ? `${liveEditorModal.code} — ` : "— "}{liveEditorModal.name || "Class"}</div>
                  {(() => {
                    const ident = classIdent(liveEditorModal);
                    const overrideKey = editOverrideKey(liveEditorModal, modalSection, ident);
                    const existing = flags.classOverrides?.[liveEditorModal.date]?.[overrideKey];
                    const isEv = existing?.type === "event" || (!existing?.type && liveEditorModal.type === "event");
                    const isPl = existing?.type === "placement" || (!existing?.type && liveEditorModal.type === "placement");
                    if (isPl) {
                      return (
                        <span style={{
                          fontSize: 11,
                          fontWeight: 800,
                          background: "linear-gradient(135deg, #2563EB, #1D4ED8)",
                          color: "#fff",
                          padding: "2px 8px",
                          borderRadius: 6,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          boxShadow: "0 1px 6px rgba(37, 99, 235, 0.3)"
                        }}>
                          <PlacementIcon size={13} /> Placement
                        </span>
                      );
                    }
                    if (!isEv) return null;
                    return (
                      <span style={{
                        fontSize: 11,
                        fontWeight: 800,
                        background: "linear-gradient(135deg, #10B981, #059669)",
                        color: "#fff",
                        padding: "2px 8px",
                        borderRadius: 6,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        boxShadow: "0 1px 6px rgba(16, 185, 129, 0.3)"
                      }}>
                        <PartyPopper size={12} /> Celebration
                      </span>
                    );
                  })()}
                </div>
                <div style={{ color: "var(--muted)", fontSize: 13 }}>{liveEditorModal.date} | {liveEditorModal.start} – {liveEditorModal.end} | Section {liveEditorModal.section}</div>
                <div className="admin-field" style={{ marginTop: 12 }}>
                  <label>Class Name</label>
                  <input aria-label="Class Name" type="text" className="admin-input" value={modalName} onChange={e => setModalName(e.target.value)} placeholder="e.g. Teachers Day" />
                </div>
              </>
            )}
          </div>
    
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Section selector — pill buttons */}
            <div className="admin-field">
              <label>Apply to Section</label>
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                {[["A", "Section A"], ["B", "Section B"], ["All", "Both"]].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setModalSection(val)}
                    style={{
                      flex: 1,
                      padding: "8px 0",
                      borderRadius: 8,
                      border: `2px solid ${modalSection === val ? "var(--blue)" : "var(--border)"}`,
                      background: modalSection === val ? "color-mix(in srgb, var(--blue) 12%, transparent)" : "var(--bg)",
                      color: modalSection === val ? "var(--blue)" : "var(--muted)",
                      fontWeight: modalSection === val ? 700 : 500,
                      fontSize: 13,
                      cursor: "pointer",
                      transition: "all 0.15s",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
    
            {/* Cancel button */}
            <CancellationVisibilitySelect value={modalCancelVisibility} onChange={setModalCancelVisibility} />
            <button type="button" onClick={() => {
              const ident = classIdent(liveEditorModal);
              const overrideKey = editOverrideKey(liveEditorModal, modalSection, ident);
              const nextOverrides = { ...(flags.classOverrides || {}) };
              nextOverrides[liveEditorModal.date] = { ...(nextOverrides[liveEditorModal.date] || {}) };
              // "All Sections" must supersede any per-section override, otherwise the
              // section-specific key shadows the bare-code key in the reader/preview.
              if (modalSection === "All") {
                delete nextOverrides[liveEditorModal.date][`${ident}_A`];
                delete nextOverrides[liveEditorModal.date][`${ident}_B`];
              }
              const existing = lookupOverride(flags.classOverrides?.[liveEditorModal.date], liveEditorModal) || {};
              nextOverrides[liveEditorModal.date][overrideKey] = { ...cancelOverride(existing, modalCancelVisibility), modifiedAt: new Date().toISOString(), modifiedBy: admin_id };
              setFlags({ ...flags, classOverrides: nextOverrides });
              logAdminAction(admin_id, "cancel_class", { date: liveEditorModal.date, class: overrideKey });
              setLiveEditorModal(null);
            }} className="admin-btn outline" style={{ color: "var(--danger)", borderColor: "var(--danger)" }}>
              <CancelClassIcon size={17} /> {modalCancelVisibility === "hide" ? "Cancel & Hide Class" : "Cancel & Show Class"}
            </button>
    
            {/* Mark as Exam toggle */}
            {(() => {
              const ident = classIdent(liveEditorModal);
              const overrideKey = editOverrideKey(liveEditorModal, modalSection, ident);
              const existing = flags.classOverrides?.[liveEditorModal.date]?.[overrideKey];
              const isExamOverride = existing?.type === "exam";
              return (
                <button type="button" onClick={() => {
                  const nextOverrides = { ...(flags.classOverrides || {}) };
                  nextOverrides[liveEditorModal.date] = { ...(nextOverrides[liveEditorModal.date] || {}) };
                  if (isExamOverride) {
                    // Remove only the exam type flag, keep other overrides intact
                    const rest = { ...existing };
                    delete rest.type;
                    if (Object.keys(rest).length === 0) {
                      delete nextOverrides[liveEditorModal.date][overrideKey];
                      if (Object.keys(nextOverrides[liveEditorModal.date]).length === 0) delete nextOverrides[liveEditorModal.date];
                    } else {
                      nextOverrides[liveEditorModal.date][overrideKey] = rest;
                    }
                    logAdminAction(admin_id, "clear_exam_flag", { date: liveEditorModal.date, class: overrideKey });
                  } else {
                    // "All Sections" must supersede any per-section override.
                    if (modalSection === "All") {
                      delete nextOverrides[liveEditorModal.date][`${ident}_A`];
                      delete nextOverrides[liveEditorModal.date][`${ident}_B`];
                    }
                    nextOverrides[liveEditorModal.date][overrideKey] = { ...existing, type: "exam" };
                    logAdminAction(admin_id, "mark_as_exam", { date: liveEditorModal.date, class: overrideKey });
                  }
                  setFlags({ ...flags, classOverrides: nextOverrides });
                  setLiveEditorModal(null);
                }} className="admin-btn outline" style={{ color: isExamOverride ? "var(--warning)" : "var(--violet)", borderColor: isExamOverride ? "var(--warning)" : "var(--violet)" }}>
                  <ExamIcon size={17} /> {isExamOverride ? "Remove Exam Flag" : "Mark as Exam"}
                </button>
              );
            })()}
    
            {/* Mark as Event (Celebration) toggle */}
            {(() => {
              const ident = classIdent(liveEditorModal);
              const overrideKey = editOverrideKey(liveEditorModal, modalSection, ident);
              const existing = flags.classOverrides?.[liveEditorModal.date]?.[overrideKey];
              const isEventOverride = existing?.type === "event" || (!existing?.type && liveEditorModal.type === "event");
              return (
                <button type="button" onClick={() => {
                  const nextOverrides = { ...(flags.classOverrides || {}) };
                  nextOverrides[liveEditorModal.date] = { ...(nextOverrides[liveEditorModal.date] || {}) };
                  if (isEventOverride) {
                    // Remove only the event type flag, keep other overrides intact
                    const rest = { ...existing };
                    delete rest.type;
                    if (Object.keys(rest).length === 0) {
                      delete nextOverrides[liveEditorModal.date][overrideKey];
                      if (Object.keys(nextOverrides[liveEditorModal.date]).length === 0) delete nextOverrides[liveEditorModal.date];
                    } else {
                      nextOverrides[liveEditorModal.date][overrideKey] = rest;
                    }
                    logAdminAction(admin_id, "clear_event_flag", { date: liveEditorModal.date, class: overrideKey });
                  } else {
                    // "All Sections" must supersede any per-section override.
                    if (modalSection === "All") {
                      delete nextOverrides[liveEditorModal.date][`${ident}_A`];
                      delete nextOverrides[liveEditorModal.date][`${ident}_B`];
                    }
                    nextOverrides[liveEditorModal.date][overrideKey] = { ...existing, type: "event" };
                    logAdminAction(admin_id, "mark_as_event", { date: liveEditorModal.date, class: overrideKey });
                  }
                  setFlags({ ...flags, classOverrides: nextOverrides });
                  setLiveEditorModal(null);
                }} className={`admin-btn ${isEventOverride ? "" : "outline"}`} style={{
                  color: isEventOverride ? "#fff" : "var(--live, #10B981)",
                  borderColor: "var(--live, #10B981)",
                  background: isEventOverride ? "linear-gradient(135deg, #10B981, #059669)" : "rgba(16, 185, 129, 0.07)",
                  boxShadow: isEventOverride ? "0 2px 10px rgba(16, 185, 129, 0.35)" : "none",
                  fontWeight: isEventOverride ? 700 : 600,
                }}>
                  <CelebrationIcon size={17} /> {isEventOverride ? "Remove Celebration Flag" : "Mark as Event (Celebration)"}
                </button>
              );
            })()}
    
            {/* Mark as Placement toggle */}
            {(() => {
              const ident = classIdent(liveEditorModal);
              const overrideKey = editOverrideKey(liveEditorModal, modalSection, ident);
              const existing = flags.classOverrides?.[liveEditorModal.date]?.[overrideKey];
              const isPlacementOverride = existing?.type === "placement" || (!existing?.type && liveEditorModal.type === "placement");
              return (
                <button type="button" onClick={() => {
                  const nextOverrides = { ...(flags.classOverrides || {}) };
                  nextOverrides[liveEditorModal.date] = { ...(nextOverrides[liveEditorModal.date] || {}) };
                  if (isPlacementOverride) {
                    // Remove only the placement type flag, keep other overrides intact
                    const rest = { ...existing };
                    delete rest.type;
                    if (Object.keys(rest).length === 0) {
                      delete nextOverrides[liveEditorModal.date][overrideKey];
                      if (Object.keys(nextOverrides[liveEditorModal.date]).length === 0) delete nextOverrides[liveEditorModal.date];
                    } else {
                      nextOverrides[liveEditorModal.date][overrideKey] = rest;
                    }
                    logAdminAction(admin_id, "clear_placement_flag", { date: liveEditorModal.date, class: overrideKey });
                  } else {
                    // "All Sections" must supersede any per-section override.
                    if (modalSection === "All") {
                      delete nextOverrides[liveEditorModal.date][`${ident}_A`];
                      delete nextOverrides[liveEditorModal.date][`${ident}_B`];
                    }
                    nextOverrides[liveEditorModal.date][overrideKey] = { ...existing, type: "placement" };
                    logAdminAction(admin_id, "mark_as_placement", { date: liveEditorModal.date, class: overrideKey });
                  }
                  setFlags({ ...flags, classOverrides: nextOverrides });
                  setLiveEditorModal(null);
                }} className={`admin-btn ${isPlacementOverride ? "" : "outline"}`} style={{
                  color: isPlacementOverride ? "#fff" : "#2563EB",
                  borderColor: "#2563EB",
                  background: isPlacementOverride ? "linear-gradient(135deg, #2563EB, #1D4ED8)" : "rgba(37, 99, 235, 0.07)",
                  boxShadow: isPlacementOverride ? "0 2px 10px rgba(37, 99, 235, 0.35)" : "none",
                  fontWeight: isPlacementOverride ? 700 : 600,
                }}>
                  <PlacementIcon size={17} /> {isPlacementOverride ? "Remove Placement Flag" : "Mark as Placement"}
                </button>
              );
            })()}
    
            {/* Time range */}
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <div className="admin-field" style={{ flex: 1 }}>
                <label>New Start</label>
                <input aria-label="New Start" type="time" className="admin-input" value={modalStart} onChange={e => setModalStart(e.target.value)} />
              </div>
              <span style={{ color: "var(--muted)", marginTop: 22 }}>–</span>
              <div className="admin-field" style={{ flex: 1 }}>
                <label>New End</label>
                <input aria-label="New End" type="time" className="admin-input" value={modalEnd} onChange={e => setModalEnd(e.target.value)} />
              </div>
            </div>
    
            {/* Room + Save */}
            <ScheduleChangePreview title="Proposed class edit" preview={previewScheduleChange({ classes: liveSchedule, users: allUsers, date: liveEditorModal.date, code: modalIsNew ? modalCode.trim() : classIdent(liveEditorModal), section: modalSection, original: modalIsNew ? null : liveEditorModal, proposed: { name: modalName || liveEditorModal.name, room: modalRoom || liveEditorModal.room, start: modalStart || liveEditorModal.start, end: modalEnd || liveEditorModal.end, type: modalIsNew ? modalNewType : liveEditorModal.type } })} />
            <div className="admin-field">
              <label>New Room</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input type="text" placeholder="e.g. C-104" className="admin-input" style={{ flex: 1 }} value={modalRoom} onChange={e => setModalRoom(e.target.value)} />
                <button type="button" onClick={() => {
                  // New classes use the typed code; existing rows use their
                  // identity (code, or name for code-less exam entries).
                  const codeToUse = modalIsNew ? modalCode : classIdent(liveEditorModal);
                  if (modalIsNew && !codeToUse) return alert("Course Code is required.");
                  else {
                    const originalSection = liveEditorModal.section === "Single" ? "All" : (liveEditorModal.section || "All");
                    const sectionChanged = modalSection !== originalSection;
                    const nameChanged = modalName !== (liveEditorModal.name || "");
                    if (!modalRoom && !modalStart && !modalEnd && !sectionChanged && !nameChanged) return alert("Enter at least one change (name, section, room, start, or end time).");
                  }
                  const overrideKey = modalIsNew ? makeOverrideKey(codeToUse, modalSection) : editOverrideKey(liveEditorModal, modalSection, codeToUse);
                  const nextOverrides = { ...(flags.classOverrides || {}) };
                  nextOverrides[liveEditorModal.date] = { ...(nextOverrides[liveEditorModal.date] || {}) };
                  // "All Sections" must supersede any per-section override, otherwise the
                  // section-specific key shadows the bare-code key in the reader/preview.
                  if (modalSection === "All" && !modalIsNew) {
                    delete nextOverrides[liveEditorModal.date][`${codeToUse}_A`];
                    delete nextOverrides[liveEditorModal.date][`${codeToUse}_B`];
                  }
                  const existing = nextOverrides[liveEditorModal.date][overrideKey] || {};
                  const changes = { ...existing };
                  if (modalRoom)  changes.room  = modalRoom;
                  if (modalStart) changes.start = modalStart;
                  if (modalEnd)   changes.end   = modalEnd;
                  if (modalIsNew) {
                    changes.name = modalName;
                    changes.type = modalNewType; // set at creation; still toggleable later
                  } else if (modalName !== (liveEditorModal.name || "")) {
                    // renaming an existing class (e.g. a custom entry titled "Custom Class")
                    changes.name = modalName;
                  }
                  changes.modifiedAt = new Date().toISOString();
                  changes.modifiedBy = admin_id;
                  nextOverrides[liveEditorModal.date][overrideKey] = changes;
                  setFlags({ ...flags, classOverrides: nextOverrides });
                  logAdminAction(admin_id, "edit_class", { date: liveEditorModal.date, class: overrideKey, room: modalRoom, start: modalStart, end: modalEnd, name: modalName });
                  setLiveEditorModal(null);
                }} className="admin-btn primary">Save</button>
              </div>
            </div>
    
            {/* Remove existing override */}
            {lookupOverride(flags.classOverrides?.[liveEditorModal.date], liveEditorModal) && (
              <button type="button" onClick={() => {
                const ident = classIdent(liveEditorModal);
                const nextOverrides = { ...(flags.classOverrides || {}) };
                nextOverrides[liveEditorModal.date] = { ...nextOverrides[liveEditorModal.date] };
                delete nextOverrides[liveEditorModal.date][ident];
                delete nextOverrides[liveEditorModal.date][`${ident}_${liveEditorModal.section}`];
                delete nextOverrides[liveEditorModal.date][classOverrideKey(liveEditorModal)];
                if (liveEditorModal.start) delete nextOverrides[liveEditorModal.date][`${ident}@${liveEditorModal.start}`];
                if (Object.keys(nextOverrides[liveEditorModal.date]).length === 0) delete nextOverrides[liveEditorModal.date];
                setFlags({ ...flags, classOverrides: nextOverrides });
                logAdminAction(admin_id, "clear_override", { date: liveEditorModal.date, class: ident });
                setLiveEditorModal(null);
              }} className="admin-btn outline" style={{ marginTop: 4 }}>
                <Trash2 size={16} /> Remove Override
              </button>
            )}
          </div>
        </div>
      </>
    )
  );
}
