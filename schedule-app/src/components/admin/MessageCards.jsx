// Messages: banners, push, flash toasts and their queues.
// `admin` is the shared state and actions from useAdminWorkspace.
import {
  Users, Megaphone, Save, Trash2, Check, RefreshCw, AlertTriangle, Clock, X, BellRing, Sparkles, Pencil, Copy,
  ChevronRight,
} from 'lucide-react';
import { dialogProps } from '../../hooks/useDialog.js';
import { LEGEND } from '../../data/schedule.js';
import snapshotMeta from '../../data/snapshot-meta.json';
import { ymd } from '../../lib/datetime.js';
import PushPreview from '../PushPreview.jsx';
import { pushImage } from '../../../supabase/functions/_shared/pushPresentation.ts';
import { BANNER_ICON_CHOICES, FLASH_SECTIONS } from './adminShared.js';
import {
  AdminActionBadge, BroadcastAudienceBuilder, FeedbackFlashScheduler, PushDeliveryDiagnostics, SocialFlashPreviewIcon,
} from './adminParts.jsx';

export function BroadcastDeck({ admin }) {
  const { broadcastOverview, fetchDashboardData, openBcast, selectBroadcastChannel, statsLoading } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-broadcast broadcast-command-deck" style={{ gridColumn: "1 / -1" }}>
      <div className="broadcast-command-head">
        <div><span className="broadcast-eyebrow">Audience communications</span><h2><Megaphone size={20} /> Broadcast</h2><p className="admin-subtext">Choose how students should see your message, then compose it below.</p></div>
        <button type="button" className="admin-btn outline" onClick={fetchDashboardData} disabled={statsLoading}><RefreshCw size={14} className={statsLoading ? "spin-icon" : ""} /> Refresh data</button>
      </div>
      <div className="broadcast-command-metrics">
        <div><span>Visible banners</span><strong>{broadcastOverview.activeBanners}</strong><small>shown in the app now</small></div>
        <div><span>Scheduled items</span><strong>{broadcastOverview.scheduledItems}</strong><small>future banners, pushes and links</small></div>
        <div><span>Push devices</span><strong>{broadcastOverview.subscribers}</strong><small>subscribed devices</small></div>
      </div>
      <div className="broadcast-section-heading"><div><strong>Start a message</strong><span>Select a channel to open its composer</span></div><a href="#broadcast-activity">View schedule &amp; results <ChevronRight size={14} /></a></div>
      <div className="broadcast-channel-guide" role="group" aria-label="Broadcast channel">
        <button type="button" className={openBcast.announcements ? "is-selected" : ""} aria-pressed={openBcast.announcements} onClick={() => selectBroadcastChannel("announcements")}><span className="broadcast-channel-icon"><Megaphone size={20} strokeWidth={1.8} /></span><span><strong>Banner</strong><small>Date-bound notice in the app</small><em>Saved with deploy</em></span><ChevronRight size={16} /></button>
        <button type="button" className={openBcast.push ? "is-selected" : ""} aria-pressed={openBcast.push} onClick={() => selectBroadcastChannel("push")}><span className="broadcast-channel-icon"><BellRing size={20} strokeWidth={1.8} /></span><span><strong>Web push</strong><small>Alert subscribed devices</small><em>Send now or schedule</em></span><ChevronRight size={16} /></button>
        <button type="button" className={openBcast.social ? "is-selected" : ""} aria-pressed={openBcast.social} onClick={() => selectBroadcastChannel("social")}><span className="broadcast-channel-icon"><Sparkles size={20} strokeWidth={1.8} /></span><span><strong>Social flash</strong><small>Brief alert to active users</small><em>Send live</em></span><ChevronRight size={16} /></button>
      </div>
    </section>
  );
}

