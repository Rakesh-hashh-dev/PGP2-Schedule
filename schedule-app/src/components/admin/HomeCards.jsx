// Home: the control center banner, what needs attention, handoffs and recent activity.
// `admin` is the shared state and actions from useAdminWorkspace.
import {
  Users, Megaphone, ShieldAlert, Check, Search, RefreshCw, CalendarDays, Database, BellRing, Shield, Smartphone,
  Activity, ChevronRight,
} from 'lucide-react';
import { pushCronIssueDetails } from '../../lib/pushCronHealth.js';
import snapshotMeta from '../../data/snapshot-meta.json';
import { feedbackState } from '../../lib/adminWorkflow.js';
import { userCountCard } from '../../lib/accountCount.js';
import { LOAD_NOW } from './adminShared.js';
import { AdminActionBadge, HandoffNotes, IncidentCenter } from './adminParts.jsx';

export function ControlCenterBanner({ admin, tagline = "Global settings, feature flags, and user management for TermFlow PGP2." }) {
  const {
    activeUsers, changesCount, dbSize, fetchDashboardData, isModernUi, presentAdmins, pushSubCount,
    setActiveUsersListModalOpen, setIsCommandPaletteOpen, setIsModernUi, setPushSubscribersModalOpen,
    setShowShortcutsHelp, statsLoading, totalUsers, accountCount, user,
  } = admin;
  const countLoading = accountCount === undefined || (!accountCount && statsLoading);
  const userCount = userCountCard(accountCount, totalUsers);
  return (
    <section className="admin-hero-banner">
      {/* Ambient background glow elements */}
      <div className="admin-hero-glow-violet" />
      <div className="admin-hero-glow-emerald" />
    
      {/* Top Header Row: Admin Profile on Left, Pill in Center, Presence/Unsaved on Right */}
      <div className="admin-hero-top-row">
        {/* Admin Profile Pill */}
        {user && (
          <div className="admin-hero-profile-pill">
            <div className="admin-hero-profile-avatar-wrap">
              {user?.imageUrl ? (
                <img src={user.imageUrl} alt={user?.fullName || "Admin"} className="admin-hero-profile-img" />
              ) : (
                <div className="admin-hero-profile-fallback">
                  {(`${user?.firstName?.[0] || ""}${user?.lastName?.[0] || ""}` || user?.fullName?.[0] || "A").toUpperCase()}
                </div>
              )}
              <span className="admin-hero-online-dot" />
            </div>
            <span className="admin-hero-profile-name">{user?.fullName || user?.firstName || "Admin"}</span>
          </div>
        )}
    
        {/* Center Pill: Admin Control Center + Quick Operations */}
        <div className="admin-hero-control-pill">
          <ShieldAlert size={20} className="admin-hero-shield-icon" />
          <h1 className="admin-hero-control-title">Admin Control Center</h1>
          <div className="admin-hero-pill-actions">
            <button
              onClick={fetchDashboardData}
              disabled={statsLoading}
              className="admin-hero-action-btn"
              title="Refresh dashboard data"
            >
              <RefreshCw size={15} className={statsLoading ? "spin-icon" : ""} />
            </button>
            <button
              onClick={() => setIsCommandPaletteOpen(true)}
              className="admin-hero-action-btn"
              title="Open Command Palette (⌘K / /)"
            >
              <Search size={15} />
            </button>
            <button
              onClick={() => setShowShortcutsHelp(true)}
              className="admin-hero-action-btn admin-hero-action-btn--keys"
              title="Keyboard Shortcuts (?)"
              aria-label="Keyboard Shortcuts"
              style={{ fontWeight: 700, fontSize: 13 }}
            >
              ?
            </button>
            <button
              onClick={() => setIsModernUi(!isModernUi)}
              className="admin-hero-action-btn"
              title={isModernUi ? "Switch to Legacy Mobile UI" : "Switch to Modern Mobile UI"}
              style={{ opacity: isModernUi ? 1 : 0.45 }}
            >
              <Smartphone size={15} />
            </button>
          </div>
        </div>
    
        {/* Right Status Pill: Unsaved changes or presence */}
        <div className="admin-hero-status-area">
          {changesCount > 0 ? (
            <div className="admin-hero-unsaved-pill">
              <span className="admin-hero-unsaved-dot" />
              <span>{changesCount} unsaved change{changesCount !== 1 ? "s" : ""}</span>
            </div>
          ) : presentAdmins.length > 0 ? (
            <div className="admin-hero-presence-pill" title={presentAdmins.map(a => a.name).join(", ")}>
              <span className="admin-hero-presence-dot" />
              <span>{presentAdmins.length === 1 ? "You're the only admin here" : `${presentAdmins.length} admins online`}</span>
            </div>
          ) : null}
        </div>
      </div>
    
      {/* Subtitle */}
      <p className="admin-hero-tagline">{tagline}</p>
    
      {/* 4 KPI Stat Cards */}
      <div className="admin-hero-stats-row">
        {/* Total Users */}
        <div className="admin-kpi-card accent-green" title="Everyone with a TermFlow sign-in account">
          <div className="admin-kpi-header">
            <span className="admin-kpi-label">TOTAL USERS</span>
            <div className="admin-kpi-icon-wrap green"><Users size={14} /></div>
          </div>
          <div className="admin-kpi-value">{countLoading ? "..." : userCount.value}</div>
          <div className="admin-kpi-sub">{countLoading ? "Sign-in accounts" : userCount.note}</div>
        </div>
    
        {/* Active Today */}
        <div
          className="admin-kpi-card accent-violet clickable"
          title="Unique students who opened TermFlow since 12:00 AM IST (click to inspect)"
          onClick={() => setActiveUsersListModalOpen(true)}
        >
          <div className="admin-kpi-header">
            <span className="admin-kpi-label">ACTIVE TODAY</span>
            <div className="admin-kpi-icon-wrap violet"><Activity size={14} /></div>
          </div>
          <div className="admin-kpi-value interactive">{statsLoading ? "..." : activeUsers}</div>
          <div className="admin-kpi-sub">
            <span>12:00 AM–11:59 PM IST</span>
            <span className="admin-kpi-action-hint">↗ View</span>
          </div>
        </div>
    
        {/* DB Storage Used */}
        <div className="admin-kpi-card accent-amber" title="PostgreSQL database size (Free tier limit is 500MB)">
          <div className="admin-kpi-header">
            <span className="admin-kpi-label">DB STORAGE USED</span>
            <div className="admin-kpi-icon-wrap amber"><Database size={14} /></div>
          </div>
          <div className="admin-kpi-value">{statsLoading ? "..." : dbSize}</div>
          <div className="admin-kpi-sub">Free tier limit: 500 MB</div>
        </div>
    
        {/* Push Subscribers */}
        <div
          className="admin-kpi-card accent-blue clickable"
          title="Total devices enrolled for FCM web push notifications (click to view)"
          onClick={() => setPushSubscribersModalOpen(true)}
        >
          <div className="admin-kpi-header">
            <span className="admin-kpi-label">PUSH SUBSCRIBERS</span>
            <div className="admin-kpi-icon-wrap blue"><BellRing size={14} /></div>
          </div>
          <div className="admin-kpi-value interactive">{statsLoading ? "..." : pushSubCount}</div>
          <div className="admin-kpi-sub">
            <span>FCM active devices</span>
            <span className="admin-kpi-action-hint">↗ View</span>
          </div>
        </div>
      </div>
    
      {/* Keyboard Shortcuts Drawer */}
      <div className="admin-hero-shortcuts-wrap">
        <details className="admin-hero-shortcuts-details">
          <summary className="admin-hero-shortcuts-summary">
            <span>▶ Keyboard Shortcuts</span>
          </summary>
          <div className="admin-hero-shortcuts-panel">
            <div className="admin-hero-shortcut-item">
              <span>Open Command Palette</span>
              <kbd>Cmd/Ctrl + Shift + K</kbd>
            </div>
          </div>
        </details>
      </div>
    </section>
  );
}

