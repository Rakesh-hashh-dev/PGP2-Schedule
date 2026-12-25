// Settings: access, backups, maintenance and the danger zone.
// `admin` is the shared state and actions from useAdminWorkspace.
import {
  Users, Trash2, ShieldAlert, Check, RefreshCw, AlertTriangle, Clock, Database, FileText, X, BellRing, CloudOff,
  Shield, Activity, ChevronRight, Download, Zap,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { ROLE_DESCRIPTIONS } from '../../lib/adminRoles.js';
import snapshotMeta from '../../data/snapshot-meta.json';
import { stageConfigSnapshot } from '../../lib/configHistory.js';
import { LOAD_NOW, nextOccurrence, presetDateTime } from './adminShared.js';
import { AdminActionBadge, AdminScheduledPublications, Avatar, ConfigHistoryPanel } from './adminParts.jsx';

export function SystemConsole({ admin }) {
  const {
    _exportConfigJSON, changesCount, checkApiHealth, configDrift, flags, healthChecking, openReviewChanges,
    presentAdmins, systemOverview,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-system system-ops-console" id="system-overview" style={{ gridColumn: "1 / -1" }}>
      <div className="system-ops-head"><div><span className="system-ops-eyebrow">Platform operations</span><h2><ShieldAlert size={20} color="var(--violet)" /> System command centre</h2><p className="admin-subtext">A practical read of what is live, what is staged, and the safest next move.</p></div><div className={`system-ops-status ${systemOverview.items.some(item => item.tone === "risk") ? "is-watch" : ""}`}><span /> {systemOverview.items.some(item => item.tone === "risk") ? "Attention needed" : "Controls ready"}</div></div>
      <div className="system-ops-metrics"><div><strong>{changesCount}</strong><span>staged changes</span></div><div><strong>{configDrift.total}</strong><span>config drift items</span></div><div><strong>{(flags.scheduledConfigDeploys || []).length}</strong><span>scheduled deploys</span></div><div className={snapshotMeta.status === "success" ? "is-healthy" : "is-risk"}><strong>{snapshotMeta.status === "success" ? "OK" : "!"}</strong><span>snapshot automation</span></div></div>
      <div className="system-state-strip"><span><Shield size={15} /> Access <strong>{systemOverview.maintenance}</strong></span><span><Activity size={15} /> Automation <strong>{systemOverview.staleJobs ? `${systemOverview.staleJobs} issue${systemOverview.staleJobs === 1 ? "" : "s"}` : "healthy from last check"}</strong></span><span><Users size={15} /> Presence <strong>{presentAdmins.length || 1} admin{presentAdmins.length === 1 ? "" : "s"} online</strong></span></div>
      {systemOverview.items.length > 0 && <div className="system-attention-queue">{systemOverview.items.map(item => <div className={`system-attention-row is-${item.tone}`} key={item.id}><span aria-hidden="true" /><div><strong>{item.title}</strong><small>{item.detail}</small></div><button type="button" className="admin-btn outline" onClick={item.onClick}>{item.action}<ChevronRight size={14} /></button></div>)}</div>}
      <div className="system-ops-actions"><button type="button" className="admin-btn outline" onClick={checkApiHealth} disabled={healthChecking}><Activity size={14} /> {healthChecking ? "Checking…" : "Check services"}</button><button type="button" className="admin-btn outline" onClick={_exportConfigJSON}><Download size={14} /> Export config</button><button type="button" className="admin-btn outline" onClick={openReviewChanges} disabled={!changesCount}><FileText size={14} /> Review staged changes</button></div>
      <div className="system-legend" aria-label="What the badges mean"><span><AdminActionBadge mode="live" /> applies the moment you click</span><span><AdminActionBadge mode="staged" /> waits for Review &amp; Deploy</span><span><AdminActionBadge mode="scheduled" /> publishes at a set time</span></div>
    </section>
  );
}

export function ScheduledPublicationsCard({ admin }) {
  const { myRole } = admin;
  return (
    <AdminScheduledPublications role={myRole} />
  );
}

export function ConfigHistoryCard({ admin }) {
  const {
    changesCount, configHistory, flags, isReadOnlyAdmin, originalFlags, setFeedbackFlashes, setFlags,
    setUpdatePromptDesc, setUpdatePromptHighlights, setUpdatePromptTitle,
  } = admin;
  return (
    <ConfigHistoryPanel history={configHistory} liveFlags={originalFlags} hasStagedChanges={changesCount > 0} isReadOnly={isReadOnlyAdmin} onStage={entry => {
      const next = stageConfigSnapshot(entry.flags, originalFlags || flags);
      setFlags(next);
      setFeedbackFlashes(next.feedbackFlashes || []);
      setUpdatePromptTitle(next.updatePrompt?.title || "");
      setUpdatePromptDesc(next.updatePrompt?.desc || "");
      setUpdatePromptHighlights((next.updatePrompt?.highlights || []).join("\n"));
    }} />
  );
}

export function BackupCard({ admin }) {
  const {
    _exportConfigJSON, allUsers, auditLogs, configFileRef, configHistory, exportCsv, feedbackList,
    handleImportConfig, isReadOnlyAdmin,
  } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-backup-card">
      <h2><Download size={20} color="var(--blue-text)" /> Backup &amp; Export</h2>
      <p className="admin-subtext">Download the live config or the admin data loaded on this page. An imported config only loads into the editor — review and deploy to apply it.</p>
      <div className="system-backup-group">
        <span className="system-kicker">Configuration · JSON</span>
        <div className="system-btn-row">
          <button type="button" className="admin-btn outline" onClick={_exportConfigJSON}><Download size={15} /> Export config</button>
          <button type="button" className="admin-btn outline" disabled={isReadOnlyAdmin} onClick={() => configFileRef.current?.click()}><FileText size={15} /> Import config</button>
          <input ref={configFileRef} type="file" accept="application/json,.json" onChange={handleImportConfig} hidden />
        </div>
      </div>
      <div className="system-backup-group">
        <span className="system-kicker">Data · CSV</span>
        <div className="system-btn-row">
          <button type="button" className="admin-btn outline" onClick={() => exportCsv("users.csv", ["user_id", "name", "last_seen_at", "courses"], allUsers.map(u => [u.user_id, u.name, u.last_seen_at || "", Object.keys(u.courses || {}).filter(c => !c.startsWith("_")).join(";")]))} disabled={allUsers.length === 0}>Users <span className="system-count">{allUsers.length}</span></button>
          <button type="button" className="admin-btn outline" onClick={() => exportCsv("feedback.csv", ["created_at", "status", "user_id", "message"], feedbackList.map(f => [f.created_at, f.status, f.user_id || "", f.message]))} disabled={feedbackList.length === 0}>Feedback <span className="system-count">{feedbackList.length}</span></button>
          <button type="button" className="admin-btn outline" onClick={() => exportCsv("audit_logs.csv", ["created_at", "action", "admin_id", "details"], auditLogs.map(l => [l.created_at, l.action, l.admin_id, JSON.stringify(l.details || {})]))} disabled={auditLogs.length === 0}>Audit logs <span className="system-count">{auditLogs.length}</span></button>
        </div>
      </div>
      {configHistory.length > 0 && (
        <button type="button" className="system-link-btn" onClick={() => document.querySelector(".config-history-card")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          Need to roll back? Open config history <ChevronRight size={14} />
        </button>
      )}
    </section>
  );
}

export function ConfigDriftCard({ admin }) {
  const { configDrift } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-drift-card" style={{ display: "flex", flexDirection: "column" }}>
      <h2><Database size={20} color="var(--blue-text)" /> Config Drift</h2>
      <p className="admin-subtext">How far the live cloud config has drifted from the timetable baked into the app at build time. High counts mean students are downloading a lot of overrides — consider a snapshot rebuild.</p>
      <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>
        Snapshot baked {snapshotMeta.ts ? new Date(snapshotMeta.ts).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"} · {snapshotMeta.classes || "?"} classes
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 10 }}>
        {[
          { label: "Class overrides", n: configDrift.overrideClasses, sub: `${configDrift.overrideDays} day(s)` },
          { label: "Announcements", n: configDrift.announcements, sub: "scheduled" },
          { label: "Quick links", n: configDrift.quickLinks, sub: "active" },
        ].map(s => (
          <div key={s.label} style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ fontSize: 24, fontWeight: 800, fontFamily: "var(--display)", color: s.n > 0 ? "var(--text)" : "var(--muted)" }}>{s.n}</div>
            <div style={{ fontSize: 12, fontWeight: 700 }}>{s.label}</div>
            <div style={{ fontSize: 11, color: "var(--muted)" }}>{s.sub}</div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 12, marginTop: 12, color: configDrift.total > 0 ? "var(--amber)" : "var(--live)", display: "flex", alignItems: "center", gap: 6 }}>
        {configDrift.total > 0
          ? <><AlertTriangle size={14} /> Live config adds {configDrift.total} item(s) on top of the bundle.</>
          : <><Check size={14} /> Live config matches the bundled snapshot.</>}
      </div>
    </section>
  );
}

