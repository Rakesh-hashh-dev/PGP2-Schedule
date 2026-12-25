// Shared admin building blocks. Imported first by the admin page: the import order here sets the stylesheet order.
// These are wrapped panels, which the fast-refresh rule cannot recognise as components.
/* eslint-disable react-refresh/only-export-components */
import AdminDiwaliControlsPanel from '../AdminDiwaliControls.jsx';
import AdminWinterControlsPanel from '../AdminWinterControls.jsx';
import AdminMessControlsPanel from '../AdminMessControls.jsx';
import AdminTermRolloverPanel from '../AdminTermRollover.jsx';
import AdminBidFlowControlsPanel from '../AdminBidFlowControls.jsx';
import AdminNavigationControlsPanel from '../AdminNavigationControls.jsx';
import AdminDashboardDefaultsPanel from '../AdminDashboardDefaults.jsx';
import AdminStudentNotesPanel from '../AdminStudentNotes.jsx';
import '../AdminPublishWorkspace.jsx';
import AdminScheduledPublicationsPanel from '../AdminScheduledPublications.jsx';
import AdminDraftRecoveryPanel from '../AdminDraftRecovery.jsx';
import AdminModerationQueuePanel from '../AdminModerationQueue.jsx';
import AdminMediaManagerPanel from '../AdminMediaManager.jsx';
import AdminNotificationDiagnosticsPanel from '../AdminNotificationDiagnostics.jsx';
import AdminHistoryExplorerPanel from '../AdminHistoryExplorer.jsx';
import AdminStudentSupportPanel from '../AdminStudentSupport.jsx';
import AdminWorkspaceShortcutsPanel from '../AdminWorkspaceShortcuts.jsx';
import { useId } from 'react';
import '../../styles/admin.css';
import '../../styles/assignments.css';
import '../../styles/cmdk.css';
import '../../styles/content-hub.css';
import '../../styles/broadcast-composers.css';
import { X } from 'lucide-react';
import '../PremiumIcons.jsx';
import { useDialog, dialogProps } from '../../hooks/useDialog.js';
import '../CancellationVisibilitySelect.jsx';
import '../CancelledClassNotice.jsx';
import '../AdminCommandPalette';
import '../ActiveUsersTodayPanel.jsx';
import FeedbackFlashSchedulerPanel from '../FeedbackFlashScheduler.jsx';
import FeedbackResponseTrackingPanel from '../FeedbackResponseTracking.jsx';
import PushDeliveryDiagnosticsPanel from '../PushDeliveryDiagnostics.jsx';
import ConfigHistoryPanelPanel from '../ConfigHistoryPanel.jsx';
import '../SystemSectionNav.jsx';
import CompanionAdminPanel from '../CompanionAdmin.jsx';
import '../WhatsNew.jsx';
import '../greetingPets.jsx';
import * as WorkflowPanels from '../AdminWorkflowPanels.jsx';
import guardCard from '../AdminCardBoundary.jsx';
import '../../styles/admin-responsive.css';
import '../PushPreview.jsx';
import { SOCIAL_ICON_CHOICES } from './adminShared.js';

export function SocialFlashPreviewIcon({ type }) {
  const { Icon, color } = SOCIAL_ICON_CHOICES[type] || SOCIAL_ICON_CHOICES.social;
  return <span className="broadcast-social-icon" style={{ "--social-icon-color": color }}><Icon size={20} strokeWidth={1.8} aria-hidden="true" /></span>;
}

export function SystemSectionHead({ id, Icon, title, children }) {
  return (
    <div className="admin-span-all admin-g-system system-section-head" id={`system-${id}`}>
      <span className="system-section-icon" aria-hidden="true"><Icon size={16} /></span>
      <div><h2>{title}</h2><p>{children}</p></div>
    </div>
  );
}

// Each panel gets its own error boundary, so one bad response shows a small
// error card in its place instead of replacing the whole admin page.
export const { BroadcastAudienceBuilder, ScheduleChangePreview } = WorkflowPanels;

export const AdoptionTrends = guardCard(WorkflowPanels.AdoptionTrends, "Adoption trends", "insights");

export const AttendanceRisk = guardCard(WorkflowPanels.AttendanceRisk, "Attendance coverage");

export const ChangeTimeline = guardCard(WorkflowPanels.ChangeTimeline, "Change timeline");

export const IncidentCenter = guardCard(WorkflowPanels.IncidentCenter, "Incident center", "overview");

export const ScheduleImpactWeek = guardCard(WorkflowPanels.ScheduleImpactWeek, "Next seven days", "schedule");