export function OverviewSummary({ admin }) {
  const {
    activeUsers, adminOverviewTasks, changesCount, goToAdminTab, openReviewChanges, pendingFeedbackCount,
    scheduleConflicts, statsLoading,
  } = admin;
  return (
    <section className="admin-overview-command admin-span-all admin-g-overview">
      <div className="admin-overview-head">
        <div>
          <span className="admin-overview-eyebrow">Today&apos;s operations</span>
          <h2>What needs your attention</h2>
          <p>Live health, staged work, and student-impacting tasks in one place.</p>
        </div>
        <span className={`admin-overview-health ${adminOverviewTasks.some(task => task.tone === "risk") ? "is-watch" : ""}`}>
          <i aria-hidden="true" />
          {adminOverviewTasks.length ? `${adminOverviewTasks.length} item${adminOverviewTasks.length === 1 ? "" : "s"} to review` : "All clear"}
        </span>
      </div>
      <div className="admin-overview-metrics">
        <button type="button" onClick={changesCount ? openReviewChanges : undefined} disabled={!changesCount}>
          <span>Staged changes</span><strong>{changesCount}</strong><small>{changesCount ? "Review before deployment" : "Cloud config is current"}</small>
        </button>
        <button type="button" onClick={() => goToAdminTab("schedule")}>
          <span>Schedule conflicts</span><strong>{scheduleConflicts.length}</strong><small>{scheduleConflicts.length ? "Room or time collisions" : "No collisions detected"}</small>
        </button>
        <button type="button" onClick={() => goToAdminTab("users", "feedback")}>
          <span>Pending feedback</span><strong>{pendingFeedbackCount}</strong><small>{pendingFeedbackCount ? "Waiting for triage" : "Feedback queue is clear"}</small>
        </button>
        <button type="button" onClick={() => goToAdminTab("insights")}>
          <span>Active today</span><strong>{statsLoading ? "…" : activeUsers}</strong><small>Unique students since midnight IST</small>
        </button>
      </div>
    </section>
  );
}