export function BroadcastStudio({ admin }) {
  const {
    admin_id, allUsers, annFilter, annSearch, announcement, announcementEnd, announcementOverlaps,
    announcementSeverity, announcementStart, announcementTarget, applyAnnouncementTemplate, audienceCount,
    audienceFilter, audienceIds, audiencePreview, broadcastOverview, broadcastScheduledAt, editAnnEnd,
    editAnnMsg, editAnnSeverity, editAnnStart, editAnnTarget, editingAnnId, flags, flashNow, inQuietHours,
    inactiveDays, isReadOnlyAdmin, openBcast, previewTheme, pushBody, pushMode, pushPoster, pushResult,
    pushScheduleDate, pushScheduleTime, pushSending, pushTarget, pushTitle, pushUrl, quietHours,
    removeAnnouncementTemplate, removeWithUndo, saveAnnouncementTemplate,
    saveCurrentAudience, sendPushBroadcast, sendPushToAudience, sendTestPushToMe, setAnnFilter, setAnnSearch, setAnnouncement,
    setAnnouncementEnd, setAnnouncementSeverity, setAnnouncementStart, setAnnouncementTarget, setAudienceFilter,
    setBroadcastScheduledAt, setEditAnnEnd, setEditAnnMsg, setEditAnnSeverity, setEditAnnStart, setEditAnnTarget,
    setEditingAnnId, setFlags, setPreviewTheme, setPushBody, setPushMode, setPushPoster,
    setPushResult, setPushScheduleDate, setPushScheduleTime, setPushTarget, setPushTitle,
    setPushUrl, setSocialFlashDuration, setSocialFlashIcon, setSocialFlashMsg, setSocialFlashTitle,
    setSocialFlashUrl, setTplLabel, socialFlashDuration, socialFlashIcon, socialFlashMsg, socialFlashSending,
    socialFlashStatus, socialFlashTitle, socialFlashUrl, stagedAudienceChanges, testSocialFlashLocal, todayISO,
    toggleBroadcastChannel, tplLabel, triggerSocialFlashBroadcast,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-broadcast broadcast-studio-card" style={{ gridColumn: "1 / -1" }}>
      <div className="bcast-studio-head">
        <div>
          <span className="broadcast-eyebrow">Composer</span>
          <h2 style={{ marginBottom: 4 }}>Create your message</h2>
          <p className="admin-subtext" style={{ margin: 0 }}>Review the audience and delivery timing before you send.</p>
        </div>
        <div className="broadcast-studio-note">
          {(openBcast.announcements || openBcast.push || openBcast.social) && <AdminActionBadge mode={openBcast.announcements || (openBcast.push && pushMode === "schedule") ? "staged" : "live"} />}
          {openBcast.announcements ? "Stage the banner, then save configuration" : openBcast.push ? (pushMode === "schedule" ? "Scheduled pushes require a config save" : "Immediate pushes queue for delivery") : openBcast.social ? "Sends to active sessions now" : "Select a channel above"}
        </div>
      </div>
    
      <div className="bcast-acc-stack">
                    {/* ── Accordion 1: In-App Scheduled Announcements ── */}
        <div className="bcast-acc broadcast-compose-panel broadcast-compose-panel--banner" data-open={openBcast.announcements}>
          <button type="button"
            className="bcast-acc-head"
            aria-expanded={openBcast.announcements}
            onClick={() => toggleBroadcastChannel("announcements")}
            >
            <div className="bcast-acc-title">
              <span className="broadcast-panel-icon"><Megaphone size={18} strokeWidth={1.8} /></span>
              <span className="bcast-acc-name">In-App Banner Announcements <small>Visible in the app during the selected dates</small></span>
              {(flags.scheduledAnnouncements || []).length > 0 && (
                <span className="bcast-acc-badge" style={{ background: "rgba(245,158,11,0.15)", color: "var(--amber-text)" }}>
                  {flags.scheduledAnnouncements.length} total
                </span>
              )}
            </div>
            <span className="bcast-acc-toggle">{openBcast.announcements ? "▲" : "▼"}<em>{openBcast.announcements ? "Collapse" : "Expand"}</em></span>
          </button>
    
          {openBcast.announcements && (
            <div className="bcast-acc-body">
              
              {/* Template presets library */}
              {(flags.announcementTemplates || []).length > 0 && (
                <div className="bcast-chip-row">
                  <span className="bcast-chip-row-label">Templates:</span>
                  {(flags.announcementTemplates || []).map(t => (
                    <span key={t.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 20, padding: "3px 6px 3px 10px", fontSize: 11.5 }}>
                      <button type="button" onClick={() => applyAnnouncementTemplate(t)} title={t.text} style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text)", fontWeight: 600, padding: 0 }}>{t.label}</button>
                      <button type="button" onClick={() => removeAnnouncementTemplate(t.id)} title="Delete template" style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--danger)", display: "flex", padding: 0 }}><X size={12} /></button>
                    </span>
                  ))}
                </div>
              )}
    
              {/* Message composition with quick emoji helpers */}
              <div className="broadcast-step">
                <div className="broadcast-step-heading"><span>1</span><div><strong>Write the banner</strong><small>Keep the message short enough to scan between classes.</small></div></div>
                <div className="bcast-field-head">
                  <label className="bcast-field-label">Announcement Message</label>
                  <div className="bcast-icon-row">
                    <span className="bcast-icon-row-label">Add icon:</span>
                    {BANNER_ICON_CHOICES.map(({ emoji, Icon, label }) => (
                      <button key={emoji} type="button" onClick={() => setAnnouncement(prev => prev ? `${emoji} ${prev}` : `${emoji} `)}
                        className="bcast-icon-btn" aria-label={`Prefix message with ${label} icon`} title={label}>
                        <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  className="admin-textarea"
                  value={announcement}
                  onChange={e => setAnnouncement(e.target.value)}
                  placeholder="e.g., 📢 Term 5 Exam registrations close tomorrow at 5:00 PM!"
                  rows={2}
                />
              </div>
    
              {/* Date range presets row */}
              <div className="broadcast-step">
                <div className="broadcast-step-heading"><span>2</span><div><strong>Choose audience and dates</strong><small>The banner appears only during this date range.</small></div></div>
                <div className="bcast-field-head">
                  <label className="bcast-field-label">Schedule &amp; Dates</label>
                  <div className="bcast-preset-row">
                    {[
                      { label: "Today", days: 0 },
                      { label: "Next 3 Days", days: 3 },
                      { label: "This Week", days: 7 },
                      { label: "2 Weeks", days: 14 },
                      { label: "Term End", termEnd: snapshotMeta.termEnd },
                    ].map(p => (
                      <button key={p.label} type="button"
                        onClick={() => {
                          const t = new Date();
                          const start = ymd(t);
                          const e = new Date(t);
                          e.setDate(e.getDate() + (p.days || 0));
                          const end = p.termEnd || ymd(e);
                          setAnnouncementStart(start);
                          setAnnouncementEnd(end);
                        }}
                        className="bcast-preset-chip">
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
    
                <div className="bcast-control-row">
                  <input type="date" value={announcementStart} onChange={e => setAnnouncementStart(e.target.value)} className="admin-input bcast-control bcast-control--date" title="Start Date" aria-label="Announcement start date" />
                  <input type="date" value={announcementEnd} onChange={e => setAnnouncementEnd(e.target.value)} min={announcementStart || undefined} className="admin-input bcast-control bcast-control--date" title="End Date (Inclusive)" aria-label="Announcement end date" />
                  <select className="admin-input bcast-control bcast-control--audience" value={announcementTarget} onChange={e => setAnnouncementTarget(e.target.value)} aria-label="Announcement audience">
                    <option value="global">Global (All Students)</option>
                    <option value="section_A">Section A Only</option>
                    <option value="section_B">Section B Only</option>
                    <option value="has_friends">Social Users</option>
                    <optgroup label="Subject Specific">
                      {Object.entries(LEGEND || {}).map(([code, info]) => (
                        <option key={code} value={`subject_${code}`}>{code} — {info.name}</option>
                      ))}
                    </optgroup>
                  </select>
                  <select className="admin-input bcast-control bcast-control--severity" value={announcementSeverity} onChange={e => setAnnouncementSeverity(e.target.value)} title="Banner severity / colour" aria-label="Banner severity">
                    <option value="info">Info (Purple)</option>
                    <option value="warning">Warning (Amber)</option>
                    <option value="urgent">Urgent (Red)</option>
                    <option value="celebration">Celebration (Green)</option>
                    <option value="exam">Exam Alert (Indigo)</option>
                  </select>
                </div>
              </div>
    
              {/* Audience estimator */}
              {(() => { const n = audienceCount(announcementTarget); return (
                <div className="broadcast-audience-estimate">
                  <Users size={13} /> Estimated Audience: <b style={{ color: "var(--text)" }}>{n === null ? "Varies per student" : `~${n} students`}</b>
                </div>
              ); })()}
    
              {/* Realtime student preview */}
              {announcement.trim() && (
                <div className="broadcast-step broadcast-step--preview">
                  <div className="broadcast-step-heading"><span>3</span><div><strong>Review the student view</strong><small>Preview updates as you write.</small></div></div>
                  <div className="bcast-field-head">
                    <span className="bcast-field-label">Student In-App Live Preview</span>
                    <button type="button" onClick={() => setPreviewTheme(previewTheme === "dark" ? "light" : "dark")} style={{ background: "transparent", border: "1px solid var(--border)", borderRadius: 8, padding: "3px 10px", fontSize: 11, fontWeight: 600, color: "var(--text)", cursor: "pointer" }}>
                      {previewTheme === "dark" ? "🌙 Dark" : "☀️ Light"} mode preview
                    </button>
                  </div>
                  {(() => {
                    const bg = announcementSeverity === "urgent" ? "var(--danger, #EF4444)"
                      : announcementSeverity === "info" ? "var(--violet, #8B5CF6)"
                      : announcementSeverity === "celebration" ? "var(--green, #10B981)"
                      : announcementSeverity === "exam" ? "var(--blue, #6366F1)"
                      : "var(--amber, #F59E0B)";
                    const fg = announcementSeverity === "warning" ? "#000" : "#fff";
                    return (
                      <div className="bcast-preview-stage" style={{ background: previewTheme === "dark" ? "#101216" : "#F3F1EA" }}>
                        <div className="bcast-preview-banner" style={{ background: bg, color: fg }}>
                          <Megaphone size={16} style={{ flexShrink: 0 }} />
                          <span style={{ flex: 1, lineHeight: 1.4 }}>{announcement}</span>
                          <X size={15} style={{ flexShrink: 0, opacity: 0.75, cursor: "pointer" }} />
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
    
              {/* Action buttons */}
              <div className="bcast-actions">
                <button className="admin-btn primary" onClick={() => {
                  if (!announcement.trim() || !announcementStart || !announcementEnd) return alert("Please fill message and start/end dates.");
                  if (announcementEnd < announcementStart) return alert("End date must be on or after the start date.");
                  const newItem = { id: Date.now().toString(), message: announcement.trim(), target: announcementTarget, start: announcementStart, end: announcementEnd, severity: announcementSeverity };
                  setFlags({...flags, scheduledAnnouncements: [...(flags.scheduledAnnouncements || []), newItem]});
                  setAnnouncement(""); setAnnouncementStart(""); setAnnouncementEnd(""); setAnnouncementSeverity("info");
                }}>
                  <Megaphone size={14} /> Stage banner
                </button>
                <input className="admin-input bcast-tpl-input" value={tplLabel} onChange={e => setTplLabel(e.target.value)} placeholder="Template name (e.g. Exam)" aria-label="Template name" />
                <button className="admin-btn outline" onClick={saveAnnouncementTemplate} disabled={!announcement.trim() || !tplLabel.trim()} title="Save the current message + severity as a reusable template"><Save size={14} /> Save template</button>
              </div>
    
              {/* Overlap detector warning */}
              {announcementOverlaps.length > 0 && (
                <div style={{ padding: "10px 14px", background: "rgba(245,158,11,0.08)", border: "1px solid var(--amber)", borderRadius: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--amber-text)", display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}><AlertTriangle size={15} /> {announcementOverlaps.length} overlapping announcement(s) detected</div>
                  {announcementOverlaps.map((c, i) => (
                    <div key={i} style={{ fontSize: 12, color: "var(--muted)" }}>
                      • “{(c.a.message || "").slice(0, 32)}” &amp; “{(c.b.message || "").slice(0, 32)}” both appear to {c.a.target === "global" || c.b.target === "global" ? "everyone" : c.a.target} on overlapping dates.
                    </div>
                  ))}
                </div>
              )}
    
              {/* ── Active Announcements Manager Table / List ── */}
              {(() => {
                const todayStr = todayISO;
                const items = flags.scheduledAnnouncements || [];
                const nActive = items.filter(a => a.start <= todayStr && todayStr <= a.end).length;
                const nUpcoming = items.filter(a => a.start > todayStr).length;
                const nExpired = items.filter(a => a.end < todayStr).length;
    
                const filtered = items.filter(a => {
                  const isLive = a.start <= todayStr && todayStr <= a.end;
                  const isUpcoming = a.start > todayStr;
                  const isExpired = a.end < todayStr;
                  if (annFilter === "active" && !isLive) return false;
                  if (annFilter === "upcoming" && !isUpcoming) return false;
                  if (annFilter === "expired" && !isExpired) return false;
                  if (annSearch.trim()) {
                    const q = annSearch.toLowerCase();
                    return (a.message || "").toLowerCase().includes(q) || (a.target || "").toLowerCase().includes(q);
                  }
                  return true;
                });
    
                return (
                  <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 14 }}>
                    <div className="bcast-list-toolbar">
                      <div className="bcast-filter-row">
                        {[
                          { id: "all", label: `All (${items.length})` },
                          { id: "active", label: `🟢 Live Now (${nActive})` },
                          { id: "upcoming", label: `🟣 Upcoming (${nUpcoming})` },
                          { id: "expired", label: `🔴 Expired (${nExpired})` },
                        ].map(f => (
                          <button key={f.id} type="button" onClick={() => setAnnFilter(f.id)}
                            className="bcast-filter-chip" aria-pressed={annFilter === f.id}
                            style={{ border: annFilter === f.id ? "1.5px solid var(--blue)" : "1px solid var(--border)", background: annFilter === f.id ? "rgba(59,130,246,0.10)" : "var(--card)", color: annFilter === f.id ? "var(--blue)" : "var(--muted)", fontWeight: annFilter === f.id ? 700 : 500 }}>
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <div className="bcast-search-row">
                        <input type="text" placeholder="Search banners…" value={annSearch} onChange={e => setAnnSearch(e.target.value)} aria-label="Search banners"
                          className="admin-input bcast-search-input" />
                        {nExpired > 0 && (
                          <button type="button" onClick={() => {
                            if (!confirm(`Remove all ${nExpired} expired announcement(s)?`)) return;
                            const prev = flags.scheduledAnnouncements || [];
                            setFlags({ ...flags, scheduledAnnouncements: prev.filter(a => a.end >= todayStr) });
                            removeWithUndo("Expired announcements purged", () => setFlags(f => ({ ...f, scheduledAnnouncements: prev })));
                          }} className="admin-btn outline" style={{ fontSize: 11, padding: "4px 8px", color: "var(--danger)", borderColor: "var(--danger)" }}>
                            Purge Expired
                          </button>
                        )}
                      </div>
                    </div>
    
                    {filtered.length === 0 ? (
                      <div className="admin-empty" style={{ padding: "16px 0" }}>No announcements match this filter.</div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {filtered.map(a => {
                          const isLive = a.start <= todayStr && todayStr <= a.end;
                          const isUpcoming = a.start > todayStr;
                          const isEditing = editingAnnId === a.id;
    
                          const statusTag = isLive ? { label: "LIVE NOW", color: "var(--live, #10B981)", bg: "rgba(16,185,129,0.12)" }
                            : isUpcoming ? { label: "UPCOMING", color: "var(--violet, #8B5CF6)", bg: "rgba(139,92,246,0.12)" }
                            : { label: "EXPIRED", color: "var(--danger, #EF4444)", bg: "rgba(239,68,68,0.12)" };
    
                          return (
                            <div key={a.id} style={{ borderRadius: 10, border: `1px solid ${isEditing ? "var(--blue)" : isLive ? "var(--live)" : "var(--border)"}`, background: isEditing ? "rgba(59,130,246,0.03)" : "var(--card)", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                              <div className="bcast-item-head">
                                <div className="bcast-item-meta">
                                  <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 6, background: statusTag.bg, color: statusTag.color, letterSpacing: "0.5px" }}>
                                    {statusTag.label}
                                  </span>
                                  <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: "var(--bg)", border: "1px solid var(--border)", color: "var(--muted)", textTransform: "uppercase" }}>
                                    {a.severity || "info"}
                                  </span>
                                  <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
                                    Target: <b style={{ color: "var(--text)" }}>{a.target === "global" ? "Everyone" : a.target}</b> · {a.start} to {a.end}
                                  </span>
                                </div>
                                <div className="bcast-item-actions">
                                  {/* Clone button */}
                                  <button type="button" title="Duplicate announcement" onClick={() => {
                                    const copy = { ...a, id: Date.now().toString(), message: `(Copy) ${a.message}` };
                                    setFlags({ ...flags, scheduledAnnouncements: [...(flags.scheduledAnnouncements || []), copy] });
                                  }} className="admin-btn outline" style={{ padding: "3px 8px", fontSize: 11 }}>
                                    <Copy size={12} />
                                  </button>
                                  {/* Edit button */}
                                  <button type="button" title="Edit announcement" onClick={() => {
                                    if (isEditing) { setEditingAnnId(null); return; }
                                    setEditingAnnId(a.id);
                                    setEditAnnMsg(a.message || "");
                                    setEditAnnStart(a.start || "");
                                    setEditAnnEnd(a.end || "");
                                    setEditAnnTarget(a.target || "global");
                                    setEditAnnSeverity(a.severity || "info");
                                  }} className="admin-btn outline" style={{ padding: "3px 8px", fontSize: 11, color: isEditing ? "var(--blue)" : "var(--muted)" }}>
                                    <Pencil size={12} />
                                  </button>
                                  {/* Delete button */}
                                  <button type="button" title="Delete announcement" onClick={() => {
                                    const prev = flags.scheduledAnnouncements;
                                    setFlags({ ...flags, scheduledAnnouncements: prev.filter(x => x.id !== a.id) });
                                    removeWithUndo("Announcement removed", () => setFlags(f => ({ ...f, scheduledAnnouncements: prev })));
                                    if (isEditing) setEditingAnnId(null);
                                  }} className="admin-btn danger" style={{ padding: "3px 8px", fontSize: 11 }}>
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
    
                              {!isEditing ? (
                                <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)", lineHeight: 1.4 }}>
                                  {a.message}
                                </div>
                              ) : (
                                /* Inline Edit Form */
                                <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                                  <div className="bcast-control-row">
                                    <input type="date" value={editAnnStart} onChange={e => setEditAnnStart(e.target.value)} className="admin-input bcast-control bcast-control--date" aria-label="Start date" />
                                    <input type="date" value={editAnnEnd} onChange={e => setEditAnnEnd(e.target.value)} className="admin-input bcast-control bcast-control--date" aria-label="End date" />
                                    <select className="admin-input bcast-control bcast-control--audience" value={editAnnTarget} onChange={e => setEditAnnTarget(e.target.value)} aria-label="Audience">
                                      <option value="global">🌐 Global</option>
                                      <option value="section_A">🅰️ Section A</option>
                                      <option value="section_B">🅱️ Section B</option>
                                      <option value="has_friends">👥 Social</option>
                                      {Object.keys(LEGEND || {}).map(c => <option key={c} value={`subject_${c}`}>{c}</option>)}
                                    </select>
                                    <select className="admin-input bcast-control bcast-control--severity" value={editAnnSeverity} onChange={e => setEditAnnSeverity(e.target.value)} aria-label="Severity">
                                      <option value="info">🟣 Info</option>
                                      <option value="warning">🟡 Warning</option>
                                      <option value="urgent">🔴 Urgent</option>
                                      <option value="celebration">🟢 Celebration</option>
                                      <option value="exam">🎓 Exam</option>
                                    </select>
                                  </div>
                                  <textarea className="admin-textarea" rows={2} value={editAnnMsg} onChange={e => setEditAnnMsg(e.target.value)} />
                                  <div className="bcast-actions">
                                    <button className="admin-btn primary" style={{ padding: "6px 14px", fontSize: 12.5 }} onClick={() => {
                                      if (!editAnnMsg.trim() || !editAnnStart || !editAnnEnd) return alert("Fill all fields.");
                                      if (editAnnEnd < editAnnStart) return alert("End date must be on or after the start date.");
                                      setFlags({
                                        ...flags,
                                        scheduledAnnouncements: (flags.scheduledAnnouncements || []).map(item => item.id === a.id ? {
                                          ...item,
                                          message: editAnnMsg.trim(),
                                          start: editAnnStart,
                                          end: editAnnEnd,
                                          target: editAnnTarget,
                                          severity: editAnnSeverity
                                        } : item)
                                      });
                                      setEditingAnnId(null);
                                    }}>
                                      <Check size={13} /> Save Updates
                                    </button>
                                    <button className="admin-btn outline" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setEditingAnnId(null)}>
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
{/* ── Accordion 2: Push Notifications ── */}
        <div className="bcast-acc broadcast-compose-panel broadcast-compose-panel--push" data-open={openBcast.push}>
          <button type="button"
            className="bcast-acc-head"
            aria-expanded={openBcast.push}
            onClick={() => toggleBroadcastChannel("push")}
            >
            <div className="bcast-acc-title">
              <span className="broadcast-panel-icon"><BellRing size={18} strokeWidth={1.8} /></span>
              <span className="bcast-acc-name">Web Push Notifications <small>Delivered to subscribed devices</small></span>
              {(flags.scheduledPushes || []).length > 0 && (
                <span className="bcast-acc-badge" style={{ background: "rgba(31,169,113,0.15)", color: "var(--live-text)" }}>
                  {flags.scheduledPushes.length} queued
                </span>
              )}
            </div>
            <span className="bcast-acc-toggle">{openBcast.push ? "▲" : "▼"}<em>{openBcast.push ? "Collapse" : "Expand"}</em></span>
          </button>
    
          {openBcast.push && (
            <div className="bcast-acc-body">
              <div className="broadcast-step-heading"><span>1</span><div><strong>Compose the push</strong><small>Title and message appear on subscribed devices.</small></div></div>
              {/* Saved push templates */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                {(flags.pushTemplates || []).map(t => (
                  <span key={t.id} className="admin-tag">
                    <button type="button" className="admin-tag-label" onClick={() => { setPushTitle(t.title || ""); setPushBody(t.body || ""); setPushUrl(t.url || ""); setPushPoster(t.image || ""); }} title="Apply this template">{t.title || "(untitled)"}</button>
                    <button type="button" className="admin-tag-del" onClick={() => { if (!confirm(`Delete template "${t.title || "(untitled)"}"?`)) return; setFlags({ ...flags, pushTemplates: (flags.pushTemplates || []).filter(x => x.id !== t.id) }); }} aria-label="Delete template"><X size={12} /></button>
                  </span>
                ))}
                <button type="button" className="admin-btn outline" style={{ fontSize: 11, padding: "4px 10px" }} onClick={() => {
                  if (!pushTitle.trim() || !pushBody.trim()) return alert("Fill title and message first, then save as template.");
                  if (pushPoster.trim() && !pushImage(pushPoster)) return alert("Use an HTTPS image URL or a path starting with /.");
                  setFlags({ ...flags, pushTemplates: [...(flags.pushTemplates || []), { id: Date.now().toString(), title: pushTitle.trim(), body: pushBody.trim(), url: pushUrl.trim(), image: pushImage(pushPoster) }] });
                }}>+ Save current as template</button>
              </div>
    
              <div className="admin-field-row">
                <div className="admin-field">
                  <label>Title</label>
                  <input aria-label="Title" className="admin-input" value={pushTitle} onChange={e => setPushTitle(e.target.value)} placeholder="e.g. Room change: FIN-201 today" maxLength={80} />
                </div>
                <div className="admin-field">
                  <label>Open URL <span className="admin-optional">(optional)</span></label>
                  <input aria-label="Open URL" className="admin-input" value={pushUrl} onChange={e => setPushUrl(e.target.value)} placeholder="/?view=today" />
                </div>
              </div>
              <div className="admin-field">
                <label>Message</label>
                <textarea className="admin-textarea" value={pushBody} onChange={e => setPushBody(e.target.value)} placeholder="e.g. Today's 11:30 FIN-201 class moved to Room C-104." rows={2} maxLength={200}></textarea>
              </div>
              <div className="broadcast-step-heading"><span>2</span><div><strong>Choose delivery</strong><small>Send immediately or stage a time for the next config save.</small></div></div>
              <div className="admin-field">
                <label htmlFor="push-event-poster">Event poster URL <span className="admin-optional">(optional)</span></label>
                <input id="push-event-poster" className="admin-input" value={pushPoster} onChange={e => setPushPoster(e.target.value)} placeholder="https://… or /event-poster.png" aria-invalid={!!pushPoster.trim() && !pushImage(pushPoster)} />
                <small>{pushPoster.trim() && !pushImage(pushPoster) ? "Use an HTTPS image URL or a path starting with /." : "Appears when expanded on supported devices. Keep essential details in the message."}</small>
              </div>
              <div className="broadcast-mode-picker" role="group" aria-label="Push delivery mode">
                <button type="button" className={pushMode === "now" ? "is-selected" : ""} aria-pressed={pushMode === "now"} onClick={() => { setPushMode("now"); setPushScheduleDate(""); setPushScheduleTime(""); }}><BellRing size={15} /><strong>Send now</strong><small>Confirm and queue immediately</small></button>
                <button type="button" className={pushMode === "schedule" ? "is-selected" : ""} aria-pressed={pushMode === "schedule"} onClick={() => { setPushMode("schedule"); setPushTarget("all"); }}><Clock size={15} /><strong>Schedule</strong><small>Everyone · requires config save</small></button>
              </div>
              {pushMode === "schedule" && <div className="admin-field-row broadcast-schedule-fields">
                <div className="admin-field">
                  <label>Schedule date</label>
                  <input aria-label="Schedule date" type="date" className="admin-input" value={pushScheduleDate} min={todayISO} onChange={e => setPushScheduleDate(e.target.value)} />
                </div>
                <div className="admin-field">
                  <label>Schedule time <span className="admin-optional">Local time</span></label>
                  <input aria-label="Schedule time" type="time" className="admin-input" value={pushScheduleTime} onChange={e => setPushScheduleTime(e.target.value)} />
                </div>
              </div>}
    
              <div className="broadcast-step-heading"><span>3</span><div><strong>Review audience and preview</strong><small>Check who can receive this message before acting.</small></div></div>
              <div className="admin-field">
                <label>Audience {pushTarget !== "all" && (() => { const ids = audienceIds(pushTarget); return <span className="admin-optional">— {ids ? `${ids.length} recipient(s)` : "n/a"}</span>; })()}</label>
                <select className="admin-input" value={pushTarget} onChange={e => setPushTarget(e.target.value)} disabled={pushMode === "schedule"}>
                  <option value="all">Everyone (broadcast)</option>
                  <option value="section_A">Section A</option>
                  <option value="section_B">Section B</option>
                  <option value="inactive">Inactive {inactiveDays}+ days</option>
                  <option value="custom">Audience builder</option>
                  <optgroup label="Subject-wise">
                    {Object.keys(LEGEND || {}).map(c => <option key={c} value={`subject_${c}`}>{c}</option>)}
                  </optgroup>
                  {(flags.savedAudiences || []).length > 0 && (
                    <optgroup label="Saved audiences">
                      {(flags.savedAudiences || []).map(sa => <option key={sa.id} value={sa.filter ? `saved:${sa.id}` : sa.target}>★ {sa.label}</option>)}
                    </optgroup>
                  )}
                </select>
                {pushMode === "schedule" && <p className="broadcast-inline-note">Scheduled pushes currently support everyone. Switch to Send now for a targeted audience.</p>}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6, alignItems: "center" }}>
                  {(flags.savedAudiences || []).map(sa => (
                    <span key={sa.id} className={`admin-tag${pushTarget === sa.target ? " active" : ""}`}>
                      <button type="button" className="admin-tag-label" onClick={() => setPushTarget(sa.filter ? `saved:${sa.id}` : sa.target)} title={sa.label}>★ {sa.label}</button>
                      <button type="button" className="admin-tag-del" onClick={() => { if (!confirm(`Delete saved audience "${sa.label}"?`)) return; setFlags({ ...flags, savedAudiences: (flags.savedAudiences || []).filter(x => x.id !== sa.id) }); }} aria-label="Delete saved audience"><X size={12} /></button>
                    </span>
                  ))}
                  <button type="button" className="admin-btn outline" style={{ fontSize: 11, padding: "4px 10px" }} onClick={saveCurrentAudience} disabled={pushTarget === "all"}>+ Save current audience</button>
                </div>
              </div>
    
              {pushMode === "now" && <BroadcastAudienceBuilder filter={audienceFilter} onChange={next => { setAudienceFilter(next); setPushTarget("custom"); }} result={audiencePreview} courses={Object.keys(LEGEND || {})} changesAvailable={stagedAudienceChanges.length > 0} onSave={() => { setPushTarget("custom"); const label = prompt("Name this audience:", "Custom audience"); if (label?.trim()) setFlags({ ...flags, savedAudiences: [...(flags.savedAudiences || []), { id: Date.now().toString(), label: label.trim(), target: "custom", filter: { ...audienceFilter } }] }); }} />}
              {pushTarget !== "all" && <p className="aw-audience-sample">Selected audience: {audienceIds(pushTarget)?.length ?? 0} students · Sample: {allUsers.filter(user => audienceIds(pushTarget)?.includes(user.user_id)).slice(0, 5).map(user => user.name || user.user_id).join(", ") || "none"}</p>}
    
              <div className="broadcast-delivery-summary" aria-live="polite">
                <div><span>Audience</span><strong>{pushTarget === "all" ? "Everyone" : `${audienceIds(pushTarget)?.length ?? 0} matching students`}</strong><small>{pushTarget === "all" ? `${broadcastOverview.subscribers} push-ready devices` : "In-app entry and push when subscribed"}</small></div>
                <div><span>Timing</span><strong>{pushMode === "schedule" ? pushScheduleDate && pushScheduleTime ? `${pushScheduleDate} at ${pushScheduleTime}` : "Set date and time" : "Send now"}</strong><small>{pushMode === "schedule" ? "Queued with next config save" : "Usually arrives within a minute"}</small></div>
                <div><span>Action</span><strong>{pushMode === "schedule" ? "Stage scheduled push" : "Send live push"}</strong><small>{pushMode === "schedule" ? "Save configuration to activate" : "Affects real recipients"}</small></div>
              </div>
    
              <PushPreview title={pushTitle} body={pushBody} url={pushUrl} image={pushPoster} when={broadcastScheduledAt ? `${new Date(broadcastScheduledAt).toLocaleDateString("en-IN")} · ${new Date(broadcastScheduledAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : pushMode === "schedule" && pushScheduleDate && pushScheduleTime ? `${pushScheduleDate} · ${pushScheduleTime}` : "now"} />
    
              <div className="admin-field-row" style={{ alignItems: "center", gap: 10, margin: "10px 0" }}>
                <label style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>Schedule for later</label>
                <input
                  type="datetime-local"
                  className="admin-input"
                  style={{ maxWidth: 220 }}
                  value={broadcastScheduledAt}
                  onChange={e => setBroadcastScheduledAt(e.target.value)}
                  min={new Date().toISOString().slice(0, 16)}
                />
                {broadcastScheduledAt && (
                  <button type="button" className="admin-btn outline" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setBroadcastScheduledAt("")}>
                    Send now instead
                  </button>
                )}
              </div>
    
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <button className="admin-btn primary" onClick={() => {
                  if (pushPoster.trim() && !pushImage(pushPoster)) return alert("Use an HTTPS image URL or a path starting with /.");
                  if (broadcastScheduledAt) {
                    if (new Date(broadcastScheduledAt).getTime() <= Date.now()) return alert("Choose a future date and time for a scheduled broadcast.");
                    if (!pushTitle.trim() || !pushBody.trim()) return alert("Fill in title and message.");
                    const scheduled = {
                      id: Date.now().toString(),
                      sendAt: new Date(broadcastScheduledAt).toISOString(),
                      title: pushTitle.trim(),
                      body: pushBody.trim(),
                      url: pushUrl.trim() || "/",
                      image: pushImage(pushPoster),
                      target: pushTarget,
                      section: pushTarget.startsWith("section_") ? pushTarget.replace("section_", "") : null,
                      recipientIds: pushTarget !== "all" ? (audienceIds(pushTarget) || []) : null,
                      createdBy: admin_id,
                      createdAt: new Date().toISOString(),
                    };
                    setFlags(f => ({
                      ...f,
                      scheduledBroadcasts: [...(f.scheduledBroadcasts || []), scheduled],
                    }));
                    setPushTitle(""); setPushBody(""); setPushUrl(""); setPushPoster(""); setBroadcastScheduledAt("");
                    setPushResult("Broadcast scheduled successfully (Review & Deploy Config to apply).");
                  } else if (pushMode === "schedule") {
                    if (!pushScheduleDate || !pushScheduleTime) return alert("Choose both a date and time for the scheduled push.");
                    if (pushTarget !== "all") return alert("Scheduled pushes currently go to everyone. For a targeted push, clear the schedule and send now.");
                    if (!pushTitle.trim() || !pushBody.trim()) return alert("Fill in title and message.");
                    if (new Date(`${pushScheduleDate}T${pushScheduleTime}:00`).getTime() <= Date.now()) return alert("Choose a future date and time for a scheduled push.");
                    const newItem = { id: Date.now().toString(), title: pushTitle.trim(), body: pushBody.trim(), url: pushUrl.trim(), image: pushImage(pushPoster), date: pushScheduleDate, time: pushScheduleTime };
                    setFlags({...flags, scheduledPushes: [...(flags.scheduledPushes || []), newItem]});
                    setPushTitle(""); setPushBody(""); setPushUrl(""); setPushPoster(""); setPushScheduleDate(""); setPushScheduleTime("");
                    setPushResult("Push scheduled successfully (Requires deploy).");
                  } else if (pushTarget !== "all") {
                    sendPushToAudience();
                  } else {
                    sendPushBroadcast();
                  }
                }} disabled={pushSending || (broadcastScheduledAt ? false : pushMode === "schedule" ? (!pushScheduleDate || !pushScheduleTime) : isReadOnlyAdmin)}>
                  <BellRing size={14} /> {pushSending ? "Sending..." : broadcastScheduledAt ? "Stage scheduled broadcast" : (pushMode === "schedule" ? "Stage scheduled push" : pushTarget !== "all" ? "Send to audience now" : "Send to all subscribers now")}
                </button>
                <span className="admin-subtext" style={{ margin: 0, fontWeight: 600 }}>
                  {pushTarget === "all"
                    ? `${allUsers.length} recipients (all sections)`
                    : `${audienceIds(pushTarget)?.length ?? 0} recipients (${pushTarget === "section_A" ? "Section A" : pushTarget === "section_B" ? "Section B" : pushTarget.replace("subject_", "Course ")})`}
                </span>
                <button className="admin-btn outline" onClick={sendTestPushToMe} disabled={pushSending || isReadOnlyAdmin} title="Delivers only to your own subscribed devices — arrives within ~1 min">
                  <BellRing size={14} /> Send test to me
                </button>
                {pushResult && (
                  <span className="admin-subtext" role="status" style={{ margin: 0, color: pushResult.startsWith("Sent") || pushResult.startsWith("Push scheduled") || pushResult.startsWith("Broadcast scheduled") || pushResult.startsWith("Test") ? "var(--live)" : "var(--danger)" }}>{pushResult}</span>
                )}
              </div>
    
              {((flags.scheduledBroadcasts || []).length > 0) && (
                <div className="scheduled-broadcasts-queue">
                  <div className="scheduled-queue-head">
                    <strong>Scheduled Broadcasts Queue</strong>
                    <span className="admin-subtext">{(flags.scheduledBroadcasts || []).length} pending</span>
                  </div>
                  <div className="scheduled-queue-list">
                    {(flags.scheduledBroadcasts || []).map(item => (
                      <div key={item.id} className="scheduled-queue-item">
                        <div>
                          <strong>{item.title}</strong>
                          <small>Send at: {new Date(item.sendAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · Target: {item.target === "all" ? "Everyone" : item.target}</small>
                        </div>
                        <button
                          type="button"
                          className="admin-btn danger"
                          style={{ fontSize: 11, padding: "2px 8px" }}
                          onClick={() => {
                            setFlags(f => ({
                              ...f,
                              scheduledBroadcasts: (f.scheduledBroadcasts || []).filter(x => x.id !== item.id),
                            }));
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
    
        {/* ── Accordion 3: Social Flash Notifications ── */}
        <div className="bcast-acc broadcast-compose-panel broadcast-compose-panel--social" data-open={openBcast.social}>
          <button type="button"
            className="bcast-acc-head"
            aria-expanded={openBcast.social}
            onClick={() => toggleBroadcastChannel("social")}
            >
            <div className="bcast-acc-title">
              <span className="broadcast-panel-icon"><Sparkles size={18} strokeWidth={1.8} /></span>
              <span className="bcast-acc-name">Social Flash Toast Notifications <small>Brief alert for active sessions</small></span>
              <span className="bcast-acc-badge is-realtime">REALTIME</span>
            </div>
            <span className="bcast-acc-toggle">{openBcast.social ? "▲" : "▼"}<em>{openBcast.social ? "Collapse" : "Expand"}</em></span>
          </button>
    
          {openBcast.social && (
            <div className="bcast-acc-body">
              <div className="broadcast-step-heading"><span>1</span><div><strong>Compose the flash</strong><small>A brief toast appears to students with an active session.</small></div></div>
              <div className="admin-field">
                <label>Title</label>
                <input aria-label="Title" className="admin-input" value={socialFlashTitle} onChange={e => setSocialFlashTitle(e.target.value)} placeholder="⚡ New Social Update" />
              </div>
              <div className="admin-field">
                <label>Message</label>
                <textarea className="admin-textarea" value={socialFlashMsg} onChange={e => setSocialFlashMsg(e.target.value)} placeholder="Someone added a new status on TermFlow!" rows={2}></textarea>
              </div>
              <div className="broadcast-step-heading"><span>2</span><div><strong>Choose appearance and action</strong><small>The action link is optional.</small></div></div>
              <div className="admin-grid-2">
                <div className="admin-field">
                  <label>Icon Style</label>
                  <select aria-label="Icon Style" className="admin-input" value={socialFlashIcon} onChange={e => setSocialFlashIcon(e.target.value)}>
                    <option value="social">Social (Purple)</option>
                    <option value="alert">Alert (Amber)</option>
                    <option value="announcement">Announcement (Blue)</option>
                    <option value="sparkles">Sparkles (Pink)</option>
                    <option value="success">Success (Green)</option>
                  </select>
                </div>
                <div className="admin-field">
                  <label>Display Duration</label>
                  <select aria-label="Display Duration" className="admin-input" value={socialFlashDuration} onChange={e => setSocialFlashDuration(Number(e.target.value))}>
                    <option value={5000}>5 Seconds</option>
                    <option value={6000}>6 Seconds (Default)</option>
                    <option value={7000}>7 Seconds</option>
                  </select>
                </div>
              </div>
              <div className="admin-field">
                <label>Action Link <span className="admin-optional">(Optional)</span></label>
                <input aria-label="Action Link" className="admin-input" value={socialFlashUrl} onChange={e => setSocialFlashUrl(e.target.value)} placeholder="https://termflow.app/friends or /meetups" />
              </div>
    
              {/* Toast preview */}
              <div className="broadcast-social-preview" style={{ marginTop: 4 }}>
                <div className="broadcast-step-heading"><span>3</span><div><strong>Review the student toast</strong><small>Use the local test to see it on screen before sending.</small></div></div>
                <div className="bcast-field-head">
                  <span className="bcast-field-label">Live Toast Preview ({socialFlashDuration / 1000}s)</span>
                  <button type="button" onClick={testSocialFlashLocal} className="admin-btn outline bcast-test-btn" style={{ color: "var(--violet)", borderColor: "rgba(139,92,246,0.3)" }}>
                    <Sparkles size={13} /> Test Toast on Screen
                  </button>
                </div>
    
                <div style={{
                  position: "relative",
                  width: "100%",
                  background: "var(--card, #1A1A2E)",
                  border: "1px solid color-mix(in srgb, var(--violet, #8B5CF6) 40%, transparent)",
                  borderRadius: 14,
                  padding: "12px 14px",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 12,
                  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.25)"
                }}>
                  <SocialFlashPreviewIcon type={socialFlashIcon} />
    
                  <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                    <div style={{ fontSize: "13px", fontWeight: 700, color: "var(--ink, #fff)" }}>
                      {socialFlashTitle.trim() || "⚡ New Social Update"}
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--muted, rgba(255,255,255,0.7))", lineHeight: 1.4 }}>
                      {socialFlashMsg.trim() || "Someone added a new status on TermFlow!"}
                    </div>
                  </div>
                </div>
              </div>
    
              <div className="bcast-actions">
                <button
                  type="button"
                  className="admin-btn primary bcast-flash-send"
                  disabled={socialFlashSending || isReadOnlyAdmin}
                  onClick={triggerSocialFlashBroadcast}
                >
                  <Sparkles size={14} />
                  {socialFlashSending ? "Sending live..." : "Send social flash live"}
                </button>
                {socialFlashStatus && (
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: socialFlashStatus.startsWith("Failed") ? "var(--danger)" : "var(--live)" }}>
                    {socialFlashStatus}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    
      {/* ── Footer Row: Quiet Hours Guard ── */}
      <div className="bcast-quiet-row">
        <div className="bcast-quiet-controls">
          <label className="admin-flag-item" style={{ margin: 0, fontSize: 13 }}>
            <input type="checkbox" checked={!!quietHours.enabled} onChange={e => setFlags({ ...flags, quietHours: { ...quietHours, enabled: e.target.checked } })} />
            <span style={{ fontWeight: 600 }}>Web push quiet hours (IST)</span>
          </label>
          <div className="bcast-quiet-times" style={{ opacity: quietHours.enabled ? 1 : 0.45 }}>
            <input type="time" className="admin-input" aria-label="Quiet hours start" value={quietHours.start || "23:00"} disabled={!quietHours.enabled} onChange={e => setFlags({ ...flags, quietHours: { ...quietHours, start: e.target.value } })} />
            <span>to</span>
            <input type="time" className="admin-input" aria-label="Quiet hours end" value={quietHours.end || "07:00"} disabled={!quietHours.enabled} onChange={e => setFlags({ ...flags, quietHours: { ...quietHours, end: e.target.value } })} />
          </div>
        </div>
        {quietHours.enabled && (() => { const q = inQuietHours(flashNow); return (
          <div className="bcast-quiet-status" style={{ color: q ? "var(--danger)" : "var(--live)" }}>
            <span style={{ background: q ? "var(--danger)" : "var(--live)" }} />
            {q ? "Within quiet hours (push warning active)" : "Outside quiet hours"}
          </div>
        ); })()}
      </div>
    </section>
  );
}

export function MissionControl({ admin }) {
  const { broadcastAgenda, flags, pushStats, removeWithUndo, setFlags } = admin;
  return (
    <section id="broadcast-activity" className="admin-card admin-span-all admin-g-broadcast" style={{ gridColumn: "1 / -1" }}>
      <h2><Clock size={20} color="var(--live-text)" /> Broadcast Mission Control</h2>
      <p className="admin-subtext">Unified schedule of upcoming pushes, active banners, and recent broadcast delivery performance.</p>
    
      {/* Scheduled Timeline Agenda */}
      <div style={{ marginTop: 12, marginBottom: 16 }}>
        <div className="bmc-section-label">Scheduled Timeline Agenda</div>
        {broadcastAgenda.length === 0 ? (
          <div className="admin-empty" style={{ padding: "16px 0" }}>Nothing scheduled. Queued pushes, announcements &amp; deploys will appear here.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {broadcastAgenda.map((it, i) => {
              const prev = broadcastAgenda[i - 1];
              const day = (it.sort || "").slice(0, 10);
              const newDay = !prev || (prev.sort || "").slice(0, 10) !== day;
              const sameSlot = prev && (prev.sort || "").slice(0, 13) === (it.sort || "").slice(0, 13);
              return (
                <div key={i}>
                  {newDay && <div className="bmc-day-head">{day ? new Date(day).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : "Undated"}</div>}
                  <div className={`bmc-agenda-row${sameSlot ? " is-collision" : ""}`} title={sameSlot ? "Fires in the same slot as the item above — possible collision" : ""}>
                    <span className="bmc-agenda-dot" style={{ background: it.color }} />
                    <span className="bmc-agenda-kind" style={{ color: it.color }}>{it.kind}</span>
                    <span className="bmc-agenda-label">{it.label}</span>
                    <span className="bmc-agenda-when">{it.when}{it.end ? ` → ${it.end}` : ""}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    
      {/* Collapsible Queued Pushes */}
      {flags.scheduledPushes && flags.scheduledPushes.length > 0 && (
        <details className="bmc-details" style={{ marginBottom: 12 }}>
          <summary className="bmc-summary">
            Queued Push Notifications ({flags.scheduledPushes.length})
          </summary>
          <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            {flags.scheduledPushes.map(p => (
              <div key={p.id} className="admin-list-item" style={{ padding: "8px 12px" }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{p.title}</div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>Scheduled for {p.date} at {p.time}</div>
                </div>
                <button onClick={() => {
                  const prev = flags.scheduledPushes;
                  setFlags({...flags, scheduledPushes: prev.filter(x => x.id !== p.id)});
                  removeWithUndo("Queued push removed", () => setFlags(f => ({ ...f, scheduledPushes: prev })));
                }} className="admin-btn danger" style={{ padding: "4px 8px" }}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        </details>
      )}
    
      {/* Collapsible Push Delivery Analytics */}
      <details className="bmc-details" open>
        <summary className="bmc-summary">
          Push Delivery Analytics
        </summary>
        <div style={{ marginTop: 10 }}>
          {pushStats === null ? (
            <div className="admin-empty">Needs the <code>get_push_broadcast_stats</code> RPC (migration 20260731120000) deployed.</div>
          ) : pushStats.length === 0 ? (
            <div className="admin-empty">No broadcasts sent yet.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {pushStats.slice(0, 6).map(s => {
                const dPct = s.total ? Math.round((s.delivered / s.total) * 100) : 0;
                const oPct = s.total ? Math.round((s.opened / s.total) * 100) : 0;
                return (
                  <div key={s.dedup_key} className="bmc-stat-card">
                    <div className="bmc-stat-head">
                      <span className="bmc-stat-title">{s.title || "(no title)"}</span>
                      <span className="bmc-stat-date">{new Date(s.sent_at).toLocaleDateString()}</span>
                    </div>
                    <div className="bmc-stat-nums">
                      <span><b>{s.total}</b> sent</span>
                      <span style={{ color: "var(--blue-text)" }}><b>{s.delivered}</b> delivered ({dPct}%)</span>
                      <span style={{ color: "var(--live-text)" }}><b>{s.opened}</b> opened ({oPct}%)</span>
                    </div>
                    <div className="bmc-stat-bar">
                      <div style={{ position: "absolute", inset: 0, width: `${dPct}%`, background: "var(--blue)", opacity: 0.35 }} />
                      <div style={{ position: "absolute", inset: 0, width: `${oPct}%`, background: "var(--live)" }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <PushDeliveryDiagnostics broadcasts={pushStats || []} />
      </details>
    </section>
  );
}

export function FeedbackFlashCard({ admin }) {
  const { feedbackFlashes, flashNow, saveConfig, saveMsg, saving, setFeedbackFlashes } = admin;
  return (
    <FeedbackFlashScheduler
      flashes={feedbackFlashes}
      setFlashes={setFeedbackFlashes}
      legend={LEGEND}
      sectionsByCode={FLASH_SECTIONS}
      now={flashNow}
      onSave={saveConfig}
      saving={saving}
      saveMsg={saveMsg}
    />
  );
}

export function AnnouncementsCard({ admin }) {
  const { allChanges, setShowAllAdminNotifs, showAllAdminNotifs } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-broadcast" style={{ gridColumn: "1 / -1" }}>
                <h2><Megaphone size={20} color="var(--amber-text)" /> All Announcements</h2>
                <div className="admin-subtext" style={{ marginBottom: 16 }}>Live feed of all schedule changes (including admin-only data quality issues).</div>
                
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {allChanges.length === 0 ? (
                    <div style={{ padding: "20px", textAlign: "center", color: "var(--muted)", background: "rgba(0,0,0,0.02)", borderRadius: 8 }}>No announcements found.</div>
                  ) : (
                    allChanges.slice(0, showAllAdminNotifs ? undefined : 3).map(c => (
                      <div key={c.id} style={{ 
                        padding: "10px 14px", 
                        background: "rgba(0,0,0,0.02)", 
                        borderRadius: 8, 
                        borderLeft: `3px solid ${c.admin_only ? "var(--amber)" : "var(--violet)"}`,
                        borderStyle: c.admin_only ? "dashed" : "solid",
                        borderTop: "1px solid var(--border)",
                        borderRight: "1px solid var(--border)",
                        borderBottom: "1px solid var(--border)"
                      }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", lineHeight: 1.4 }}>{c.text}</div>
                            <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4, display: "flex", gap: 8 }}>
                              <span>{new Date(c.ts).toLocaleString()}</span>
                              {c.admin_only && <span style={{ color: "var(--amber-text)", fontWeight: 700 }}>ADMIN ONLY</span>}
                              {c.code && <span>Course: {c.code}</span>}
                              <span>Type: {c.kind}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                  
                  {allChanges.length > 3 && (
                    <button 
                      onClick={() => setShowAllAdminNotifs(true)}
                      style={{
                        padding: "8px",
                        background: "transparent",
                        border: "1px dashed var(--border)",
                        borderRadius: 8,
                        cursor: "pointer",
                        color: "var(--muted)",
                        fontWeight: 600,
                        marginTop: 4,
                        transition: "all 0.2s"
                      }}
                      onMouseOver={(e) => { e.currentTarget.style.background = "var(--surface)"; e.currentTarget.style.color = "var(--text)"; }}
                      onMouseOut={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "var(--muted)"; }}
                    >
                      View More ({allChanges.length - 3} remaining)
                    </button>
                  )}
                </div>
              </section>
  );
}

export function AllAnnouncementsWindow({ admin }) {
  const { allChanges, allNotifsDialogRef, setShowAllAdminNotifs, showAllAdminNotifs } = admin;
  return (
    showAllAdminNotifs && (
      <div className="assign-modal-overlay" onClick={() => setShowAllAdminNotifs(false)}>
        <div className="assign-modal" ref={allNotifsDialogRef} {...dialogProps(null, { labelledBy: "admin-all-notifs-title" })} onClick={e => e.stopPropagation()} style={{ maxWidth: 600, maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
          <div className="assign-modal-head">
            <h2 id="admin-all-notifs-title"><Megaphone size={20} color="var(--amber-text)" style={{ verticalAlign: "middle", marginRight: 8, marginTop: -3 }} /> All Announcements</h2>
            <button type="button" className="assign-modal-close" aria-label="Close announcements" onClick={() => setShowAllAdminNotifs(false)}><X size={16} /></button>
          </div>
          <div className="assign-modal-body" style={{ overflowY: "auto", flex: 1, padding: "24px 32px", gap: 12 }}>
            {allChanges.map(c => (
              <div key={c.id} style={{ 
                padding: "12px 16px", 
                background: "rgba(0,0,0,0.02)", 
                borderRadius: 10, 
                borderLeft: `3px solid ${c.admin_only ? "var(--amber)" : "var(--violet)"}`,
                borderStyle: c.admin_only ? "dashed" : "solid",
                borderTop: "1px solid var(--border)",
                borderRight: "1px solid var(--border)",
                borderBottom: "1px solid var(--border)"
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", lineHeight: 1.4 }}>{c.text}</div>
                    <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <span>{new Date(c.ts).toLocaleString()}</span>
                      {c.admin_only && <span style={{ color: "var(--amber-text)", fontWeight: 700 }}>ADMIN ONLY</span>}
                      {c.code && <span>Course: {c.code}</span>}
                      <span>Type: {c.kind}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  );
}