export function SnapshotCard({ admin }) {
  const { rebuildMsg, rebuilding, triggerSnapshotRebuild } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-snapshot-card">
      <h2><Database size={20} color="var(--violet)" /> Bundled Snapshot</h2>
      <p className="admin-subtext">
        Fallback timetable baked into the app at build time. Regenerated automatically from the live sheet on every deploy.
      </p>
      <div className="admin-danger-row">
        <div>
          <strong style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
            {snapshotMeta.status === "success" ? (
              <><Check size={15} color="var(--live, #2ecc71)" /> Automation passed</>
            ) : (
              <><AlertTriangle size={15} color="var(--danger, #e74c3c)" /> Automation failed</>
            )}
          </strong>
          <span className="admin-subtext" style={{ margin: 0 }}>
            {snapshotMeta.status === "success" ? (
              <>Generated {new Date(snapshotMeta.ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {snapshotMeta.classes} classes · {snapshotMeta.courses} courses · term {snapshotMeta.termStart} → {snapshotMeta.termEnd}</>
            ) : (
              <>
                {snapshotMeta.error || "Feed unreachable at build time"} — serving snapshot from{" "}
                {snapshotMeta.lastSuccessTs ? new Date(snapshotMeta.lastSuccessTs).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "an older build"}
              </>
            )}
          </span>
        </div>
        <button className="admin-btn outline" onClick={triggerSnapshotRebuild} disabled={rebuilding}>
          <RefreshCw size={14} className={rebuilding ? "spin-icon" : ""} /> Rebuild
        </button>
      </div>
      {rebuildMsg && (
        <span className={`admin-save-msg ${rebuildMsg.startsWith("Failed") ? "error" : "success"}`} style={{ display: "block", marginTop: 8 }}>
          {rebuildMsg}
        </span>
      )}
    </section>
  );
}

export function AdminRolesCard({ admin }) {
  const {
    adminRoster, admin_id, allUsers, canManageRoles, requestRevokeAdminRole, roleExpiresAt, roleQuery,
    roleTarget, roleUserId, roleValue, saveAdminRole, setRoleExpiresAt, setRoleUserId, setRoleValue,
  } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-roles-card">
      <h2><ShieldAlert size={20} color="var(--violet)" /> Admin Roles <AdminActionBadge mode="live" /></h2>
      <p className="admin-subtext">Anyone with a role can open Admin Tools. A Monitor can see everything but change nothing; a Superadmin has full access. Access refreshes when they return to the app or within a minute while it is open. You can also set a role from any user's detail panel.</p>
      {!canManageRoles && <p className="admin-subtext" style={{ color: "var(--amber-text)" }}>Only a Superadmin can grant or remove roles.</p>}
      <fieldset className="admin-readonly-group" disabled={!canManageRoles}>
      <div className="admin-field-row" style={{ alignItems: "flex-end" }}>
        <div className="admin-field" style={{ flex: 2 }}>
          <label htmlFor="admin-role-target">Email or user ID</label>
          <input id="admin-role-target" className="admin-input" value={roleUserId} onChange={e => setRoleUserId(e.target.value)} placeholder="name@iimsambalpur.ac.in" autoComplete="off" />
        </div>
        <div className="admin-field" style={{ flex: 1 }}>
          <label htmlFor="admin-role-value">Role</label>
          <select id="admin-role-value" aria-describedby="admin-role-permissions" className="admin-input" value={roleValue} onChange={e => setRoleValue(e.target.value)}>
            <option value="monitor">Monitor</option>
            <option value="superadmin">Superadmin</option>
            <option value="schedule_editor">Schedule Editor</option>
            <option value="communications_editor">Communications Editor</option>
            <option value="moderator">Moderator</option>
          </select>
          <small id="admin-role-permissions">{ROLE_DESCRIPTIONS[roleValue]}</small>
        </div>
        <div className="admin-field" style={{ flex: 1 }}>
          <label htmlFor="admin-role-expiry">Expires (optional)</label>
          <input
            id="admin-role-expiry"
            type="datetime-local"
            className="admin-input"
            value={roleExpiresAt}
            onChange={e => setRoleExpiresAt(e.target.value)}
            min={new Date().toISOString().slice(0, 16)}
          />
          <small>Leave blank for permanent</small>
        </div>
        <button className="admin-btn primary" style={{ flex: "0 0 auto", marginBottom: 10 }} onClick={saveAdminRole} disabled={!roleTarget}>Grant</button>
      </div>
      {roleQuery && (
        <p className="admin-subtext" style={{ margin: "-4px 0 8px" }} aria-live="polite">
          {roleTarget
            ? <>Will grant to <strong>{roleTarget.name || roleTarget.email || roleTarget.user_id}</strong>{roleTarget.email && roleTarget.name ? ` (${roleTarget.email})` : ""}{adminRoster.some(r => r.user_id === roleTarget.user_id) ? " — replaces their current role" : ""}</>
            : "No TermFlow account matches. They need to sign in to TermFlow once before they can be granted a role."}
        </p>
      )}
      </fieldset>
      <div className="system-roster">
        <div className="system-subhead"><span className="system-kicker">Current admins</span><small>{adminRoster.length} with a role</small></div>
        {adminRoster.length === 0 ? (
          <div className="admin-empty">No admin roles assigned.</div>
        ) : adminRoster.map(({ user_id: id, role, expires_at }) => {
          const u = allUsers.find(x => x.user_id === id);
          const expiry = expires_at || null;
          const isExpired = expiry && new Date(expiry) < new Date();
          return (
            <div key={id} className={`system-roster-row ${isExpired ? "is-expired" : ""}`}>
              <Avatar name={u?.name || id} email={u?.email || id} />
              <div className="system-roster-who">
                <strong>{u?.name || id}{id === admin_id && <span className="system-you">You</span>}</strong>
                <code>{u?.email || id}</code>
              </div>
              <span className={`system-role-pill is-${role}`}>{role}</span>
              {expiry ? (
                <span className={`system-role-expiry ${isExpired ? "is-expired" : ""}`}>
                  {isExpired
                    ? `Expired ${new Date(expiry).toLocaleDateString("en-IN")}`
                    : `Until ${new Date(expiry).toLocaleDateString("en-IN")}`}
                </span>
              ) : (
                <span className="system-role-expiry is-permanent">No expiry</span>
              )}
              <button type="button" onClick={() => requestRevokeAdminRole(id)} disabled={!canManageRoles} className="system-icon-btn is-danger" aria-label={`Remove admin access for ${u?.name || id}`}><Trash2 size={14} /></button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function SignInLog({ admin }) {
  const { allUsers, loginAuditLog } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-audit-card">
      <h2><Shield size={20} color="var(--blue-text, var(--blue))" /> Admin sign-in log <AdminActionBadge mode="live" /></h2>
      <p className="admin-subtext">Recent administrator logins with timestamps and device/browser details. Spot unexpected access.</p>
      <div className="audit-log-list">
        {loginAuditLog.length === 0 ? (
          <div className="admin-empty">No sign-in events recorded yet.</div>
        ) : (
          loginAuditLog.map((entry, i) => {
            const u = allUsers.find(x => x.user_id === (entry.admin_id || entry.user_id));
            const ua = entry.details?.userAgent || entry.metadata?.userAgent || "";
            return (
              <div key={entry.id || i} className="audit-log-row">
                <Avatar name={u?.name || entry.admin_id || "Admin"} email={u?.email} size={28} />
                <div className="audit-log-meta">
                  <strong>{u?.name || entry.admin_id || "Admin"}</strong>
                  <small>{new Date(entry.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</small>
                </div>
                {ua && (
                  <code className="audit-log-agent" title={ua}>{ua.slice(0, 60)}</code>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

export function HealthAlerts({ admin }) {
  const { admin_id, alertRecipients, alertRecipientsState, allUsers, flags, isReadOnlyAdmin, setAlertRecipientsState, setFlags } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-alerts-card">
      <h2><BellRing size={20} color="var(--amber-text)" /> Health Alerts <AdminActionBadge mode="live" /></h2>
      <p className="admin-subtext">The <code>health-monitor</code> cron checks every 15 min for stalled or failed jobs and a dead Sheets feed, then pushes an alert to the admins listed here — never to students.</p>
      {(() => {
        const recipients = alertRecipients;
        const meIncluded = recipients.includes(admin_id);
        // Saved immediately through a private RPC (not staged in flags).
        const setRecipients = list => {
          const prev = alertRecipients;
          setAlertRecipientsState(list);
          supabase.rpc("admin_set_alert_recipients", { p_user_ids: list }).then(({ data, error }) => {
            if (error) setAlertRecipientsState(prev);
            else if (Array.isArray(data)) setAlertRecipientsState(data);
          });
        };
        return (
          <fieldset className="admin-readonly-group" disabled={isReadOnlyAdmin || alertRecipientsState !== "ready"}>
            <label className="system-switch">
              <span className="system-switch-copy"><strong>Send health alerts to me</strong><small>Alerts arrive in your inbox and as a push.</small></span>
              <span className="admin-toggle"><input type="checkbox" checked={meIncluded} onChange={e => {
                setRecipients(e.target.checked ? [...new Set([...recipients, admin_id])] : recipients.filter(id => id !== admin_id));
              }} /><span className="slider" /></span>
            </label>
            <div className="system-subhead"><span className="system-kicker">Recipients</span><small>{recipients.length || "None"}</small></div>
            {recipients.length === 0 ? (
              <div className="admin-empty">No recipients — alerts are off. (Admins with a role still receive them.)</div>
            ) : (
              <div className="system-chip-list">
                {recipients.map(id => {
                  const name = id === admin_id ? "You" : allUsers.find(u => u.user_id === id)?.name || id.slice(0, 10);
                  return (
                    <span key={id} className="system-chip">
                      {name}
                      <button type="button" onClick={() => setRecipients(recipients.filter(x => x !== id))} aria-label={`Remove ${name} from alert recipients`}><X size={12} /></button>
                    </span>
                  );
                })}
              </div>
            )}
            <div className="system-subhead" style={{ marginTop: 12 }}><span className="system-kicker">Alert thresholds</span><small>Triggers admin alert when exceeded</small></div>
            <div className="admin-field-row">
              <div className="admin-field">
                <label htmlFor="health-stale-cron">Stale cron (min)</label>
                <input
                  id="health-stale-cron"
                  type="number"
                  min={5}
                  max={240}
                  className="admin-input"
                  value={flags.alertThresholds?.staleCronMin ?? 20}
                  onChange={e => setFlags({
                    ...flags,
                    alertThresholds: {
                      ...(flags.alertThresholds || {}),
                      staleCronMin: Number(e.target.value) || 20,
                    },
                  })}
                />
              </div>
              <div className="admin-field">
                <label htmlFor="health-stale-sw">Stale SW (%)</label>
                <input
                  id="health-stale-sw"
                  type="number"
                  min={1}
                  max={100}
                  className="admin-input"
                  value={flags.alertThresholds?.staleSwPct ?? 25}
                  onChange={e => setFlags({
                    ...flags,
                    alertThresholds: {
                      ...(flags.alertThresholds || {}),
                      staleSwPct: Number(e.target.value) || 25,
                    },
                  })}
                />
              </div>
            </div>
            <small className="system-help">Needs the <code>health-monitor</code> edge function and its cron deployed.</small>
          </fieldset>
        );
      })()}
    </section>
  );
}

export function MaintenanceCard({ admin }) {
  const {
    flags, isReadOnlyAdmin, maintScheduleEnd, maintScheduleStart, originalFlags, setFlags, setMaintScheduleEnd,
    setMaintScheduleStart,
  } = admin;
  return (
    <section className="admin-card admin-g-system system-control-card system-maintenance-card">
      {(() => {
        const win = flags.maintenanceSchedule || flags.maintenanceWindow || {};
        const startMs = win.start ? new Date(win.start).getTime() : null;
        const endMs = win.end ? new Date(win.end).getTime() : null;
        const fmt = ms => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        const lockChanged = !!flags.maintenanceMode !== !!originalFlags?.maintenanceMode;
        const badWindow = startMs && endMs && endMs <= startMs;
        let tone = "ok";
        let status = "Students have full access.";
        if (flags.maintenanceMode) { tone = "risk"; status = lockChanged ? "Lockout staged — students are locked out as soon as you deploy." : "Lockout is LIVE — students cannot use TermFlow."; }
        else if (lockChanged) { tone = "watch"; status = "Lockout will lift when you deploy."; }
        else if (badWindow) { tone = "watch"; status = "Scheduled window is invalid — fix the times below."; }
        else if (startMs && endMs && LOAD_NOW >= startMs && LOAD_NOW < endMs) { tone = "risk"; status = `Scheduled window is active until ${fmt(endMs)}.`; }
        else if (startMs && startMs > LOAD_NOW) { tone = "watch"; status = `Window scheduled: ${fmt(startMs)}${endMs ? ` → ${fmt(endMs)}` : ""}.`; }
        else if (endMs && endMs <= LOAD_NOW) { status = "Students have full access. The last scheduled window has ended."; }
        return (
          <>
            <h2><CloudOff size={20} color="var(--danger)" /> Maintenance <AdminActionBadge mode="staged" /></h2>
            <div className={`system-status-line is-${tone}`} role="status"><span aria-hidden="true" />{status}</div>
            <fieldset className="admin-readonly-group" disabled={isReadOnlyAdmin}>
              <label className="system-switch system-switch-danger">
                <span className="system-switch-copy"><strong>Lock out students now</strong><small>Non-admins see the “Under maintenance” screen as soon as this is deployed.</small></span>
                <span className="admin-toggle"><input type="checkbox" checked={!!flags.maintenanceMode} onChange={e => setFlags({ ...flags, maintenanceMode: e.target.checked })} /><span className="slider" /></span>
              </label>
              <div className="system-subhead"><span className="system-kicker">Schedule maintenance window</span><small>Locks out automatically between these times. Set a future ON time and optional OFF time.</small></div>
              <div className="admin-field-row" style={{ alignItems: "flex-end" }}>
                <div className="admin-field">
                  <label htmlFor="system-mw-start">ON at</label>
                  <input id="system-mw-start" type="datetime-local" className="admin-input" value={maintScheduleStart} min={new Date().toISOString().slice(0, 16)} onChange={e => setMaintScheduleStart(e.target.value)} />
                </div>
                <div className="admin-field">
                  <label htmlFor="system-mw-end">OFF at (optional)</label>
                  <input id="system-mw-end" type="datetime-local" className="admin-input" min={maintScheduleStart || new Date().toISOString().slice(0, 16)} value={maintScheduleEnd} onChange={e => setMaintScheduleEnd(e.target.value)} />
                </div>
                <button
                  type="button"
                  className="admin-btn primary"
                  disabled={!maintScheduleStart || isReadOnlyAdmin}
                  style={{ height: 38, marginBottom: 1 }}
                  onClick={() => {
                    const startIso = new Date(maintScheduleStart).toISOString();
                    const endIso = maintScheduleEnd ? new Date(maintScheduleEnd).toISOString() : null;
                    setFlags(f => ({
                      ...f,
                      maintenanceSchedule: { start: startIso, end: endIso },
                      maintenanceWindow: { start: maintScheduleStart, end: maintScheduleEnd || "" },
                    }));
                    setMaintScheduleStart("");
                    setMaintScheduleEnd("");
                  }}
                >
                  Schedule
                </button>
              </div>
              {badWindow && <p className="system-field-error" role="alert"><AlertTriangle size={13} /> The window ends before it starts.</p>}
              {(flags.maintenanceSchedule?.start || flags.maintenanceWindow?.start) && (
                <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <small className="admin-subtext">
                    Scheduled: ON {new Date(flags.maintenanceSchedule?.start || flags.maintenanceWindow?.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                    {(flags.maintenanceSchedule?.end || flags.maintenanceWindow?.end) ? ` → OFF ${new Date(flags.maintenanceSchedule?.end || flags.maintenanceWindow?.end).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : " (no auto-off)"}
                  </small>
                  <button
                    type="button"
                    className="admin-btn outline"
                    style={{ padding: "2px 8px", fontSize: 11 }}
                    onClick={() => setFlags(f => {
                      const n = { ...f };
                      delete n.maintenanceSchedule;
                      delete n.maintenanceWindow;
                      return n;
                    })}
                  >
                    Cancel schedule
                  </button>
                </div>
              )}
            </fieldset>
          </>
        );
      })()}
    </section>
  );
}

export function DangerZone({ admin }) {
  const {
    cacheBustReason, cacheBusting, flags, isReadOnlyAdmin, requestEmergencyCacheBust, requestForceRefresh,
    setCacheBustReason, setFlags, swVersions,
  } = admin;
  return (
    <section className="admin-card admin-g-system danger-zone system-control-card system-danger-card">
      <h2><AlertTriangle size={20} color="var(--danger)" /> Danger Zone</h2>
      <p className="admin-subtext">Platform-wide switches — each one affects every student.</p>
      <div className="admin-danger-row">
        <div>
          <strong className="system-row-title">Push Dispatcher <AdminActionBadge mode="staged" /></strong>
          <span className="admin-subtext">After deployment, ON delivers push and OFF pauses outgoing push within a minute (the in-app inbox still updates; queued events resume when re-enabled). Kill-switch if the push system misbehaves — flip OFF, deploy, then redeploy the legacy functions to fully fall back.</span>
        </div>
        <label className="admin-toggle">
          <input type="checkbox" checked={flags.dispatchEnabled !== false} disabled={isReadOnlyAdmin} onChange={e => setFlags({ ...flags, dispatchEnabled: e.target.checked })} aria-label="Push dispatcher" />
          <span className="slider"></span>
        </label>
      </div>
      <div className="admin-danger-row">
        <div>
          <strong className="system-row-title">Force Global Refresh <AdminActionBadge mode="live" /></strong>
          <span className="admin-subtext">Every open client re-syncs from the cloud right away.</span>
        </div>
        <button type="button" className="admin-btn outline" onClick={requestForceRefresh} disabled={isReadOnlyAdmin}>
          <RefreshCw size={14} /> Force sync
        </button>
      </div>
      <div className="admin-danger-row" style={{ borderColor: "color-mix(in srgb, var(--amber, #f59e0b) 45%, var(--border, #ddd))" }}>
        <div>
          <strong className="system-row-title" style={{ color: "var(--amber-text, #b45309)" }}>
            Emergency Client Cache Bust &amp; Purge <AdminActionBadge mode="live" />
          </strong>
          <span className="admin-subtext">
            Fixes white screens and stale bundle mismatches across the cohort. Commands every active and returning device to purge Service Worker caches and pull the latest release.
          </span>
          {flags?.cacheBustAt && (
            <small style={{ display: "block", marginTop: 4, color: "var(--muted, #888)", fontSize: 11 }}>
              Last global cache purge: {new Date(flags.cacheBustAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
            </small>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
          <input
            type="text"
            className="admin-input"
            style={{ fontSize: 12, padding: "5px 9px", width: "100%", maxWidth: 220 }}
            placeholder="Reason for reload (optional)"
            value={cacheBustReason}
            onChange={e => setCacheBustReason(e.target.value)}
            maxLength={80}
            disabled={isReadOnlyAdmin || cacheBusting}
            aria-label="Reason for cache reload shown to students"
          />
          <button
            type="button"
            className="admin-btn"
            style={{ background: "var(--amber, #f59e0b)", color: "#111", fontWeight: 700, border: "none" }}
            onClick={requestEmergencyCacheBust}
            disabled={isReadOnlyAdmin || cacheBusting}
          >
            <Zap size={14} /> {cacheBusting ? "Purging…" : "Purge & Fix Clients"}
          </button>
        </div>
      </div>
      <div className="admin-danger-row">
        <div>
          <strong className="system-row-title">Client SW versions</strong>
          <span className="admin-subtext">Distribution of app versions across the cohort.</span>
          <div style={{ marginTop: 8 }}>
            {swVersions === null
              ? <small className="admin-subtext">Loading…</small>
              : swVersions === false
                ? <small className="admin-subtext">Version data is unavailable.</small>
              : swVersions.length === 0
                ? <small className="admin-subtext">No version data yet — clients will check in after next reload.</small>
                : (() => {
                    const total = swVersions.reduce((s, r) => s + (r.count || 0), 0);
                    const latest = swVersions.filter(r => r.is_latest);
                    const latestCount = latest.reduce((s, r) => s + r.count, 0);
                    const latestPct = total > 0 ? Math.round((latestCount / total) * 100) : 0;
                    return (
                      <>
                        <div className="sw-rollout-wrap">
                          <div className="sw-rollout-head">
                            <span>Latest adoption (<code>{latest[0]?.sw_version || "unknown"}</code>)</span>
                            <strong>{latestPct}% ({latestCount}/{total})</strong>
                          </div>
                          <div className="sw-rollout-bar" role="progressbar" aria-valuenow={latestPct} aria-valuemin={0} aria-valuemax={100}>
                            <div className="sw-rollout-fill" style={{ width: `${latestPct}%` }} />
                          </div>
                        </div>
                        {swVersions.map((row, i) => (
                          <div key={i} className="sw-version-row">
                            <code>{row.sw_version || "unknown"}</code>
                            <span>{row.count} student{row.count !== 1 ? "s" : ""}</span>
                            {row.is_latest
                              ? <span className="system-role-pill is-superadmin">latest</span>
                              : <span className="system-role-pill is-monitor">stale</span>}
                          </div>
                        ))}
                      </>
                    );
                  })()
            }
          </div>
        </div>
      </div>
    </section>
  );
}

export function TimeMachine({ admin }) {
  const { setTimeOverride, timeOverride } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-system system-time-machine" style={{ gridColumn: "1 / -1" }}>
      <h2><Clock size={20} color="var(--amber-text)" /> Time Machine</h2>
      <p className="admin-subtext">Override the app's current time in this browser to test the timeline, agenda and date-based UI. Students are unaffected.</p>
      {timeOverride && (
        <div className="system-status-line is-watch" role="status"><span aria-hidden="true" />Running in simulated time: {new Date(timeOverride).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
      )}
      <div className="system-btn-row">
        <input type="datetime-local" className="admin-input system-date-input" aria-label="Simulated date and time" value={timeOverride || ""} onChange={e => setTimeOverride(e.target.value)} />
        {timeOverride && <button type="button" className="admin-btn primary" onClick={() => setTimeOverride(null)}>Back to real time</button>}
      </div>
      <div className="system-subhead"><span className="system-kicker">Presets</span></div>
      <div className="system-btn-row">
        <button type="button" className="admin-btn outline" onClick={() => setTimeOverride(presetDateTime(1, 9))}>Tomorrow 9:00</button>
        <button type="button" className="admin-btn outline" onClick={() => setTimeOverride(presetDateTime(((8 - new Date().getDay()) % 7) || 7, 9))}>Next Monday 9:00</button>
        <button type="button" className="admin-btn outline" onClick={() => setTimeOverride(nextOccurrence(8, 15))}>Independence Day</button>
        <button type="button" className="admin-btn outline" onClick={() => setTimeOverride(nextOccurrence(1, 26))}>Republic Day</button>
      </div>
    </section>
  );
}
