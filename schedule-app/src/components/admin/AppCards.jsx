// App: what students see, such as feature switches, content and the companion.
// `admin` is the shared state and actions from useAdminWorkspace.
import { diwaliDecorEnabled } from '../../../supabase/functions/_shared/diwali.js';
import { Flag, Save, Trash2, Search, RefreshCw, X, Sparkles, Pencil } from 'lucide-react';
import { safeUrl } from '../../lib/safeUrl.js';
import { REGISTRO_ATTENDANCE_URL, REGISTRO_FEEDBACK_URL } from '../../lib/registroSync.js';
import { WhatsNewPill, WhatsNewModal } from '../WhatsNew.jsx';
import { CORE_MODULES, FEATURE_FLAGS, FEATURE_FLAG_KEYS, REGISTRO_FLAGS } from './adminShared.js';
import { AdminActionBadge, CompanionAdmin } from './adminParts.jsx';

export function ContentHub({ admin }) {
  const {
    flags, openContent, qlEnd, qlStart, qlTitle, qlUrl, removeWithUndo, saveConfig, saveMsg, saving, setFlags,
    setOpenContent, setQlEnd, setQlStart, setQlTitle, setQlUrl, setUpdatePromptDesc, setUpdatePromptHighlights,
    setUpdatePromptTitle, setWnDesc, setWnEditingId, setWnEmoji, setWnPreviewOpen, setWnTitle, todayISO,
    updatePromptDesc, updatePromptHighlights, updatePromptTitle, wnDesc, wnEditingId, wnEmoji, wnPreviewOpen,
    wnTitle,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-broadcast content-hub" style={{ gridColumn: "1 / -1" }}>
      <div className="content-hub-hero">
        <div>
          <span className="content-hub-kicker"><Sparkles size={14} /> In-app content</span>
          <h2>App Content Hub</h2>
          <p>Manage feature notes, student links, and the message shown when a new app version is ready.</p>
        </div>
        <div className="content-hub-save-note"><Save size={15} /><span>Edits are staged until you save the admin configuration.</span></div>
      </div>
      <div className="content-hub-overview" aria-label="Content overview">
        <div className="content-hub-stat content-hub-stat--violet"><Sparkles size={17} /><strong>{(flags.whatsNew || []).length}</strong><span>Feature notes</span></div>
        <div className="content-hub-stat content-hub-stat--blue"><Flag size={17} /><strong>{(flags.quickLinks || []).filter(q => q.title && safeUrl(q.url) && q.start <= todayISO && q.end >= todayISO).length}</strong><span>Links live today</span></div>
        <div className="content-hub-stat content-hub-stat--live"><RefreshCw size={17} /><strong>{updatePromptTitle.trim() ? "Ready" : "Default"}</strong><span>Update message</span></div>
      </div>
    
      <div className="bcast-acc-stack content-hub-stack">
        {/* ── Content Section 1: What's New ── */}
        <div className="bcast-acc content-hub-panel content-hub-panel--violet" data-open={openContent.whatsNew}>
          <button
            type="button"
            className="bcast-acc-head"
            aria-expanded={openContent.whatsNew}
            onClick={() => setOpenContent(o => ({ ...o, whatsNew: !o.whatsNew }))}
            >
            <div className="bcast-acc-title">
              <Sparkles size={17} color="var(--violet)" />
              <span className="bcast-acc-name">What&rsquo;s New <small>Feature notes shown to students</small></span>
              {(flags.whatsNew || []).length > 0 && (
                <span className="bcast-acc-badge" style={{ background: "rgba(109,91,208,0.15)", color: "var(--violet)" }}>
                  {flags.whatsNew.length} entries
                </span>
              )}
            </div>
            <span className="bcast-acc-toggle">{openContent.whatsNew ? "▲" : "▼"}<em>{openContent.whatsNew ? "Collapse" : "Expand"}</em></span>
          </button>
    
          {openContent.whatsNew && (
            <div className="bcast-acc-body">
              <div className="content-hub-editor-head"><div><strong>{wnEditingId ? "Edit feature note" : "Write a feature note"}</strong><span>Short, specific updates work best in the student view.</span></div><span>Up to 10 notes</span></div>
              <div className="admin-field-row content-emoji-row">
                <div className="admin-field content-emoji-field">
                  <label>Emoji</label>
                  <input aria-label="Emoji" className="admin-input" value={wnEmoji} onChange={e => setWnEmoji(e.target.value)} placeholder="🔔" maxLength={4} />
                </div>
                <div className="admin-field">
                  <label>Feature Title</label>
                  <input aria-label="Feature Title" className="admin-input" value={wnTitle} onChange={e => setWnTitle(e.target.value)} placeholder="e.g. Class reminders are here" maxLength={60} />
                </div>
              </div>
              <div className="admin-field">
                <label>Description</label>
                <textarea className="admin-textarea" value={wnDesc} onChange={e => setWnDesc(e.target.value)} placeholder="e.g. Enable push on the Announcements tab to get pinged 15/30/60 min before your classes." rows={2} maxLength={200}></textarea>
              </div>
    
              {wnTitle.trim() && (
                <div className="content-hub-preview" style={{ marginTop: 2, marginBottom: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--muted)", display: "block", marginBottom: 6 }}>Student preview — click pill to test modal</span>
                  <WhatsNewPill
                    item={{ id: "preview", emoji: wnEmoji.trim(), title: wnTitle.trim(), desc: wnDesc.trim(), date: new Date().toISOString().split("T")[0] }}
                    count={1}
                    onOpen={() => setWnPreviewOpen(true)}
                  />
                </div>
              )}
              {wnPreviewOpen && (
                <WhatsNewModal
                  items={[{ id: "preview", emoji: wnEmoji.trim(), title: wnTitle.trim() || "Feature title", desc: wnDesc.trim(), date: new Date().toISOString().split("T")[0] }]}
                  onClose={() => setWnPreviewOpen(false)}
                />
              )}
    
              <div style={{ display: "flex", gap: 10 }}>
                <button className="admin-btn primary" onClick={() => {
                  if (!wnTitle.trim()) return alert("Feature title is required.");
                  if (wnEditingId) {
                    setFlags({
                      ...flags,
                      whatsNew: (flags.whatsNew || []).map(x => x.id === wnEditingId
                        ? { ...x, emoji: wnEmoji.trim(), title: wnTitle.trim(), desc: wnDesc.trim() }
                        : x)
                    });
                  } else {
                    const entry = {
                      id: Date.now().toString(),
                      date: new Date().toISOString().split("T")[0],
                      emoji: wnEmoji.trim(),
                      title: wnTitle.trim(),
                      desc: wnDesc.trim(),
                    };
                    setFlags({ ...flags, whatsNew: [entry, ...(flags.whatsNew || [])].slice(0, 10) });
                  }
                  setWnEmoji(""); setWnTitle(""); setWnDesc(""); setWnEditingId(null);
                }}>
                  <Sparkles size={14} /> {wnEditingId ? "Stage changes" : "Stage feature note"}
                </button>
                {wnEditingId && (
                  <button className="admin-btn outline" onClick={() => { setWnEmoji(""); setWnTitle(""); setWnDesc(""); setWnEditingId(null); }}>
                    Cancel
                  </button>
                )}
              </div>
    
              <div className="content-hub-list-head"><strong>Current notes</strong><span>Newest first · edit or remove before saving</span></div>
              <div className="content-hub-items">
                {(flags.whatsNew || []).map(w => (
                  <div key={w.id} className={`admin-list-item content-hub-list-item${w.id === wnEditingId ? " is-editing" : ""}`}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.emoji ? `${w.emoji} ` : ""}{w.title}</div>
                      <div style={{ fontSize: 11, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.date}{w.desc ? ` — ${w.desc}` : ""}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      <button onClick={() => { setWnEmoji(w.emoji || ""); setWnTitle(w.title || ""); setWnDesc(w.desc || ""); setWnEditingId(w.id); }} className="admin-btn outline" style={{ padding: "4px 8px" }} aria-label="Edit"><Pencil size={14} /></button>
                      <button onClick={() => {
                        if (!confirm(`Delete "What's New" entry "${w.title}"?`)) return;
                        setFlags({ ...flags, whatsNew: flags.whatsNew.filter(x => x.id !== w.id) });
                        if (wnEditingId === w.id) { setWnEmoji(""); setWnTitle(""); setWnDesc(""); setWnEditingId(null); }
                      }} className="admin-btn danger" style={{ padding: "4px 8px" }} aria-label="Delete"><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
                {(flags.whatsNew || []).length === 0 && <div className="content-hub-empty">No feature notes staged yet.</div>}
              </div>
            </div>
          )}
        </div>
    
        {/* ── Content Section 2: Dynamic Quick Links ── */}
        <div className="bcast-acc content-hub-panel content-hub-panel--blue" data-open={openContent.quickLinks}>
          <button
            type="button"
            className="bcast-acc-head"
            aria-expanded={openContent.quickLinks}
            onClick={() => setOpenContent(o => ({ ...o, quickLinks: !o.quickLinks }))}
            >
            <div className="bcast-acc-title">
              <Flag size={17} color="var(--blue-text)" />
              <span className="bcast-acc-name">Quick Links <small>Date-bound links in the student sidebar</small></span>
              {(flags.quickLinks || []).length > 0 && (
                <span className="bcast-acc-badge" style={{ background: "rgba(59,130,246,0.15)", color: "var(--blue-text)" }}>
                  {flags.quickLinks.length} total
                </span>
              )}
            </div>
            <span className="bcast-acc-toggle">{openContent.quickLinks ? "▲" : "▼"}<em>{openContent.quickLinks ? "Collapse" : "Expand"}</em></span>
          </button>
    
          {openContent.quickLinks && (
            <div className="bcast-acc-body">
              <div className="content-hub-editor-head"><div><strong>Add a student link</strong><span>Links appear only between the dates you set.</span></div><span>Order controls sidebar position</span></div>
              <div className="content-hub-form-grid">
                <div className="admin-field"><label htmlFor="content-link-title">Link title</label><input id="content-link-title" type="text" placeholder="e.g. Exam Portal" value={qlTitle} onChange={e => setQlTitle(e.target.value)} className="admin-input" maxLength={80} /></div>
                <div className="admin-field"><label htmlFor="content-link-url">Destination URL</label><input id="content-link-url" type="url" placeholder="https://..." value={qlUrl} onChange={e => setQlUrl(e.target.value)} className="admin-input" /></div>
              </div>
              <div className="content-hub-date-row">
                <div className="admin-field"><label htmlFor="content-link-start">Start date</label><input id="content-link-start" type="date" value={qlStart} onChange={e => setQlStart(e.target.value)} className="admin-input" /></div>
                <div className="admin-field"><label htmlFor="content-link-end">End date <span className="admin-optional">Inclusive</span></label><input id="content-link-end" type="date" value={qlEnd} onChange={e => setQlEnd(e.target.value)} className="admin-input" min={qlStart || undefined} /></div>
                <button type="button" className="admin-btn primary" onClick={() => {
                  if (!qlTitle.trim() || !qlUrl.trim() || !qlStart || !qlEnd) return alert("Fill all link fields.");
                  if (qlEnd < qlStart) return alert("End date must be on or after the start date.");
                  const safe = safeUrl(qlUrl);
                  if (!safe) return alert("That URL isn't allowed — links must start with http://, https:// or mailto:.");
                  const newItem = { id: Date.now().toString(), title: qlTitle.trim(), url: safe, start: qlStart, end: qlEnd };
                  setFlags({...flags, quickLinks: [...(flags.quickLinks || []), newItem]});
                  setQlTitle(""); setQlUrl(""); setQlStart(""); setQlEnd("");
                }}>
                  Stage link
                </button>
              </div>
    
              <div className="content-hub-list-head"><strong>Sidebar order</strong><span>Move links up or down before saving</span></div>
              <div className="content-hub-items">
                {(flags.quickLinks || []).map((ql, idx) => (
                  <div key={ql.id} className="admin-list-item content-hub-list-item">
                    <span className="content-hub-order">{idx + 1}</span>
                    <div className="content-hub-link-info">
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{ql.title}</div>
                      <div className="content-hub-link-url">{ql.url}</div>
                      <div className="content-hub-link-dates">{ql.start} → {ql.end} <span className={`content-hub-link-state ${todayISO < ql.start ? "is-upcoming" : todayISO > ql.end ? "is-expired" : "is-live"}`}>{todayISO < ql.start ? "Upcoming" : todayISO > ql.end ? "Expired" : "Live"}</span></div>
                    </div>
                    <div className="content-hub-row-actions">
                      <button onClick={() => {
                        if(idx === 0) return;
                        const next = [...flags.quickLinks];
                        [next[idx-1], next[idx]] = [next[idx], next[idx-1]];
                        setFlags({...flags, quickLinks: next});
                      }} disabled={idx === 0} aria-label={`Move ${ql.title} up`} className="admin-btn outline" style={{ padding: "4px 8px", opacity: idx === 0 ? 0.3 : 1 }}>↑</button>
                      <button onClick={() => {
                        if(idx === flags.quickLinks.length - 1) return;
                        const next = [...flags.quickLinks];
                        [next[idx+1], next[idx]] = [next[idx], next[idx+1]];
                        setFlags({...flags, quickLinks: next});
                      }} disabled={idx === flags.quickLinks.length - 1} aria-label={`Move ${ql.title} down`} className="admin-btn outline" style={{ padding: "4px 8px", opacity: idx === flags.quickLinks.length - 1 ? 0.3 : 1 }}>↓</button>
                      <button onClick={() => {
                        const prev = flags.quickLinks;
                        setFlags({...flags, quickLinks: prev.filter(x => x.id !== ql.id)});
                        removeWithUndo("Quick link removed", () => setFlags(f => ({ ...f, quickLinks: prev })));
                      }} className="admin-btn danger" aria-label={`Remove ${ql.title}`} style={{ padding: "4px 8px" }}><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
                {(flags.quickLinks || []).length === 0 && <div className="content-hub-empty">No quick links staged yet.</div>}
              </div>
            </div>
          )}
        </div>
    
        {/* ── Content Section 3: Update Prompt Text ── */}
        <div className="bcast-acc content-hub-panel content-hub-panel--live" data-open={openContent.updatePrompt}>
          <button
            type="button"
            className="bcast-acc-head"
            aria-expanded={openContent.updatePrompt}
            onClick={() => setOpenContent(o => ({ ...o, updatePrompt: !o.updatePrompt }))}
            >
            <div className="bcast-acc-title">
              <RefreshCw size={17} color="var(--live-text)" />
              <span className="bcast-acc-name">Update Prompt <small>Message shown when a new version is available</small></span>
            </div>
            <span className="bcast-acc-toggle">{openContent.updatePrompt ? "▲" : "▼"}<em>{openContent.updatePrompt ? "Collapse" : "Expand"}</em></span>
          </button>
    
          {openContent.updatePrompt && (
            <div className="bcast-acc-body">
              <div className="content-hub-editor-head"><div><strong>Version update message</strong><span>Shown when a new version is ready to refresh.</span></div><span>Live preview below</span></div>
              <div className="admin-field">
                <label>Title</label>
                <input aria-label="Title" className="admin-input" value={updatePromptTitle} onChange={e => setUpdatePromptTitle(e.target.value)} placeholder="TermFlow just got better" />
              </div>
              <div className="admin-field">
                <label>Description</label>
                <textarea className="admin-textarea" value={updatePromptDesc} onChange={e => setUpdatePromptDesc(e.target.value)} placeholder="A fresh version is cached..." rows={2}></textarea>
              </div>
              <div className="admin-field">
                <label>Highlights (one per line)</label>
                <textarea className="admin-textarea" value={updatePromptHighlights} onChange={e => setUpdatePromptHighlights(e.target.value)} placeholder="Faster load times&#10;New features..." rows={3}></textarea>
              </div>
    
              {/* Live preview */}
              <div className="content-hub-preview" style={{ marginTop: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.5px" }}>Live Toast Preview</span>
                  <button
                    type="button"
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent("sw-update-available", {
                        detail: { updateSW: () => alert("Test refresh triggered! (In production this reloads the app with the new version)") }
                      }));
                    }}
                    className="admin-btn outline"
                    style={{ fontSize: 11.5, padding: "4px 10px", color: "var(--violet)" }}
                  >
                    <Sparkles size={13} /> Test Toast on Screen
                  </button>
                </div>
    
                <div className="sw-update-preview-box" style={{
                  position: "relative",
                  width: "100%",
                  background: "linear-gradient(160deg, rgba(26, 26, 46, 0.96) 0%, rgba(22, 33, 62, 0.96) 100%)",
                  border: "1px solid rgba(109, 91, 208, 0.35)",
                  borderRadius: 14,
                  padding: "12px 14px",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.25)"
                }}>
                  <div className="sw-update-toast-icon" style={{ flexShrink: 0 }}>
                    <RefreshCw size={16} color="#fff" strokeWidth={2.5} className="sw-update-spin-icon" />
                  </div>
                  <div className="sw-update-toast-text" style={{ flex: 1, minWidth: 0 }}>
                    <span className="sw-update-toast-title" style={{ color: "#fff", fontWeight: 700, fontSize: "13px", display: "block" }}>
                      {updatePromptTitle.trim() || "TermFlow just got better"}
                    </span>
                    <span className="sw-update-toast-desc" style={{ color: "rgba(255, 255, 255, 0.65)", fontSize: "11.5px", display: "block" }}>
                      {updatePromptDesc.trim() || "A new version is available."}
                    </span>
                    {updatePromptHighlights.trim() && (
                      <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {updatePromptHighlights.split("\n").filter(l => l.trim()).map((h, i) => (
                          <span key={i} style={{
                            background: "rgba(109, 91, 208, 0.3)",
                            border: "1px solid rgba(109, 91, 208, 0.5)",
                            color: "rgba(255, 255, 255, 0.9)",
                            fontSize: "10.5px",
                            fontWeight: 600,
                            padding: "1px 7px",
                            borderRadius: 6
                          }}>
                            ✨ {h.trim()}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button type="button" className="sw-update-toast-refresh" style={{ pointerEvents: "none", fontSize: 12, padding: "4px 10px" }}>
                    Refresh
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="content-hub-footer">
        <p>Feature notes, links, and update text are saved with the rest of the admin configuration.</p>
        <button type="button" className="admin-btn primary" onClick={() => saveConfig()} disabled={saving}><Save size={15} /> {saving ? "Saving…" : "Save admin configuration"}</button>
      </div>
      {saveMsg && <p className="content-hub-save-message" role="status">{saveMsg}</p>}
    </section>
  );
}

export function FeatureSwitches({ admin }) {
  const { flagSearch, flags, isReadOnlyAdmin, originalFlags, setFlagSearch, setFlags } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-system system-control-card system-switches-card">
      {(() => {
        const live = originalFlags || {};
        // Flipping a switch back restores the exact live value (including
        // "unset"), so the staged-change count drops back to zero.
        const setTop = (key, on, wasOn) => {
          const next = { ...flags };
          if (on !== wasOn) next[key] = on;
          else if (key in live) next[key] = live[key];
          else delete next[key];
          setFlags(next);
        };
        const setFeature = (key, on, wasOn) => {
          const features = { ...(flags.features || {}) };
          if (on !== wasOn) features[key] = on;
          else if (live.features && key in live.features) features[key] = live.features[key];
          else delete features[key];
          const next = { ...flags, features };
          if (!Object.keys(features).length && !("features" in live)) delete next.features;
          setFlags(next);
        };
        const groups = [
          {
            id: "core", title: "Core modules", note: "Kill switches — off hides the module for every student.",
            items: CORE_MODULES.map(m => { const was = m.key === 'diwaliDecor' ? diwaliDecorEnabled(live) : live.features?.[m.key] !== false; return { ...m, id: `features.${m.key}`, on: m.key === 'diwaliDecor' ? diwaliDecorEnabled(flags) : flags.features?.[m.key] !== false, was, set: on => setFeature(m.key, on, was) }; }),
          },
          {
            id: "social", title: "Social features", note: "Pieces of the Friends experience that can be switched off individually.",
            items: FEATURE_FLAGS.map(f => ({ ...f, id: f.key, on: flags[f.key] !== false, was: live[f.key] !== false, set: on => setTop(f.key, on, live[f.key] !== false) })),
          },
          {
            id: "registro", title: "Registro sync", note: "Controls for EDTEX Registro copy-paste, 1-click bookmarklet & feedback warnings.",
            items: REGISTRO_FLAGS.map(f => ({ ...f, id: f.key, on: flags[f.key] !== false, was: live[f.key] !== false, set: on => setTop(f.key, on, live[f.key] !== false) })),
          },
          {
            id: "other", title: "Other flags", note: "Remaining on/off values found in the config.",
            items: Object.keys(flags)
              .filter(k => typeof flags[k] === "boolean" && !FEATURE_FLAG_KEYS.has(k) && k !== "maintenanceMode" && k !== "dispatchEnabled")
              .map(k => ({ key: k, label: k, id: k, on: !!flags[k], was: !!live[k], set: on => setTop(k, on, !!live[k]) })),
          },
        ];
        const q = flagSearch.trim().toLowerCase();
        const all = groups.flatMap(g => g.items);
        const onCount = all.filter(i => i.on).length;
        const changed = all.filter(i => i.on !== i.was).length;
        const shown = groups
          .map(g => ({ ...g, items: q ? g.items.filter(i => `${i.label} ${i.id} ${i.hint || ""}`.toLowerCase().includes(q)) : g.items }))
          .filter(g => g.items.length);
        return (
          <>
            <div className="system-card-head">
              <div>
                <h2><Flag size={20} color="var(--violet)" /> Feature switches <AdminActionBadge mode="staged" /></h2>
                <p className="admin-subtext">{onCount} of {all.length} on{changed ? ` · ${changed} changed, not deployed yet` : ""}. Switches only reach students after you deploy.</p>
              </div>
              <label className="admin-search-control system-switch-search"><Search size={15} /><input value={flagSearch} onChange={e => setFlagSearch(e.target.value)} placeholder="Find a switch…" aria-label="Search feature switches" />{flagSearch && <button type="button" onClick={() => setFlagSearch("")} aria-label="Clear switch search"><X size={14} /></button>}</label>
            </div>
            <fieldset className="admin-readonly-group" disabled={isReadOnlyAdmin}>
              {shown.length === 0 ? (
                <div className="admin-empty">No switch matches “{flagSearch.trim()}”.</div>
              ) : (
                <div className="system-switch-groups">
                  {shown.map(g => (
                    <div key={g.id} className="system-switch-group">
                      <div className="system-switch-group-head"><span className="system-kicker">{g.title}</span><small>{g.note}</small></div>
                      {g.items.map(item => (
                        <label key={item.id} className={`system-switch${item.on !== item.was ? " is-changed" : ""}`}>
                          <span className="system-switch-copy">
                            <strong>{item.label}{item.on !== item.was && <i className="system-switch-dot" title="Changed — not deployed yet" aria-label="Changed, not deployed yet" />}</strong>
                            {item.hint && <small>{item.hint}</small>}
                            <code>{item.id}</code>
                          </span>
                          <span className="admin-toggle"><input type="checkbox" checked={item.on} onChange={e => item.set(e.target.checked)} /><span className="slider" /></span>
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </fieldset>
          </>
        );
      })()}
    </section>
  );
}

export function Experiments({ admin }) {
  const {
    abDeleteKey, abTestName, abTestRollout, flags, isReadOnlyAdmin, setAbDeleteKey, setAbTestName,
    setAbTestRollout, setFlags,
  } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-experiments-card">
      <h2><Flag size={20} color="var(--blue-text)" /> A/B Testing <AdminActionBadge mode="staged" /></h2>
      <p className="admin-subtext">Percentage rollouts stored in config. Changes are staged until you deploy.</p>
      <fieldset className="admin-readonly-group" disabled={isReadOnlyAdmin}>
        <form className="system-ab-add" onSubmit={e => {
          e.preventDefault();
          const key = abTestName.trim().toLowerCase().replace(/\s+/g, "_");
          if (!key) return;
          setFlags({ ...flags, abTests: { ...(flags.abTests || {}), [key]: { name: abTestName.trim(), rollout: abTestRollout, active: true } } });
          setAbTestName(""); setAbTestRollout(50);
        }}>
          <div className="admin-field">
            <label htmlFor="system-ab-name">Experiment name</label>
            <input id="system-ab-name" className="admin-input" value={abTestName} onChange={e => setAbTestName(e.target.value)} placeholder="e.g. new_home_v4" />
          </div>
          <div className="admin-field system-ab-pct">
            <label htmlFor="system-ab-rollout">Rollout %</label>
            <input id="system-ab-rollout" type="number" min={0} max={100} className="admin-input" value={abTestRollout} onChange={e => setAbTestRollout(Math.min(100, Math.max(0, Number(e.target.value))))} />
          </div>
          <button type="submit" className="admin-btn primary" disabled={!abTestName.trim()}>Add</button>
        </form>
        <div className="system-ab-list">
          {Object.keys(flags.abTests || {}).length === 0 ? (
            <div className="admin-empty">No experiments yet.</div>
          ) : Object.entries(flags.abTests || {}).map(([key, exp]) => {
            const rollout = Math.min(100, Math.max(0, Number(exp.rollout) || 0));
            const setRollout = value => setFlags({ ...flags, abTests: { ...flags.abTests, [key]: { ...exp, rollout: Math.min(100, Math.max(0, Number(value) || 0)) } } });
            return (
              <div key={key} className="system-ab-row">
                <div className="system-ab-top">
                  <div><strong>{exp.name || key}</strong><code>{key}</code></div>
                  {abDeleteKey === key ? (
                    <span className="system-btn-row">
                      <button type="button" className="admin-btn" onClick={() => setAbDeleteKey(null)}>Keep</button>
                      <button type="button" className="admin-btn danger" onClick={() => { const next = { ...flags.abTests }; delete next[key]; setFlags({ ...flags, abTests: next }); setAbDeleteKey(null); }}>Delete</button>
                    </span>
                  ) : (
                    <button type="button" className="system-icon-btn" onClick={() => setAbDeleteKey(key)} aria-label={`Delete experiment ${exp.name || key}`}><Trash2 size={14} /></button>
                  )}
                </div>
                <div className="system-ab-control">
                  <input type="range" min={0} max={100} step={5} value={rollout} onChange={e => setRollout(e.target.value)} aria-label={`Rollout for ${exp.name || key}`} style={{ "--fill": `${rollout}%` }} />
                  <input type="number" min={0} max={100} className="admin-input system-ab-num" value={rollout} onChange={e => setRollout(e.target.value)} aria-label={`Rollout percent for ${exp.name || key}`} />
                  <span>%</span>
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}

export function ReleaseControls({ admin }) {
  const { flags, isReadOnlyAdmin, setFlags } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-experience-card">
      <h2><Sparkles size={20} color="var(--blue-text)" /> Release &amp; Presentation <AdminActionBadge mode="staged" /></h2>
      <p className="admin-subtext">Cohort-wide releases and how the home screen looks.</p>
      <fieldset className="admin-readonly-group" disabled={isReadOnlyAdmin}>
      {(() => {
        const WRAPPED_MIN_DATE = "2026-12-14"; // hard floor (last week of Term V) — mirrored in App.jsx gating
        const todayStr = new Date().toISOString().split("T")[0];
        const rel = flags.wrappedReleaseDate || "";
        const effective = rel && rel < WRAPPED_MIN_DATE ? WRAPPED_MIN_DATE : rel;
        const live = rel && todayStr >= effective;
        const status = !rel
          ? "Not scheduled — students can't see Wrapped yet."
          : live
            ? `Live for the cohort since ${effective}.`
            : `Scheduled — goes live on ${effective}.`;
        return (
          <div className="system-subsection">
            <div className="system-subhead"><label className="system-kicker" htmlFor="system-wrapped-date">TermFlow Wrapped release</label></div>
            <div className={`system-status-line is-${live ? "ok" : rel ? "watch" : "muted"}`} role="status"><span aria-hidden="true" />{status}</div>
            <div className="system-btn-row">
              <input id="system-wrapped-date" type="date" className="admin-input system-date-input" min={WRAPPED_MIN_DATE} value={rel} onChange={e => setFlags({ ...flags, wrappedReleaseDate: e.target.value || null })} />
              <button type="button" className="admin-btn outline" onClick={() => setFlags({ ...flags, wrappedReleaseDate: todayStr > WRAPPED_MIN_DATE ? todayStr : WRAPPED_MIN_DATE })} title="Release immediately (or on 14 Dec 2026 if that hasn't arrived yet)">Push now</button>
              {rel && <button type="button" className="admin-btn" onClick={() => setFlags({ ...flags, wrappedReleaseDate: null })}>Unschedule</button>}
            </div>
            <small className="system-help">Earliest release is 14 Dec 2026 — earlier dates are clamped. It also unlocks automatically in the last week of Term V (14–20 Dec).</small>
          </div>
        );
      })()}
      <div className="system-subsection">
        <div className="system-subhead"><label className="system-kicker" htmlFor="system-hero-backdrop">Hero backdrop</label></div>
        <select id="system-hero-backdrop" className="admin-input" value={flags.heroBackdrop || "swap"} onChange={e => setFlags({ ...flags, heroBackdrop: e.target.value })}>
          <option value="none">None (remove background)</option>
          <option value="swap">Swap on alternate days (default)</option>
          <option value="v2">Static (V2 image)</option>
          <option value="v3">Static (V3 image)</option>
        </select>
      </div>
      <div className="system-subsection">
        <div className="system-subhead">
          <span className="system-kicker">Registro portal URLs</span>
          {(flags.registroAttendanceUrl || flags.registroFeedbackUrl) && (
            <button
              type="button"
              className="admin-btn outline"
              style={{ padding: "3px 9px", fontSize: 11 }}
              onClick={() => {
                const next = { ...flags };
                delete next.registroAttendanceUrl;
                delete next.registroFeedbackUrl;
                setFlags(next);
              }}
            >
              Reset defaults
            </button>
          )}
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          <div>
            <label htmlFor="system-reg-att-url" style={{ display: "block", fontSize: 11.5, marginBottom: 4, color: "var(--muted)" }}>
              Attendance URL
            </label>
            <input
              id="system-reg-att-url"
              type="url"
              className="admin-input"
              value={flags.registroAttendanceUrl || ""}
              placeholder={REGISTRO_ATTENDANCE_URL}
              onChange={e => {
                const val = e.target.value;
                const next = { ...flags };
                if (val) next.registroAttendanceUrl = val;
                else delete next.registroAttendanceUrl;
                setFlags(next);
              }}
            />
          </div>
          <div>
            <label htmlFor="system-reg-fb-url" style={{ display: "block", fontSize: 11.5, marginBottom: 4, color: "var(--muted)" }}>
              Course feedback URL
            </label>
            <input
              id="system-reg-fb-url"
              type="url"
              className="admin-input"
              value={flags.registroFeedbackUrl || ""}
              placeholder={REGISTRO_FEEDBACK_URL}
              onChange={e => {
                const val = e.target.value;
                const next = { ...flags };
                if (val) next.registroFeedbackUrl = val;
                else delete next.registroFeedbackUrl;
                setFlags(next);
              }}
            />
          </div>
        </div>
        <small className="system-help">Leave blank to use the default IIM Sambalpur Registro URLs. Deploy to push changes to students.</small>
      </div>
      </fieldset>
    </section>
  );
}

export function CompanionCard({ admin }) {
  const { admin_id, flags, isReadOnlyAdmin, originalFlags, requestAdminConfirmation, setFlags } = admin;
  return (
    <CompanionAdmin flags={flags} setFlags={setFlags} originalFlags={originalFlags} readOnly={isReadOnlyAdmin} adminId={admin_id} requestConfirm={requestAdminConfirmation} />
  );
}