export function NextActions({ admin }) {
  const { adminOverviewTasks } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-overview admin-overview-queue">
      <div className="admin-overview-section-head"><div><span>Priority queue</span><h2>Next best actions</h2></div><small>Ordered by potential student impact</small></div>
      {adminOverviewTasks.length ? (
        <div className="admin-overview-task-list">
          {adminOverviewTasks.map(task => (
            <article className={`admin-overview-task is-${task.tone}`} key={task.id}>
              <i aria-hidden="true" />
              <div><div className="admin-overview-task-title"><strong>{task.title}</strong><AdminActionBadge mode={task.mode} /></div><p>{task.detail}</p></div>
              <button type="button" className="admin-btn outline" onClick={task.onClick}>{task.action}<ChevronRight size={14} /></button>
            </article>
          ))}
        </div>
      ) : (
        <div className="admin-overview-empty"><Check size={20} /><div><strong>Nothing urgent right now</strong><p>There are no staged changes, conflicts, failing jobs, or pending review items.</p></div></div>
      )}
    </section>
  );
}

export function QuickOperations({ admin }) {
  const { goToAdminTab } = admin;
  return (
    <section className="admin-card admin-g-overview admin-overview-launches">
      <div className="admin-overview-section-head"><div><span>Workspaces</span><h2>Quick operations</h2></div></div>
      <div className="admin-overview-launch-grid">
        <button type="button" onClick={() => goToAdminTab("broadcast")}><Megaphone size={18} /><span><strong>Broadcast</strong><small>Messages and push</small></span><AdminActionBadge mode="mixed" /></button>
        <button type="button" onClick={() => goToAdminTab("schedule")}><CalendarDays size={18} /><span><strong>Schedule</strong><small>Overrides and conflicts</small></span><AdminActionBadge mode="staged" /></button>
        <button type="button" onClick={() => goToAdminTab("users")}><Users size={18} /><span><strong>People</strong><small>Students and feedback</small></span><AdminActionBadge mode="mixed" /></button>
        <button type="button" onClick={() => goToAdminTab("system")}><ShieldAlert size={18} /><span><strong>Platform</strong><small>Config and safeguards</small></span><AdminActionBadge mode="staged" /></button>
      </div>
    </section>
  );
}

