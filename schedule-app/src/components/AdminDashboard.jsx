import './admin/adminParts.jsx';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import {
  Users, Megaphone, Flag, ShieldAlert, Search, CalendarDays, Terminal, Database, BarChart2, Shield, Activity,
  ChevronRight, Clock3, Eye, PawPrint,
} from 'lucide-react';
import SystemSectionNav from './SystemSectionNav.jsx';
import { SYSTEM_SECTIONS } from './admin/adminShared.js';
import {
  AdminBidFlowControls, AdminDashboardDefaults, AdminDiwaliControls, AdminHistoryExplorer, AdminMediaManager,
  AdminMessControls, AdminNavigationControls, AdminTermRollover, AdminWinterControls, SystemSectionHead,
} from './admin/adminParts.jsx';
import { useAdminWorkspace } from './admin/useAdminWorkspace.js';
import {
  DeployToast, UndoToast, WorkspaceTools, ChangeDock, PublishFooter, ConfirmWindow, PublishWindow, ShortcutsWindow,
  CommandPalette,
} from './admin/ShellParts.jsx';
import {
  ControlCenterBanner, OverviewSummary, NextActions, QuickOperations, ScheduledActivity, RecentActivity,
  HandoffNotesCard, IncidentCard,
} from './admin/HomeCards.jsx';
import {
  ScheduleCommandCentre, DataQualityCard, ScheduleImpactCard, ScheduleOperations, HolidayTool, RoomRelocationTool,
  TimeShiftTool, ConflictsCard, ClassEditorCard, BulkOverrideTools, ActiveOverrides, ClassEditorWindow,
} from './admin/TimetableCards.jsx';
import {
  BroadcastDeck, BroadcastStudio, MissionControl, FeedbackFlashCard, AnnouncementsCard, AllAnnouncementsWindow,
} from './admin/MessageCards.jsx';
import {
  StudentsSummary, SupportQueueCard, OnboardingFunnel, EnrollmentStats, StudentDirectory, InactiveStudents, ShareCodes,
  StudentWindow, ViewAsWindow,
} from './admin/StudentCards.jsx';
import { FeedbackTriageCard, ResponseTrackingCard, ReportedContent, StatusModeration } from './admin/InboxCards.jsx';
import { ContentHub, FeatureSwitches, Experiments, ReleaseControls, CompanionCard } from './admin/AppCards.jsx';
import {
  WeeklyPresence, UsageOverview, OperationsBrief, AdoptionTrendsCard, AttendanceCards, ActiveUserTiers,
  FeatureAdoption, PushSubscriptionsCard, RegistroSyncCard, PeakHours, FlagAdoption, ServiceHealth, SelfTest,
  AdminActivityCard, ErrorMonitoring, ApiHealth, SyncLog, AuditTrail, LegacyDatabaseExplorer,
  NotificationDiagnosticsCard, ActiveUsersWindow, PushSubscribersWindow,
} from './admin/ReportCards.jsx';
import {
  SystemConsole, ScheduledPublicationsCard, ConfigHistoryCard, BackupCard, ConfigDriftCard, SnapshotCard,
  AdminRolesCard, SignInLog, HealthAlerts, MaintenanceCard, DangerZone, TimeMachine,
} from './admin/SettingsCards.jsx';