export const SupportQueue = guardCard(WorkflowPanels.SupportQueue, "Student support queue", "users");

export const DataQualityMonitor = guardCard(WorkflowPanels.DataQualityMonitor, "Data quality monitor", "schedule");

export const FeedbackTriage = guardCard(WorkflowPanels.FeedbackTriage, "Feedback triage", "users");

export const HandoffNotes = guardCard(WorkflowPanels.HandoffNotes, "Handoff notes", "overview");

export const AdminDiwaliControls = guardCard(AdminDiwaliControlsPanel, "Diwali celebration", "system");

export const AdminWinterControls = guardCard(AdminWinterControlsPanel, "Winter theme", "system");

export const AdminMessControls = guardCard(AdminMessControlsPanel, "Mess menu controls", "schedule");

export const AdminTermRollover = guardCard(AdminTermRolloverPanel, "Term rollover", "system");

export const AdminBidFlowControls = guardCard(AdminBidFlowControlsPanel, "BidFlow catalog", "schedule");

export const AdminNavigationControls = guardCard(AdminNavigationControlsPanel, "Navigation menu", "system");

export const AdminDashboardDefaults = guardCard(AdminDashboardDefaultsPanel, "Student dashboard defaults", "system");

export const AdminStudentNotes = guardCard(AdminStudentNotesPanel, "Private admin notes");

export const AdminScheduledPublications = guardCard(AdminScheduledPublicationsPanel, "Scheduled publications", "system");

export const AdminDraftRecovery = guardCard(AdminDraftRecoveryPanel, "Private drafts");

export const AdminModerationQueue = guardCard(AdminModerationQueuePanel, "Reported content", "moderation");

export const AdminMediaManager = guardCard(AdminMediaManagerPanel, "Media manager", "database");

export const AdminNotificationDiagnostics = guardCard(AdminNotificationDiagnosticsPanel, "Notification diagnostics", "insights");

export const AdminHistoryExplorer = guardCard(AdminHistoryExplorerPanel, "Record search", "database");

export const AdminStudentSupport = guardCard(AdminStudentSupportPanel, "Student support");

export const AdminWorkspaceShortcuts = guardCard(AdminWorkspaceShortcutsPanel, "Your shortcuts");

export const FeedbackFlashScheduler = guardCard(FeedbackFlashSchedulerPanel, "Feedback flash scheduler", "broadcast");

export const FeedbackResponseTracking = guardCard(FeedbackResponseTrackingPanel, "Response tracking", "users");

export const PushDeliveryDiagnostics = guardCard(PushDeliveryDiagnosticsPanel, "Push delivery");

export const ConfigHistoryPanel = guardCard(ConfigHistoryPanelPanel, "Configuration history", "system");

export const CompanionAdmin = guardCard(CompanionAdminPanel, "Companion", "companion");

export function Avatar({ name, email }) {
  const init = name ? name[0] : (email ? email[0] : "?");
  return <div className="admin-avatar">{init.toUpperCase()}</div>;
}

export function AdminActionBadge({ mode }) {
  const labels = {
    staged: "Staged",
    live: "Live now",
    scheduled: "Scheduled",
    readonly: "Read only",
    mixed: "Mixed",
  };
  return <span className={`admin-action-badge is-${mode}`}>{labels[mode] || mode}</span>;
}

// Shared centered-overlay modal shell — backdrop click / X both close, body
// scrolls with a hidden scrollbar track. Width is per-modal (list modals want
// more room than a short confirm), everything else (positioning, max-height,
// close affordance) stays identical so a future fix only has to land once.
export function AdminModal({ title, onClose, width = 640, subtitle, className = "", showHeader = true, children }) {
  const dialogRef = useDialog(true, onClose);
  const titleId = useId();
  return (
    <div className="admin-modal-overlay" onClick={onClose}>
      <div ref={dialogRef} {...dialogProps(typeof title === "string" ? title : "Dialog", showHeader ? { labelledBy: titleId } : {})} className={`admin-modal-card admin-scroll-hide ${className}`} style={{ maxWidth: width }} onClick={e => e.stopPropagation()}>
        {showHeader && <div className="admin-modal-header">
          <div>
            <h3 className="admin-modal-title" id={titleId}>{title}</h3>
            {subtitle && <p className="admin-modal-subtitle">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="admin-modal-close-btn" aria-label="Close modal"><X size={18} /></button>
        </div>}
        <div className="admin-modal-body">
          {children}
        </div>
      </div>
    </div>
  );
}