export function ScheduledActivity({ admin }) {
  const { broadcastAgenda, goToAdminTab } = admin;
  return (
    <section className="admin-card admin-g-overview admin-overview-agenda">
      <div className="admin-overview-section-head"><div><span>Coming up</span><h2>Scheduled activity</h2></div><button type="button" onClick={() => goToAdminTab("broadcast")}>Open planner</button></div>
      <div className="admin-overview-compact-list">
        {broadcastAgenda.slice(0, 5).map((item, index) => <div key={`${item.kind}-${item.sort}-${index}`}><i style={{ background: item.color }} /><span><strong>{item.label}</strong><small>{item.kind} · {item.when}</small></span></div>)}
        {broadcastAgenda.length === 0 && <p className="admin-overview-list-empty">No broadcasts, links, or deployments are scheduled.</p>}
      </div>
    </section>
  );
}

export function RecentActivity({ admin }) {
  const { auditLogs, goToAdminTab } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-overview admin-overview-activity">
      <div className="admin-overview-section-head"><div><span>Accountability</span><h2>Recent admin activity</h2></div><button type="button" onClick={() => goToAdminTab("moderation", "activity")}>Full audit trail</button></div>
      <div className="admin-overview-activity-grid">
        {auditLogs.slice(0, 5).map(log => <div key={log.id || `${log.created_at}-${log.action}`}><span className="admin-overview-activity-icon"><Shield size={14} /></span><span><strong>{String(log.action || "Admin action").replaceAll("_", " ")}</strong><small>{log.admin_id || "Admin"} · {log.created_at ? new Date(log.created_at).toLocaleString("en-IN") : "Time unavailable"}</small></span></div>)}
        {auditLogs.length === 0 && <p className="admin-overview-list-empty">No recent admin actions are available.</p>}
      </div>
    </section>
  );
}

export function HandoffNotesCard({ admin }) {
  const {
    addHandoffNote, adminRoster, closeHandoffNote, handoffBusy, handoffNotes, handoffUnavailable, incidentDraft,
    isReadOnlyAdmin,
  } = admin;
  return (
    <HandoffNotes key={incidentDraft?.nonce || "general"} prefill={incidentDraft} notes={handoffNotes} roster={adminRoster} onSave={addHandoffNote} onClose={closeHandoffNote} readOnly={isReadOnlyAdmin} unavailable={handoffUnavailable} busy={handoffBusy} />
  );
}

export function IncidentCard({ admin }) {
  const {
    adminRoster, cronHealth, feedbackList, feedbackTriage, goToAdminTab, handoffNotes, handoffUnavailable,
    incidentTrackingUnavailable, isReadOnlyAdmin, pendingFeedbackCount, pushFailureAt, pushResult,
    setIncidentDraft,
  } = admin;
  return (
    <IncidentCenter snapshot={snapshotMeta} cronIssues={cronHealth ? pushCronIssueDetails(cronHealth, LOAD_NOW) : []} feedbackCount={pendingFeedbackCount} feedback={feedbackList.filter(item => !["resolved", "duplicate"].includes(feedbackState(item, feedbackTriage).status))} handoffCount={handoffNotes.filter(note => note.status === "open").length} pushFailure={/^(Failed|Error):/.test(pushResult) ? pushResult : ""} pushFailureAt={pushFailureAt} notes={handoffNotes} roster={adminRoster} readOnly={isReadOnlyAdmin} handoffUnavailable={handoffUnavailable || incidentTrackingUnavailable} onTrack={issue => { setIncidentDraft({ ...issue, nonce: Date.now() }); requestAnimationFrame(() => document.querySelector('[aria-label="Admin handoff notes"]')?.scrollIntoView({ behavior: "smooth", block: "start" })); }} onNavigate={goToAdminTab} />
  );
}