export default function AdminDashboard(props) {
  const admin = useAdminWorkspace(props);
  const {
    activeTab, admin_id, allUsers, changesCount, flags, goToAdminTab, isBidflowWorkspace, isModernUi,
    isReadOnlyAdmin, menuTargetDate, myRole, openAdminRecordSearch, openNotificationDiagnostics,
    recordSearchDataset, recordSearchKey, refreshAdminRoles, scheduleSection, setFlags, setScheduleSection,
    setSelectedUser, workflowMessage,
  } = admin;

  return (
    <div className={`admin-page ${isModernUi ? "modern-ui" : ""} ${changesCount > 0 ? "has-pending-changes" : ""}`}>

      {/* ── Floating Deployment Success Toast ── */}
      <DeployToast admin={admin} />


      {/* ── Undo toast for destructive one-click actions ── */}
      <UndoToast admin={admin} />

      {/* ── Revamped Hero Command Center Banner ── */}
      <ControlCenterBanner admin={admin} />

      {/* ── Tab nav: task-oriented admin workspaces ── */}
      <nav className="admin-tabs" role="tablist" aria-label="Admin sections">
        {[
          { id: "overview", label: "Overview", Icon: Activity },
          { id: "broadcast", label: "Broadcast", Icon: Megaphone, isNew: true },
          { id: "schedule", label: "Schedule", Icon: CalendarDays },
          { id: "users", label: "Users", Icon: Users },
          { id: "insights", label: "Insights", Icon: BarChart2 },
          { id: "moderation", label: "Moderation", Icon: Shield },
          { id: "database", label: "Database", Icon: Database },
          { id: "companion", label: "Companion", Icon: PawPrint },
          { id: "system", label: "System", Icon: ShieldAlert },
        ].map(({ id, label, Icon, isNew }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`admin-tab ${activeTab === id ? "active" : ""}`}
            onClick={() => goToAdminTab(id)}
          >
            <Icon size={16} />
            <span className="admin-tab-label">{label}</span>
            {isNew && (
              <span className="admin-tab-badge-new">NEW</span>
            )}
          </button>
        ))}
      </nav>

      {isReadOnlyAdmin && !isBidflowWorkspace && (
        <div className="admin-readonly-banner" role="status">
          <Eye size={16} aria-hidden="true" />
          <div><strong>Read-only in this workspace</strong><span>Your current role cannot change this area. Authorized actions remain available in your other workspaces.</span></div>
        </div>
      )}

      {/* ── Card flow: 2-col masonry ≥1200px, single column below ── */}
      {activeTab === 'schedule' && <nav className="admin-schedule-subnav" aria-label="Schedule sections">{[['class', 'Class'], ['menu', 'Menu'], ['bidflow', 'BidFlow']].map(([id, label]) => <button type="button" className={`admin-btn ${scheduleSection === id ? '' : 'outline'}`} aria-pressed={scheduleSection === id} key={id} onClick={() => setScheduleSection(id)}>{label}</button>)}</nav>}
      <WorkspaceTools admin={admin} />
      <div className="admin-masonry" data-active-tab={activeTab} data-schedule-section={scheduleSection}>
        {activeTab === "schedule" && scheduleSection === 'menu' && <AdminMessControls initialDate={menuTargetDate} readOnly={!hasAdminCapability(myRole, 'system.publish')} />}
        {activeTab === "schedule" && scheduleSection === 'bidflow' && <AdminBidFlowControls role={myRole} onReloadAccess={refreshAdminRoles} />}
        {activeTab === "system" && <><AdminNavigationControls readOnly={!hasAdminCapability(myRole, 'system.publish')} /><AdminDashboardDefaults readOnly={!hasAdminCapability(myRole, 'system.publish')} />{hasAdminCapability(myRole, 'system.publish') && <AdminTermRollover />}</>}
        {activeTab === 'broadcast' && hasAdminCapability(myRole,'diagnostics.read') && <section className="admin-card admin-span-all admin-g-broadcast admin-diagnostics-link" aria-label="Notification diagnostics shortcut"><Activity size={19} aria-hidden="true" /><div><h2>Check notification delivery</h2><p>Investigate provider handoffs and recorded checks in Insights.</p></div><button type="button" className="admin-btn outline" onClick={() => openNotificationDiagnostics()}>Open diagnostics<ChevronRight size={14} aria-hidden="true" /></button></section>}
        {activeTab === 'database' && myRole && <AdminHistoryExplorer workspace="database" key={recordSearchKey} requestedDataset={recordSearchDataset} userId={admin_id} role={myRole} initialDataset={hasAdminCapability(myRole,'support.read') ? 'students' : 'versions'} onInspect={id => { const student=allUsers.find(row=>row.user_id===id); if(student) setSelectedUser(student); }} />}
        {activeTab === 'moderation' && myRole && <section className="admin-card admin-span-all admin-g-moderation admin-record-link" aria-label="Admin records search shortcut"><Search size={19} aria-hidden="true" /><div><h2>Need to investigate a record?</h2><p>Search activity, feedback and publication history in Database. Your role determines which records are available.</p></div><button type="button" className="admin-btn outline" onClick={() => openAdminRecordSearch(hasAdminCapability(myRole,'diagnostics.read') ? 'audit' : hasAdminCapability(myRole,'support.read') ? 'feedback' : 'versions')}>Search admin records<ChevronRight size={14} aria-hidden="true" /></button></section>}
        {activeTab === 'database' && myRole && <AdminMediaManager role={myRole} />}
        {workflowMessage && <div className="aw-error admin-span-all" role="alert">{workflowMessage}</div>}

        <OverviewSummary admin={admin} />

        <NextActions admin={admin} />

        <QuickOperations admin={admin} />

        <ScheduledActivity admin={admin} />

        <RecentActivity admin={admin} />



          {/* ── Live Schedule Command Centre ── */}
          <ScheduleCommandCentre admin={admin} />
          <DataQualityCard admin={admin} />
          <ScheduleImpactCard admin={admin} />
          <ScheduleOperations admin={admin} />
          {/* Holiday / Day-off bulk cancel */}
          <HolidayTool admin={admin} />

          {/* Bulk room relocation */}
          <RoomRelocationTool admin={admin} />

          {/* Bulk course time-shift */}
          <TimeShiftTool admin={admin} />

          {/* Room / time conflict detector */}
          <ConflictsCard admin={admin} />

          {/* Class Editor */}
          <ClassEditorCard admin={admin} />

          {/* Bulk Overrides & Copy */}
          <BulkOverrideTools admin={admin} />

          {/* ── Active Class Overrides Hub ── */}
          <ActiveOverrides admin={admin} />
        <BroadcastDeck admin={admin} />

        <HandoffNotesCard admin={admin} />
        <IncidentCard admin={admin} />

                {/* ── 1. Broadcast Studio (Announcements + Push + Social Flash + Quiet Hours) ── */}
        <BroadcastStudio admin={admin} />

        {/* ── 2. Mission Control (Timeline Agenda + Delivery Stats + Queued Pushes) ── */}
        <MissionControl admin={admin} />

        {/* ── 3. Content Hub (What's New + Quick Links + Update Prompt) ── */}
        <ContentHub admin={admin} />

        <FeedbackFlashCard admin={admin} />
          <StudentsSummary admin={admin} />

          <SupportQueueCard admin={admin} />

          {/* Onboarding funnel */}
          <OnboardingFunnel admin={admin} />

             {/* Enrollment Distribution */}
             <EnrollmentStats admin={admin} />

        <StudentDirectory admin={admin} />

          {/* Inactive users + re-engagement */}
          <InactiveStudents admin={admin} />

             {/* Friend Pings & Share Codes */}
             <ShareCodes admin={admin} />
             
          
          {/* ── Weekly Presence Heatmap ── */}
          <WeeklyPresence admin={admin} />
          {/* Analytics Dashboard — real data from Supabase */}
          <UsageOverview admin={admin} />

          <OperationsBrief admin={admin} />

          {/* Active-user tiers (DAU/WAU/MAU) */}
          <AdoptionTrendsCard admin={admin} />
          <AttendanceCards admin={admin} />
          <ActiveUserTiers admin={admin} />

          {/* Feature adoption */}
          <FeatureAdoption admin={admin} />

          {/* Push subscriptions */}
          <PushSubscriptionsCard admin={admin} />

          {/* Registro sync adoption */}
          <RegistroSyncCard admin={admin} />

          {/* Peak usage hours heatmap */}
          <PeakHours admin={admin} />

          {/* Feature flag adoption */}
          <FlagAdoption admin={admin} />

          {/* Edge-function / cron health */}
          <ServiceHealth admin={admin} />

          {/* Self-test: ping every service in one click */}
          <SelfTest admin={admin} />

          {/* Admin action leaderboard */}
          <AdminActivityCard admin={admin} />

          {/* Sentry deep link */}
          <ErrorMonitoring />

             {/* API Health Check — live pings */}
             <ApiHealth admin={admin} />

        {/* Feedback Section */}
        <FeedbackTriageCard admin={admin} />
        <ResponseTrackingCard admin={admin} />

          <SystemSectionNav sections={SYSTEM_SECTIONS} enabled={activeTab === "system"} />

          <SystemConsole admin={admin} />

          <SystemSectionHead id="releases" Icon={Clock3} title="Releases & config">What is live, what is queued, and how to get back to a known-good state.</SystemSectionHead>

          <ScheduledPublicationsCard admin={admin} />



          <ConfigHistoryCard admin={admin} />

          {/* Backup & export — config JSON round-trip plus CSV exports of loaded data */}
          <BackupCard admin={admin} />

          {/* Config drift — what live config layers on top of the bundled snapshot */}
          <ConfigDriftCard admin={admin} />

          <SnapshotCard admin={admin} />

          <SystemSectionHead id="features" Icon={Flag} title="Features">Switch modules on or off for the whole cohort, run rollouts, and schedule releases.</SystemSectionHead>

          {/* Feature switches — every boolean the client reads from config, grouped */}
          <FeatureSwitches admin={admin} />

          <AdminWinterControls flags={flags} onChange={setFlags} disabled={isReadOnlyAdmin} />
          <AdminDiwaliControls flags={flags} onChange={setFlags} disabled={isReadOnlyAdmin} />
          {/* A/B testing — percentage rollouts stored in flags.abTests */}
          <Experiments admin={admin} />

          <ReleaseControls admin={admin} />

          <SystemSectionHead id="access" Icon={Shield} title="Access & safety">Who can administer TermFlow, who gets alerted, and the switches that affect every student at once.</SystemSectionHead>

          {/* Admin roles */}
          <AdminRolesCard admin={admin} />

          {/* Admin login audit log */}
          <SignInLog admin={admin} />

          {/* Health alerts — admin-only push when a job stalls or the feed dies */}
          <HealthAlerts admin={admin} />

          {/* Maintenance — instant lockout and scheduled window in one place */}
          <MaintenanceCard admin={admin} />

          <DangerZone admin={admin} />

          <SystemSectionHead id="dev" Icon={Terminal} title="Developer tools">Local-only testing aids. Nothing here changes what students see.</SystemSectionHead>

          {/* Time Machine */}
          <TimeMachine admin={admin} />

          <CompanionCard admin={admin} />


<AnnouncementsCard admin={admin} />

          <AllAnnouncementsWindow admin={admin} />




          {/* Live Sync Logs */}
          <SyncLog admin={admin} />

          {/* Audit Logs */}
          <AuditTrail admin={admin} />



          <ReportedContent admin={admin} />
          <StatusModeration admin={admin} />

          <LegacyDatabaseExplorer admin={admin} />

        <NotificationDiagnosticsCard admin={admin} />
      </div>

      <ChangeDock admin={admin} />

      <PublishFooter admin={admin} />

      <ConfirmWindow admin={admin} />

      {/* Pre-deploy review modal */}
      <PublishWindow admin={admin} />

      {/* User X-Ray Modal */}
      <StudentWindow admin={admin} />

      {/* View-as (read-only impersonation) — renders a user's day + enabled features as they'd see them */}
      <ViewAsWindow admin={admin} />

      {/* Live Editor Modal — uses controlled React state, no document.getElementById */}
      <ClassEditorWindow admin={admin} />

      <ActiveUsersWindow admin={admin} />
      <PushSubscribersWindow admin={admin} />

      <ShortcutsWindow admin={admin} />
      <CommandPalette admin={admin} />
    </div>
  );
}
