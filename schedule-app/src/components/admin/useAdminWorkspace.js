// All admin state, loading and publishing in one place, shared by every admin section.
import { diwaliDecorEnabled } from '../../../supabase/functions/_shared/diwali.js';
import { istDate } from '../../lib/messControls.js';
import { availableAdminCommands, adminCommandDate } from '../../lib/adminCommands.js';
import { csvCell } from '../../lib/adminOperationalSearch.js';
import { canonicalJson, composePublicationFlags, pendingPublicationChanges, ADMIN_DEFAULT_FLAGS } from '../../lib/adminPublicationDomains.js';
import { PUSH_QUEUES, putBack, syncQueue } from '../../lib/adminLists.js';
import { stripPrivateAdminConfig } from '../../lib/privateAdminConfig.js';
import { hasAdminCapability, resolveEffectiveRole } from '../../lib/adminCapabilities.js';
import { watchAdminRole } from '../../lib/adminRoleWatcher.js';
import { useState, useEffect, useRef, useMemo } from 'react';
import { diffFlags } from '../../lib/configDiff.js';
import { detectConflicts } from '../../lib/scheduleConflicts.js';
import { fetchSchedule, FEED_URL } from '../../lib/sheet.js';
import { diffScheduleFeeds } from '../../lib/scheduleFeedDiff.js';
import { classesInRoom, moveToRoom, sessionsToShift, shiftSessions } from '../../lib/bulkChanges.js';
import { supabase } from '../../lib/supabase';
import { logAdminAction } from '../../lib/adminAudit.js';
import { listAdminRoles, setAdminRole, removeAdminRole, myAdminRole, READ_ONLY_MESSAGE } from '../../lib/adminRoles.js';
import { safeUrl } from '../../lib/safeUrl.js';
import { loadAccountCount } from '../../lib/accountCount.js';
import { useDialog } from '../../hooks/useDialog.js';
import { withoutPastPushes } from '../../lib/configHistory.js';
import { pushCronIssues } from '../../lib/pushCronHealth.js';
import { LEGEND } from '../../data/schedule.js';
import { taughtSectionsByCode } from '../../lib/sections.js';
import { getSnapshot } from '../../lib/sheet.js';
import { fetchMessMenuResult } from '../../lib/messFeed.js';
import {
  makeOverrideKey, classOverrideKey, lookupOverride, cancellationVisibility, cancelOverride, restoreCancelledOverride,
} from '../../lib/overrides.js';
import { ymd } from '../../lib/datetime.js';
import { PETS } from '../greetingPets.jsx';
import { buildBroadcastAudience, feedbackState, previewStagedScheduleChanges } from '../../lib/adminWorkflow.js';
import { moveStudentSection, updateStudentCourses, withoutCourseKey } from '../../lib/adminProfiles.js';
import { pushImage } from '../../../supabase/functions/_shared/pushPresentation.ts';
import {
  CORE_MODULES, DATABASE_TABLES, FEATURE_FLAGS, FEED_CHECK_TIMEOUT_MS, LEGACY_DATABASE_EXPLORER, LOAD_NOW,
  LOAD_TODAY_START, REGISTRO_FLAGS, USERS_PER_PAGE, _withoutHistory, istDateKey, nowMs, userCourseCount, userSection,
} from './adminShared.js';

export function useAdminWorkspace({ user, initialRole, startImpersonation, syncLogs = [], timeOverride, setTimeOverride, allChanges = [], onConfigSaved, onOpenTab, onOpenStudent, schedule }) {
  const [totalUsers, setTotalUsers] = useState(null); // saved profiles; the reach percentages use this
  const [accountCount, setAccountCount] = useState(); // everyone who can sign in: undefined while loading, null if it failed
  const [activeUsers, setActiveUsers] = useState(0);
  const [statsLoading, setStatsLoading] = useState(true);
  const [dbSize, setDbSize] = useState("...");
  // Metrics fetch stays live (loadDashboardData); the display card was removed,
  // so the read halves are intentionally unused for now.
  
  const [announcement, setAnnouncement] = useState("");
  const [activeAnnouncement, setActiveAnnouncement] = useState(null);
  const [originalAnnouncement, setOriginalAnnouncement] = useState(null);
  const [draftBases, setDraftBases] = useState({});
  const [draftResetKeys, setDraftResetKeys] = useState({});
  const [diagnosticUserId, setDiagnosticUserId] = useState(null);
  
  const [showAllAdminNotifs, setShowAllAdminNotifs] = useState(false);

  // Top-level tab for the admin dashboard. Sections are grouped via `admin-g-*`
  // classes and shown/hidden with CSS keyed off [data-active-tab] on the masonry.
  // Which tab was open last, so a refresh lands where the admin left off.
  const ADMIN_TAB_KEY = `pgp2.admin-tab-v3:${encodeURIComponent(user?.id || user?.user_id || 'unknown')}`;
  const ADMIN_TABS = ["overview", "broadcast", "schedule", "users", "insights", "moderation", "database", "companion", "system"];
  const [scheduleSection, setScheduleSectionState] = useState('class');
  const [menuTargetDate, setMenuTargetDate] = useState(null);
  const [activeTab, setActiveTabState] = useState(() => {
    try {
      const stored = localStorage.getItem(ADMIN_TAB_KEY);
      return ADMIN_TABS.includes(stored) ? stored : "overview";
    } catch { return "overview"; }
  });
  // The admin site has its own pages: it passes `onOpenTab`, so anything here that
  // opens a tab lands on the matching page. `focus` names a part of that tab.
  const setActiveTab = (tab, focus) => { setActiveTabState(tab); onOpenTab?.(tab, focus); };
  const setScheduleSection = section => { setScheduleSectionState(section); onOpenTab?.('schedule', section); };
  // For the admin site's own menu: follow the page without opening another one.
  const showTab = (tab, section = 'class') => { setActiveTabState(tab); setScheduleSectionState(section); };
  useEffect(() => { try { localStorage.setItem(ADMIN_TAB_KEY, activeTab); } catch { } }, [activeTab, ADMIN_TAB_KEY]);
  // The tab bar scrolls sideways on narrow screens — keep the active tab in view.
  // Scrolls the bar only (scrollIntoView would also scroll the page on load).
  useEffect(() => {
    const bar = document.querySelector(".admin-tabs");
    const tab = bar?.querySelector(".admin-tab.active");
    if (!tab) return;
    const left = tab.getBoundingClientRect().left - bar.getBoundingClientRect().left + bar.scrollLeft;
    if (left < bar.scrollLeft) bar.scrollLeft = left - 8;
    else if (left + tab.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = left + tab.offsetWidth - bar.clientWidth + 8;
  }, [activeTab]);
  const [previewTheme, setPreviewTheme] = useState("dark"); // announcement banner preview

  // applyFlags is for loading, restoring and publishing. Edits made by a person go
  // through setFlags (below the role checks), which refuses read-only roles.
  const [flags, applyFlags] = useState(()=>structuredClone(ADMIN_DEFAULT_FLAGS));
  
  const [popularCourses, setPopularCourses] = useState([]);
  const [overrideClass, setOverrideClass] = useState("");
  const [overrideSection, setOverrideSection] = useState("All");

  const [bulkCsv, setBulkCsv] = useState("");
  const [copySourceDate, setCopySourceDate] = useState("");
  const [copyTargetDate, setCopyTargetDate] = useState("");
  const [roomOverrideDate, setRoomOverrideDate] = useState("");
  const [roomOverrideClass, setRoomOverrideClass] = useState("");
  const [roomOverrideRoom, setRoomOverrideRoom] = useState("");
  const [roomOverrideStart, setRoomOverrideStart] = useState("");
  const [roomOverrideEnd, setRoomOverrideEnd] = useState("");
  const [roomOverrideSection, setRoomOverrideSection] = useState("All");
  
  const [showAllLogs, setShowAllLogs] = useState(false);
  const displayedLogs = showAllLogs ? syncLogs : syncLogs.slice(0, 5);
  
  const [saving, _setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [deployToast, setDeployToast] = useState(null);
  const deployToastTimer = useRef(null);
  function triggerDeployToast(info) {
    setDeployToast(info);
    clearTimeout(deployToastTimer.current);
    deployToastTimer.current = setTimeout(() => setDeployToast(null), 6500);
  }
  const [forceDeployReady, setForceDeployReady] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [stagedDiff, setStagedDiff] = useState(null);
  const [adminConfirm, setAdminConfirm] = useState(null);
  const [adminConfirmValue, setAdminConfirmValue] = useState("");
  const [adminConfirmBusy, setAdminConfirmBusy] = useState(false);
  // Set when the live config's updated_at no longer matches what we loaded —
  // i.e. another admin deployed since. Surfaces the concurrency guard (P2)
  // proactively in the review modal instead of only at deploy time.
  const [_reviewDrift, setReviewDrift] = useState(null); // null | { when }

  const [allUsers, setAllUsers] = useState([]);
  const [presenceHistory, setPresenceHistory] = useState([]);
  const [presenceHistoryAvailable, setPresenceHistoryAvailable] = useState(false);
  const [presenceAsOf, setPresenceAsOf] = useState(LOAD_NOW);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(true);

  // New states
  const [replyVersion, setReplyVersion] = useState(0);
  const [feedbackList, setFeedbackList] = useState([]);
  const [feedbackTriage, setFeedbackTriage] = useState({});
  const [triageUnavailable, setTriageUnavailable] = useState(false);
  const [responseTrackingUnavailable, setResponseTrackingUnavailable] = useState(false);
  const [triageBusyId, setTriageBusyId] = useState(null);
  const [handoffNotes, setHandoffNotes] = useState([]);
  const [incidentDraft, setIncidentDraft] = useState(null);
  const [handoffUnavailable, setHandoffUnavailable] = useState(false);
  const [incidentTrackingUnavailable, setIncidentTrackingUnavailable] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [workflowMessage, setWorkflowMessage] = useState("");
  const [auditLogs, setAuditLogs] = useState([]);
  const [announcementTarget, setAnnouncementTarget] = useState("global");
  const [selectedUser, _setSelectedUser] = useState(null);
  const noteDirtyRef = useRef(false);
  const setSelectedUser = next => {
    if(typeof next!=='function' && next?.user_id!==selectedUser?.user_id && noteDirtyRef.current && !window.confirm('Discard your unsaved private note? Copy any text you need to keep first.')) return false;
    if(typeof next!=='function' && next?.user_id!==selectedUser?.user_id) noteDirtyRef.current=false;
    _setSelectedUser(next);
    // The admin site opens a page for the student instead of a window.
    if (next && typeof next !== 'function') onOpenStudent?.(next);
    return true;
  };
  // For the admin site's own student page: follow the page without opening it again.
  const showStudent = _setSelectedUser;
  const [petLevelDraft, setPetLevelDraft] = useState(1);
  const [petLevelBusy, setPetLevelBusy] = useState(false);
  const [petLevelMessage, setPetLevelMessage] = useState("");
  const [petXpDraft, setPetXpDraft] = useState(100);
  // The inspector's live view of the selected student's companion. pet_state is
  // self-only under RLS, so this can only come from the definer-side RPC —
  // without it every button in that panel is fire-and-forget.
  const [petResult, setPetResult] = useState({});
  const [petStateNonce, setPetStateNonce] = useState(0);
  const [petUnlockDraft, setPetUnlockDraft] = useState(PETS[0]?.key || "cat");

  // Reload whenever the inspector opens a different student, or after any
  // mutation bumps the nonce — so the panel always shows what actually landed
  // rather than what was requested.
  useEffect(() => {
    const uid = selectedUser?.user_id;
    if (!uid) return undefined;
    let alive = true;
    supabase.rpc("admin_get_pet_state", { p_user_id: uid }).then(({ data, error }) => {
      if (!alive) return;
      setPetResult({ uid, error: error?.code || error?.message || "", data: error ? null : (Array.isArray(data) ? data[0] ?? null : data ?? null) });
    });
    return () => { alive = false; };
  }, [selectedUser?.user_id, petStateNonce]);
  // Never the previous student's companion while the next one loads.
  const petLoaded = !!selectedUser && petResult.uid === selectedUser.user_id;
  const petState = petLoaded ? petResult.data : null;
  const petStatus = !petLoaded ? "loading" : petResult.error ? (petResult.error === "42501" ? "role" : "error") : "ready";
  // Cohort-wide companion controls, kept separate from the per-user ones so a
  // busy/failed bulk run can never be mistaken for the single-student panel.

  const [activeUsersListModalOpen, setActiveUsersListModalOpen] = useState(false);
  const [pushSubscribersModalOpen, setPushSubscribersModalOpen] = useState(false);
  const [pushSubscribersList, setPushSubscribersList] = useState([]);

  // New states for added features
  const [pushSubCount, setPushSubCount] = useState("...");
  const [pushTokenCount, setPushTokenCount] = useState(null);
  const [registroAdopterCount, setRegistroAdopterCount] = useState(null);
  const [peakHeatmapData, setPeakHeatmapData] = useState(null);
  const [skipStats, setSkipStats] = useState([]);
  const [friendPingsCount, setFriendPingsCount] = useState("...");
  const [shareCodes, setShareCodes] = useState([]);
  const [loginAuditLog, setLoginAuditLog] = useState([]);
  const [broadcastScheduledAt, setBroadcastScheduledAt] = useState("");
  const [bulkSectionTarget, setBulkSectionTarget] = useState("");
  const [bulkAssigning, setBulkAssigning] = useState(false);
  const [swVersions, setSwVersions] = useState(null);
  const [maintScheduleStart, setMaintScheduleStart] = useState("");
  const [maintScheduleEnd, setMaintScheduleEnd] = useState("");
  const [lastBulkOverrideBackup, setLastBulkOverrideBackup] = useState(() => {
    try {
      const raw = sessionStorage.getItem("pgp2.bulk-override-backup");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [feedDiffPreview, setFeedDiffPreview] = useState(null);
  const [feedDiffLoading, setFeedDiffLoading] = useState(false);
  const [feedDiffError, setFeedDiffError] = useState("");
  const effectiveRegistroCount = useMemo(() => {
    if (typeof registroAdopterCount === "number") return registroAdopterCount;
    return (allUsers || []).filter(u => u.courses?._registro != null || u.registro_sync != null).length;
  }, [registroAdopterCount, allUsers]);
  const [userSectionFilter, setUserSectionFilter] = useState("All");
  const [userPage, setUserPage] = useState({ key: "", limit: USERS_PER_PAGE });
  const [userCourseFilter, setUserCourseFilter] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("all");
  const [userSort, setUserSort] = useState("recent");

  // Scheduled Announcements State
  const [announcementStart, setAnnouncementStart] = useState("");
  const [announcementEnd, setAnnouncementEnd] = useState("");

  // Quick Links State
  const [qlTitle, setQlTitle] = useState("");
  const [qlUrl, setQlUrl] = useState("");
  const [qlStart, setQlStart] = useState("");
  const [qlEnd, setQlEnd] = useState("");

  // Push Notification Broadcast State
  const [pushTitle, setPushTitle] = useState("");
  const [pushBody, setPushBody] = useState("");
  const [pushUrl, setPushUrl] = useState("");
  const [pushPoster, setPushPoster] = useState("");
  const [pushSending, setPushSending] = useState(false);
  const [pushResult, setPushResult] = useState("");
  const [pushFailureAt, setPushFailureAt] = useState(null);
  const [pushScheduleDate, setPushScheduleDate] = useState("");
  const [pushScheduleTime, setPushScheduleTime] = useState("");

  const [selectedUserIds, setSelectedUserIds] = useState(new Set());

  // What's New (feature updates) State
  const [wnEmoji, setWnEmoji] = useState("");
  const [wnTitle, setWnTitle] = useState("");
  const [wnDesc, setWnDesc] = useState("");
  const [wnEditingId, setWnEditingId] = useState(null);
  const [wnPreviewOpen, setWnPreviewOpen] = useState(false);

  // ── New admin-tools features ──
  const [activeTiers, setActiveTiers] = useState({ dau: 0, wau: 0, mau: 0 }); // active-user tiers
  const [pushStats, setPushStats] = useState(null); // broadcast delivery analytics (RPC)
  const [cronHealth, setCronHealth] = useState(null); // edge-fn / cron health (RPC)
  const [announcementSeverity, setAnnouncementSeverity] = useState("info"); // banner severity
  const [holidayStart, setHolidayStart] = useState("");
  const [holidayEnd, setHolidayEnd] = useState("");
  const [holidayCsvInput, setHolidayCsvInput] = useState("");
  const [shiftCourseCode, setShiftCourseCode] = useState("");
  const [shiftMinutes, setShiftMinutes] = useState(0);
  const [shiftFromDate, setShiftFromDate] = useState("");
  const [conflictWarnings, setConflictWarnings] = useState([]);
  const [relocFrom, setRelocFrom] = useState("");
  const [relocTo, setRelocTo] = useState("");
  const [relocStart, setRelocStart] = useState("");
  const [relocEnd, setRelocEnd] = useState("");
  const [csvPreview, setCsvPreview] = useState(null); // dry-run summary of Bulk CSV
  const [roleUserId, setRoleUserId] = useState("");
  // Must be a value admin_set_role accepts — the old "full" default was
  // rejected as "Unknown role" unless the dropdown was touched first.
  const [roleValue, setRoleValue] = useState("monitor");
  const [roleExpiresAt, setRoleExpiresAt] = useState("");
  const [reEngaging, setReEngaging] = useState(false);
  const [reEngageMsg, setReEngageMsg] = useState("");
  const [inactiveDays, setInactiveDays] = useState(14);
  const configFileRef = useRef(null); // hidden file input for config import
  const [auditActionFilter, setAuditActionFilter] = useState("all");
  const [auditSearch, setAuditSearch] = useState("");
  const [pushTarget, setPushTarget] = useState("all"); // targeted push audience
  const [audienceFilter, setAudienceFilter] = useState({ section: "", course: "", activity: "all", affected: false });
  const [attendanceRisk, setAttendanceRisk] = useState([]);
  const [attendanceRiskUnavailable, setAttendanceRiskUnavailable] = useState(false);
  const [attendanceCoverage, setAttendanceCoverage] = useState(null);
  const [attendanceCoverageUnavailable, setAttendanceCoverageUnavailable] = useState(false);
  const [featureUsageTrend, setFeatureUsageTrend] = useState([]);
  const [featureUsageUnavailable, setFeatureUsageUnavailable] = useState(false);
  const [presentAdmins, setPresentAdmins] = useState([]); // realtime admin presence
  const [scheduleDeployAt, _setScheduleDeployAt] = useState(""); // scheduled config deploy time
  const [relocEmail, setRelocEmail] = useState(""); // email→relocation parser input
  const [viewAsUser, setViewAsUser] = useState(null); // read-only "view as" impersonation
  const [viewAsDate, setViewAsDate] = useState(() => istDate(new Date())); // date picker for view-as schedule (IST today)
  const [selfTest, setSelfTest] = useState(null); // aggregated self-test result
  const [selfTesting, setSelfTesting] = useState(false);
  const [tplLabel, setTplLabel] = useState(""); // new announcement-template name

  // Software Update Config
  const [updatePromptTitle, setUpdatePromptTitle] = useState("");
  const [updatePromptDesc, setUpdatePromptDesc] = useState("");
  const [updatePromptHighlights, setUpdatePromptHighlights] = useState("");

  // Social Flash Notification State
  const [socialFlashTitle, setSocialFlashTitle] = useState("⚡ New Social Update");
  const [socialFlashMsg, setSocialFlashMsg] = useState("Someone added a new status on TermFlow!");
  const [socialFlashIcon, setSocialFlashIcon] = useState("social");
  const [socialFlashDuration, setSocialFlashDuration] = useState(6000);
  const [socialFlashUrl, setSocialFlashUrl] = useState("");
  const [socialFlashSending, setSocialFlashSending] = useState(false);
  const [socialFlashStatus, setSocialFlashStatus] = useState("");

  async function triggerSocialFlashBroadcast() {
    if (isReadOnlyAdmin) { alert(READ_ONLY_MESSAGE); return; }
    if (socialFlashUrl.trim() && !safeUrl(socialFlashUrl)) {
      setSocialFlashStatus("Failed: Enter a valid http, https, mailto, or in-app link.");
      return;
    }
    if (!window.confirm(`Send this social flash live to active sessions?\n\n${socialFlashTitle.trim() || "⚡ New Social Update"}`)) return;
    setSocialFlashSending(true);
    setSocialFlashStatus("");
    try {
      const payload = {
        title: socialFlashTitle.trim() || "⚡ New Social Update",
        message: socialFlashMsg.trim() || "Someone added a new status on TermFlow!",
        iconType: socialFlashIcon,
        duration: parseInt(socialFlashDuration, 10) || 6000,
        url: socialFlashUrl.trim() || null,
        timestamp: Date.now()
      };
      
      const channel = supabase.channel("social-flash-channel");
      await channel.subscribe();
      const sent = await channel.send({
        type: "broadcast",
        event: "social-flash",
        payload
      });
      if (sent !== "ok") throw new Error("The message didn't reach the live service. Try again.");

      window.dispatchEvent(new CustomEvent("social-flash-trigger", { detail: payload }));
      
      setSocialFlashStatus("Broadcast sent live to active users!");
      setTimeout(() => setSocialFlashStatus(""), 4000);
    } catch (err) {
      setSocialFlashStatus("Failed: " + err.message);
    } finally {
      setSocialFlashSending(false);
    }
  }

  function testSocialFlashLocal() {
    const payload = {
      title: socialFlashTitle.trim() || "⚡ New Social Update",
      message: socialFlashMsg.trim() || "Someone added a new status on TermFlow!",
      iconType: socialFlashIcon,
      duration: parseInt(socialFlashDuration, 10) || 6000,
      url: socialFlashUrl.trim() || null,
      timestamp: Date.now()
    };
    window.dispatchEvent(new CustomEvent("social-flash-trigger", { detail: payload }));
  }

  // Feedback Flash Config
  const [feedbackFlashes, setFeedbackFlashes] = useState([]);
  // Minute tick so flash status badges/countdowns stay current while the page sits open
  const [flashNow, setFlashNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setFlashNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  // ── Broadcast Tab Accordion & Announcement Revamp States ──
  const [annFilter, setAnnFilter] = useState("all"); // "all" | "active" | "upcoming" | "expired"
  const [annSearch, setAnnSearch] = useState("");
  const [editingAnnId, setEditingAnnId] = useState(null);
  const [editAnnMsg, setEditAnnMsg] = useState("");
  const [editAnnStart, setEditAnnStart] = useState("");
  const [editAnnEnd, setEditAnnEnd] = useState("");
  const [editAnnTarget, setEditAnnTarget] = useState("global");
  const [editAnnSeverity, setEditAnnSeverity] = useState("info");

  // ── Broadcast Tab Accordion States ──
  const [openBcast, setOpenBcast] = useState({ announcements: true, push: false, social: false });
  const [pushMode, setPushMode] = useState("now");
  const selectBroadcastChannel = (channel) => setOpenBcast({
    announcements: channel === "announcements",
    push: channel === "push",
    social: channel === "social",
  });
  const toggleBroadcastChannel = (channel) => setOpenBcast(current => ({
    announcements: channel === "announcements" && !current.announcements,
    push: channel === "push" && !current.push,
    social: channel === "social" && !current.social,
  }));
  const [openContent, setOpenContent] = useState({ whatsNew: true, quickLinks: false, updatePrompt: false });

  // ── Command Centre State (Week View + Quick Actions + Undo Stack) ──
  const [cmdSection, setCmdSection] = useState("All");       // "All" | "A" | "B"
  const [cmdUndoStack, setCmdUndoStack] = useState([]);      // [{ label, prevOverrides }]
  const [cmdQuickRoom, setCmdQuickRoom] = useState(null);    // { classKey, date } | null
  const [cmdQuickRoomValue, setCmdQuickRoomValue] = useState("");
  const [draggedIdx, setDraggedIdx] = useState(null);        // idx of dragged class card
  // ── Active Overrides Hub State ──
  const [ovrFilterType, setOvrFilterType] = useState("all"); // all|cancelled|room|time|exam|custom
  const [ovrSearch, setOvrSearch] = useState("");
  const [ovrEditKey, setOvrEditKey] = useState(null);        // "date::code" being edited inline
  const [ovrEditValues, setOvrEditValues] = useState({ room: "", start: "", end: "" });

  // Live Editor State
  // The admin site passes the newest timetable; the student app saved it already.
  const [savedSchedule] = useState(getSnapshot);
  const scheduleView = schedule || savedSchedule;
  const liveSchedule = scheduleView.CLASSES || [];
  const [liveEditorDate, setLiveEditorDate] = useState(ymd(new Date()));
  const [liveEditorModal, setLiveEditorModal] = useState(null);
  const allNotifsDialogRef = useDialog(showAllAdminNotifs, () => setShowAllAdminNotifs(false));
  const _reviewDialogRef = useDialog(reviewOpen, () => setReviewOpen(false));
  const viewAsDialogRef = useDialog(!!viewAsUser, () => setViewAsUser(null));
  const liveEditorDialogRef = useDialog(!!liveEditorModal, () => setLiveEditorModal(null));
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);

  // Database Data Explorer State
  const [dbTable, setDbTable] = useState("profiles");
  const [dbRows, setDbRows] = useState([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState("");
  const [dbSearch, setDbSearch] = useState("");
  const [dbColumn, setDbColumn] = useState("all");
  const [dbRefreshKey, setDbRefreshKey] = useState(0);
  const [dbLoadedAt, setDbLoadedAt] = useState(null);
  const [dbSelectedRow, setDbSelectedRow] = useState(null);
  const [dbCopyStatus, setDbCopyStatus] = useState("");
  const [moderationSearch, setModerationSearch] = useState("");
  const [moderationSort, setModerationSort] = useState("expiry");
  const [moderationScope, setModerationScope] = useState("all");
  const [moderationBusyId, setModerationBusyId] = useState(null);
  const [moderationMessage, setModerationMessage] = useState("");
  const [auditExpandedId, setAuditExpandedId] = useState(null);
  // Health-alert recipients live in an admin-only table (not the public flags blob).
  const [alertRecipients, setAlertRecipientsState] = useState([]);
  // Saving replaces the whole list, so nobody may edit it before it has loaded.
  const [alertRecipientsState, setAlertRecipientsLoad] = useState("loading");
  useEffect(() => {
    let alive = true;
    supabase.rpc("admin_get_alert_recipients").then(({ data, error }) => {
      if (!alive) return;
      const loaded = !error && Array.isArray(data);
      if (loaded) setAlertRecipientsState(data);
      setAlertRecipientsLoad(loaded ? "ready" : "failed");
    }, () => { if (alive) setAlertRecipientsLoad("failed"); });
    return () => { alive = false; };
  }, []);

  // Keep original fetched config for diffing
  const [originalFlags, setOriginalFlags] = useState(null);
  // Saved versions from the admin-only table. null = not loaded (table missing,
  // error or empty), so the copy still inside flags is used.
  const [privateHistory, setPrivateHistory] = useState(null);
  const configHistory = privateHistory || originalFlags?.configHistory || [];
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data, error } = await supabase.from("admin_config_history").select("saved_at, author, flags").order("saved_at", { ascending: false, nullsFirst: false });
        if (alive && !error && data?.length) setPrivateHistory(data.map(({ saved_at, author, flags }) => ({ author, flags, timestamp: saved_at })));
      } catch { /* keep the fallback */ }
    })();
    return () => { alive = false; };
  }, []);
  // `updated_at` of the config row as we last loaded/saved it. Used as an
  // optimistic-concurrency token so a second admin's Deploy can't silently
  // clobber a first admin's just-saved changes (last-write-wins guard).
  const [loadedUpdatedAt, setLoadedUpdatedAt] = useState(null);
  // Undo toast for destructive one-click actions. Local-state deletes (list
  // items, bans) fire immediately with no confirm; this gives a short grace
  // window to reverse an accidental click before it's Deployed.
  const [undoToast, setUndoToast] = useState(null); // { label, undo, key }

  // API Health Check — live ping results
  const [healthStatus, setHealthStatus] = useState({ supabase: null, sheets: null, mess: null, push: null });
  const [healthChecking, setHealthChecking] = useState(false);

  // 7-day activity analytics (index 0 = 6 days ago, index 6 = today)
  const [activityChartData, setActivityChartData] = useState(Array(7).fill(0));
  const [peakHour, setPeakHour] = useState(null);

  // Weekly Presence card — selected day index (0 = 6 days ago, 6 = today), sort mode, hour filter
  const [weeklyPresenceDay, setWeeklyPresenceDay] = useState(null);
  const [weeklyPresenceSort, setWeeklyPresenceSort] = useState("time"); // "time" | "name"
  const [weeklyPresenceHourFilter, setWeeklyPresenceHourFilter] = useState(null); // null = all


  // Reactive flag — avoids stale localStorage.getItem() at render time

  // Live Editor Modal — controlled input state (replaces document.getElementById anti-pattern)
  const [modalSection, setModalSection] = useState("All");
  const [cancelVisibility, setCancelVisibility] = useState("show");
  const [modalCancelVisibility, setModalCancelVisibility] = useState("show");
  const [modalRoom, setModalRoom] = useState("");
  const [modalStart, setModalStart] = useState("");
  const [modalEnd, setModalEnd] = useState("");
  const [modalCode, setModalCode] = useState("");
  const [modalName, setModalName] = useState("");
  const [modalIsNew, setModalIsNew] = useState(false);
  const [modalNewType, setModalNewType] = useState("class"); // "class" | "exam" — type for a newly added entry

  // Modern Mobile UI Toggle
  const [isModernUi, setIsModernUi] = useState(() => {
    return localStorage.getItem("pgp2.admin-modern-ui") !== "false";
  });
  useEffect(() => {
    localStorage.setItem("pgp2.admin-modern-ui", isModernUi);
  }, [isModernUi]);

  // A/B Test editor
  const [abTestName, setAbTestName] = useState("");
  const [abTestRollout, setAbTestRollout] = useState(50);
  const [abDeleteKey, setAbDeleteKey] = useState(null);
  const [flagSearch, setFlagSearch] = useState("");

  const admin_id = user?.id || user?.user_id || "unknown";

  // ── Admin roles ──
  // Roles moved off flags.adminRoles (world-readable, client-enforced) onto
  // public.admins, which students cannot read and Postgres actually enforces.
  // These two pieces of state are UX only: they decide what to disable, never
  // what is allowed. can_write_config() is the real gate, so a stale value here
  // costs an admin a confusing error, not unauthorised access.
  const [adminRoster, setAdminRoster] = useState([]);
  const [myRole, setMyRole] = useState(initialRole);
  const [recordSearchKey, setRecordSearchKey] = useState(0);
  const [recordSearchDataset, setRecordSearchDataset] = useState(null);
  function openNotificationDiagnostics(userId = null) {
    if (!hasAdminCapability(myRole, 'diagnostics.read')) return;
    setDiagnosticUserId(userId);
    goToAdminTab('insights', 'delivery');
    requestAnimationFrame(() => document.getElementById('notification-diagnostics-insights')?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
  }
  function openAdminRecordSearch(dataset) {
    const capability = dataset === 'audit' ? 'diagnostics.read' : dataset === 'feedback' ? 'support.read' : 'admin.read';
    if (!hasAdminCapability(myRole, capability)) return;
    goToAdminTab('database');
    setRecordSearchDataset(dataset);
    setRecordSearchKey(current => current + 1);
  }
  const isBidflowWorkspace = activeTab === 'schedule' && scheduleSection === 'bidflow';
  const areaCapability = activeTab === 'schedule' && (scheduleSection === 'class' || isBidflowWorkspace) ? 'schedule.publish'
    : activeTab === 'broadcast' ? 'communications.publish'
    : activeTab === 'moderation' ? 'moderation.write' : 'system.publish';
  const isReadOnlyAdmin = !originalFlags || !hasAdminCapability(myRole, areaCapability);
  const setFlags = next => {
    if (isReadOnlyAdmin) { alert(READ_ONLY_MESSAGE); return; }
    applyFlags(next);
  };
  // admin_set_role / admin_remove_role refuse anyone but a superadmin.
  const canManageRoles = myRole === "superadmin";
  function runAdminCommand(id) {
    const command=availableAdminCommands(myRole).find(item=>item.id===id);
    if(!command) return;
    if(id==='publication-history') { openAdminRecordSearch('versions'); return; }
    if(id==='notification-diagnostics') { openNotificationDiagnostics(); return; }
    setActiveTab(command.tab, command.focus || command.section);
    if(command.section) setScheduleSection(command.section);
    if(command.day!==undefined) {
      const date=adminCommandDate(command.day);
      if(command.section==='menu') setMenuTargetDate(date); else setLiveEditorDate(date);
    }
  }
  // Grant by email or Clerk user ID. An unknown email can't be granted (no
  // user_id to key on), but a raw user_xxx id is accepted as-is for accounts
  // that haven't loaded into allUsers.
  const roleQuery = roleUserId.trim().toLowerCase();
  const roleTarget = !roleQuery ? null
    : allUsers.find(u => u.email?.toLowerCase() === roleQuery || u.user_id?.toLowerCase() === roleQuery)
      || (roleQuery.startsWith("user_") ? { user_id: roleUserId.trim() } : null);

  async function fetchAdminRoles() {
    const [roster, mine] = await Promise.allSettled([listAdminRoles(), myAdminRole()]);
    if (mine.status === 'rejected') throw mine.reason;
    if (roster.status === 'rejected') console.warn("Could not load the admin roster:", roster.reason?.message);
    // Expiry is enforced in Postgres (admins.expires_at → admin_role() returns
    // null once expired); resolveEffectiveRole just validates the role name.
    const rawRoster = roster.status === 'fulfilled' ? roster.value : null;
    return { roster: rawRoster, mine: resolveEffectiveRole(mine.value) };
  }
  async function refreshAdminRoles() {
    try {
      const { roster, mine } = await fetchAdminRoles();
      if (roster) setAdminRoster(roster);
      setMyRole(mine);
    } catch (e) {
      console.warn("Could not load admin roles:", e.message);
    }
  }
  useEffect(() => {
    let alive = true;
    fetchAdminRoles()
      .then(({ roster, mine }) => { if (!alive) return; if (roster) setAdminRoster(roster); setMyRole(mine); })
      .catch((e) => console.warn("Could not load admin roles:", e.message));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const watcher = watchAdminRole({
      loadRole: async () => resolveEffectiveRole(await myAdminRole()),
      onRole: setMyRole,
    });
    return () => watcher.stop();
  }, [admin_id]);

  useEffect(() => {
    if (admin_id) {
      logAdminAction(admin_id, "admin_sign_in", {
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
        time: new Date().toISOString(),
      });
    }
  }, [admin_id]);

  // Realtime presence — who else is in the admin panel right now
  useEffect(() => {
    const ch = supabase.channel("admin-presence", { config: { presence: { key: admin_id } } });
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState();
      const seen = {}; const uniq = [];
      Object.values(state).flat().forEach(p => { if (p?.id && !seen[p.id]) { seen[p.id] = 1; uniq.push({ id: p.id, name: p.name }); } });
      setPresentAdmins(uniq);
    });
    ch.subscribe(async status => {
      if (status === "SUBSCRIBED") await ch.track({ id: admin_id, name: user?.firstName || user?.username || "Admin" });
    });
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin_id]);

  useEffect(() => {
    if (LEGACY_DATABASE_EXPLORER && activeTab === "database") {
      let isMounted = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset loading UI before async fetch
      setDbLoading(true); setDbError(""); setDbSelectedRow(null);
      supabase.from(dbTable).select("*").limit(50).then(({ data, error }) => {
        if (!isMounted) return;
        if (error) setDbError(error.message);
        else { setDbRows(data || []); setDbLoadedAt(new Date()); }
        setDbLoading(false);
      });
      return () => { isMounted = false; };
    }
  }, [activeTab, dbTable, dbRefreshKey]);

  useEffect(() => {
    const handleOpen = () => setIsCommandPaletteOpen(true);
    document.addEventListener("open-admin-command-palette", handleOpen);
    return () => document.removeEventListener("open-admin-command-palette", handleOpen);
  }, []);


  // The old shared push secret lived in localStorage — clear any leftover copy.
  // (get-metrics is still deployed, gated by diagnostics.read, but nothing in
  // the dashboard displayed its result, so it is no longer fetched on load.)
  useEffect(() => { try { localStorage.removeItem("pgp2.push-admin-key"); } catch { /* storage unavailable */ } }, []);

  // Fetches everything; loading flags start true at mount, so only the manual
  // Refresh action needs to flip them back on (see fetchDashboardData below).
  const loadDashboardData = async () => {
    async function fetchStatsAndUsers() {
      try {
        // profiles still holds pre-cutover DEV ghost rows (kept as the data
        // source for migrate-user's on-login restore). Exclude them so the
        // stats reflect the Clerk PROD instance. If the RPC is gone (post
        // Phase 2 cleanup) the filter is simply empty.
        const [{ data, error }, devIdsRes] = await Promise.all([
          supabase.from("profiles").select("user_id, email, courses, last_seen_at, updated_at"),
          supabase.rpc("get_dev_user_ids"),
        ]);
        const devIds = new Set((devIdsRes.data || []).map(r => (typeof r === "string" ? r : r.dev_user_id)));
        if (error) {
          console.error("Supabase Error:", error);
          setTotalUsers("Error: " + error.message);
        } else if (data) {
          const historyNow = Date.now();
          setPresenceAsOf(historyNow);
          const prodRows = data.filter(d => !devIds.has(d.user_id));
          setTotalUsers(prodRows.length);
          let allEnrolled = [];
          const usersWithNames = prodRows.map(d => {
            if (d.courses) {
               const courses = Object.keys(d.courses).filter(c => !c.startsWith("_"));
               allEnrolled.push(...courses);
            }
            return {
              user_id: d.user_id,
              email: d.email,
              name: d.courses?._name || "Student",
              courses: d.courses,
              last_seen_at: d.last_seen_at,
              updated_at: d.updated_at,
            };
          });
          setAllUsers(usersWithNames);

          const todayKey = istDateKey(historyNow);

          // Snapshot fallback for deployments where the durable-history RPC
          // has not landed yet. A successful RPC below replaces these values.
          const dau = prodRows.filter(d => d.last_seen_at && istDateKey(d.last_seen_at) === todayKey).length;
          setActiveUsers(dau);

          // Rolling active-user tiers (last 1 / 7 / 30 days) for retention at a glance
          const nowTs = Date.now();
          const within = days => prodRows.filter(d => d.last_seen_at && (nowTs - new Date(d.last_seen_at).getTime()) <= days * 86400000).length;
          setActiveTiers({ dau, wau: within(7), mau: within(30) });

          // Build 7-day calendar bar chart and peak hour using prod users only
          const fallbackDayKeys = Array.from({ length: 7 }, (_, i) => istDateKey(historyNow - (6 - i) * 86400000));
          const counts = Array(7).fill(0);
          const hourCounts = Array(24).fill(0);
          prodRows.forEach(row => {
             if (!row.last_seen_at) return;
             const rowDate = new Date(row.last_seen_at);
             const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(rowDate)) % 24;
             hourCounts[hour]++;
             const dayIndex = fallbackDayKeys.indexOf(istDateKey(rowDate));
             if (dayIndex >= 0) counts[dayIndex]++;
          });
          setActivityChartData(counts);
          setPeakHour(hourCounts.indexOf(Math.max(...hourCounts, 0)));

          const { data: history, error: historyError } = await supabase
            .rpc("admin_get_presence_history", { p_days: 30 });
          if (!historyError && Array.isArray(history)) {
            const prodIds = new Set(prodRows.map(row => row.user_id));
            const cleanHistory = history.filter(row => prodIds.has(row.user_id));
            setPresenceHistory(cleanHistory);
            setPresenceHistoryAvailable(true);

            const dayKeys = Array.from({ length: 7 }, (_, i) => istDateKey(historyNow - (6 - i) * 86400000));
            const durableCounts = dayKeys.map(key => cleanHistory.filter(row => row.activity_date === key).length);
            const durableHours = Array(24).fill(0);
            cleanHistory.forEach(row => {
              Object.entries(row.hourly_heartbeats || {}).forEach(([hour, count]) => {
                const hourNumber = Number(hour);
                if (count > 0 && hourNumber >= 0 && hourNumber < 24) durableHours[hourNumber]++;
              });
            });
            const durableToday = new Set(cleanHistory.filter(row => row.activity_date === todayKey).map(row => row.user_id)).size;
            const lastSevenKeys = new Set(dayKeys);
            const durableWeek = new Set(cleanHistory.filter(row => lastSevenKeys.has(row.activity_date)).map(row => row.user_id)).size;
            const durableMonth = new Set(cleanHistory.map(row => row.user_id)).size;
            setActiveUsers(durableToday);
            setActiveTiers({ dau: durableToday, wau: durableWeek, mau: durableMonth });
            setActivityChartData(durableCounts);
            setPeakHour(durableHours.some(Boolean) ? durableHours.indexOf(Math.max(...durableHours)) : null);
          } else {
            setPresenceHistory([]);
            setPresenceHistoryAvailable(false);
          }

          // Tally popular courses
          const courseCounts = {};
          allEnrolled.forEach(c => { courseCounts[c] = (courseCounts[c] || 0) + 1; });
          const topCourses = Object.entries(courseCounts).sort((a,b) => b[1] - a[1]).slice(0, 3);
          setPopularCourses(topCourses);
        } else {
          setTotalUsers("No data returned");
        }
      } catch (e) {
        console.error("Fetch Error:", e);
        setTotalUsers("Error: " + e.message);
      }
    }

    async function fetchDbSize() {
      try {
        const { data, error } = await supabase.rpc("get_db_size");
        if (error) {
          setDbSize("Error");
        } else {
          setDbSize(data || "N/A");
        }
      } catch (e) {
        setDbSize("Error");
      }
    }

    async function fetchFeedbackAndLogs() {
      const { data: fb } = await supabase.from("feedback").select("*").order("created_at", { ascending: false }).limit(200);
      if (fb) {
        const { data: activity } = await supabase.rpc("admin_feedback_activity");
        const byId = new Map((activity || []).map(row => [row.feedback_id, row]));
        const recent = new Set(fb.map(item => item.id));
        const missing = [...byId.keys()].filter(id => !recent.has(id));
        const older = missing.length ? await supabase.from("feedback").select("*").in("id",missing) : null;
        setFeedbackList([...fb, ...(older?.data || [])].map(item => ({
          ...item, activity: byId.get(item.id),
        })).sort((a,b) => Date.parse(b.activity?.last_activity || b.created_at) - Date.parse(a.activity?.last_activity || a.created_at)));
      }

      const [triageResult, handoffResult, responseColumns, incidentColumns] = await Promise.all([
        supabase.from("admin_feedback_triage").select("*").limit(500),
        supabase.from("admin_handoff_notes").select("*").order("updated_at", { ascending: false }).limit(100),
        supabase.from("admin_feedback_triage").select("response_target_hours, first_reply_queued_at").limit(1),
        supabase.from("admin_handoff_notes").select("incident_key, resolved_at").limit(1),
      ]);
      setTriageUnavailable(!!triageResult.error);
      setResponseTrackingUnavailable(!!responseColumns.error);
      if (!triageResult.error) setFeedbackTriage(Object.fromEntries((triageResult.data || []).map(row => [row.feedback_id, row])));
      setHandoffUnavailable(!!handoffResult.error);
      setIncidentTrackingUnavailable(!!incidentColumns.error);
      if (!handoffResult.error) setHandoffNotes(handoffResult.data || []);

      const { data: logs } = await supabase.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(200);
      if (logs) {
        setAuditLogs(logs);
        const signIns = logs.filter(l => l.action?.toLowerCase().includes("sign_in"));
        if (signIns.length > 0) setLoginAuditLog(signIns.slice(0, 20));
      }
      try {
        const { data: logins } = await supabase
          .from("admin_audit_logs")
          .select("*")
          .ilike("action", "%sign_in%")
          .order("created_at", { ascending: false })
          .limit(20);
        if (Array.isArray(logins) && logins.length > 0) {
          setLoginAuditLog(logins);
        }
      } catch { }

      try {
        const { data: versions, error: versionError } = await supabase.rpc("get_app_versions");
        setSwVersions(!versionError && Array.isArray(versions)
          ? versions.map(row => ({ sw_version: row.version, count: Number(row.students) || 0, is_latest: Boolean(row.is_latest) }))
          : false);
      } catch {
        setSwVersions(false);
      }
    }

    async function fetchInsightsRpcs() {
      // Both are SECURITY DEFINER RPCs (see 20260731120000_admin_insights_rpcs.sql).
      // If not yet deployed, leave state null so the cards show a "deploy" hint.
      const { data: ps, error: psErr } = await supabase.rpc("get_push_broadcast_stats");
      if (!psErr && Array.isArray(ps)) setPushStats(ps);
      const { data: ch, error: chErr } = await supabase.rpc("get_cron_health");
      if (!chErr && Array.isArray(ch)) setCronHealth(ch);
      const { data: featureRows, error: featureError } = await supabase.rpc("admin_feature_usage_trend");
      setFeatureUsageUnavailable(Boolean(featureError));
      if (!featureError) setFeatureUsageTrend(featureRows || []);

      try {
        const { data: hourlyRpc, error: rpcErr } = await supabase.rpc("get_hourly_activity_heatmap");
        setPeakHeatmapData(!rpcErr && Array.isArray(hourlyRpc) ? hourlyRpc : false);
      } catch {
        setPeakHeatmapData(false);
      }
    }

    async function fetchExtraAdminStats() {
      try {
        // push_subscriptions / friend_pings / attendance are RLS-locked to the
        // requesting user, so counting them client-side only sees the admin's
        // own rows. get_admin_stats() (SECURITY DEFINER) returns true
        // cohort-wide aggregates; fall back to the clipped counts if the RPC
        // is ever dropped.
        const [riskSettled, shareSettled, pushTokenSettled, statsSettled] = await Promise.allSettled([
          supabase.rpc("admin_attendance_risk"),
          supabase.from("share_codes").select("*"),
          supabase.from("push_subscriptions").select("user_id", { count: "exact", head: true }),
          supabase.rpc("get_admin_stats"),
        ]);

        if (riskSettled.status === "fulfilled") {
          const riskResult = riskSettled.value;
          setAttendanceRiskUnavailable(Boolean(riskResult?.error));
          if (!riskResult?.error) setAttendanceRisk(riskResult?.data || []);
        } else {
          setAttendanceRiskUnavailable(true);
        }

        if (shareSettled.status === "fulfilled" && shareSettled.value?.data) {
          setShareCodes(shareSettled.value.data);
        }

        if (
          pushTokenSettled.status === "fulfilled"
          && !pushTokenSettled.value?.error
          && typeof pushTokenSettled.value?.count === "number"
        ) {
          setPushTokenCount(pushTokenSettled.value.count);
        } else {
          setPushTokenCount(null);
        }

        try {
          const { count: regCount } = await supabase
            .from("profiles")
            .select("user_id", { count: "exact", head: true })
            .not("courses->_registro", "is", null);
          if (typeof regCount === "number") setRegistroAdopterCount(regCount);
        } catch { }

        const { data: stats, error: statsErr } = statsSettled.status === "fulfilled"
          ? (statsSettled.value || {})
          : { error: true };
        if (!statsErr && stats) {
          setPushSubCount(stats.push_subscriptions ?? 0);
          setFriendPingsCount(stats.friend_pings ?? 0);
          setSkipStats(stats.skips_by_course || []);
          if (stats.push_user_ids && stats.push_user_ids.length > 0) {
            setPushSubscribersList(stats.push_user_ids);
          } else {
            // Fallback: try fetching user IDs directly if admin has access
            supabase.from("push_subscriptions").select("user_id").then(({ data: directSubs }) => {
              if (directSubs && directSubs.length > 0) {
                setPushSubscribersList([...new Set(directSubs.map(s => s.user_id).filter(Boolean))]);
              }
            }).catch(() => {});
          }
          return;
        }

        const { count: pCount } = await supabase.from("push_subscriptions").select("*", { count: "exact", head: true });
        setPushSubCount(pCount ?? 0);

        const { count: fCount } = await supabase.from("friend_pings").select("*", { count: "exact", head: true });
        setFriendPingsCount(fCount ?? 0);

        const { data: att } = await supabase.from("attendance").select("session_key, status").eq("status", "absent");
        if (att) {
           const skipsByCourse = {};
           att.forEach(a => {
              // session_key: YYYY-MM-DD_HH:MM_CODE_SECTION
              const parts = a.session_key.split("_");
              if (parts.length >= 3) {
                 const code = parts[2];
                 skipsByCourse[code] = (skipsByCourse[code] || 0) + 1;
              }
           });
           const topSkips = Object.entries(skipsByCourse).sort((a,b) => b[1] - a[1]).slice(0, 5);
           setSkipStats(topSkips);
        }
      } catch (e) {
         // ignore
      }
    }

    async function fetchAttendanceCoverage() {
      try {
        const { data, error } = await supabase.rpc("admin_attendance_coverage");
        setAttendanceCoverageUnavailable(Boolean(error));
        setAttendanceCoverage(error ? null : (data || []));
      } catch {
        setAttendanceCoverageUnavailable(true);
        setAttendanceCoverage(null);
      }
    }

    // Not awaited: a slow sign-in service shouldn't hold up the rest of the page.
    loadAccountCount().then(setAccountCount);
    await Promise.all([
      fetchStatsAndUsers(),
      fetchDbSize(),
      fetchFeedbackAndLogs(),
      fetchExtraAdminStats(),
      fetchAttendanceCoverage(),
      fetchInsightsRpcs()
    ]);
    
    setStatsLoading(false);
    setLoadingUsers(false);
  };

  // Planned pushes leave the queue on the server when they are sent. Without this, a
  // page left open would show a sent push as missed.
  const publishedFlags = useRef(originalFlags);
  useEffect(() => { publishedFlags.current = originalFlags; }, [originalFlags]);
  const syncPushQueues = async () => {
    const loaded = publishedFlags.current;
    if (!loaded) return;
    const { data } = await supabase.from("system_config").select("flags").eq("id", "global").single();
    // Something was published while this loaded, so this copy may be the older one.
    if (!data?.flags || publishedFlags.current !== loaded) return;
    const server = data.flags;
    const differs = PUSH_QUEUES.filter(key => canonicalJson(server[key] || []) !== canonicalJson(loaded[key] || []));
    if (!differs.length) return;
    applyFlags(current => ({ ...current, ...Object.fromEntries(differs.map(key => [key, syncQueue(current[key], loaded[key], server[key])])) }));
    setOriginalFlags(current => ({ ...current, ...Object.fromEntries(differs.map(key => [key, server[key] || []])) }));
  };

  // Manual Refresh action — an event handler, so sync setState here is fine
  const fetchDashboardData = () => {
    syncPushQueues().catch(() => {});
    setStatsLoading(true);
    setLoadingUsers(true);
    return loadDashboardData();
  };

  useEffect(() => {
    // All setState calls inside happen after awaits; the analyzer just can't
    // see through Promise.all of async fns. Loading flags already default true.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDashboardData();

    async function fetchConfig() {
      try {
        const { data } = await supabase.from("system_config").select("*").eq("id", "global").single();
        if (data) {
          setLoadedUpdatedAt(data.updated_at ?? null);
          if (data.announcement) {
            setActiveAnnouncement(data.announcement);
            setAnnouncement(data.announcement);
          }
          if (data.flags) {
            applyFlags(prev => ({ ...prev, ...data.flags }));
            setOriginalFlags(data.flags);
            setOriginalAnnouncement(data.announcement ?? null);
            if (data.flags.updatePrompt) {
              setUpdatePromptTitle(data.flags.updatePrompt.title || "");
              setUpdatePromptDesc(data.flags.updatePrompt.desc || "");
              setUpdatePromptHighlights(data.flags.updatePrompt.highlights?.join("\n") || "");
            }
            if (data.flags.feedbackFlashes) {
              setFeedbackFlashes(data.flags.feedbackFlashes);
            } else if (data.flags.feedbackFlash) {
              setFeedbackFlashes([{ ...data.flags.feedbackFlash, id: Date.now().toString() }]);
            }
          }
        }
      } catch (e) {
        // Table likely doesn't exist yet
      }
    }
    fetchConfig();
    // Mount-only initial load. loadDashboardData is recreated each render, so
    // listing it would refetch on every render — the empty deps are intentional.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Memoised: the review window starts over whenever this object changes.
  const preparedFlags=useMemo(()=>composePublicationFlags(flags,feedbackFlashes,{title:updatePromptTitle,desc:updatePromptDesc,highlights:updatePromptHighlights.split('\n').filter(line=>line.trim())},originalFlags),
    [flags,feedbackFlashes,updatePromptTitle,updatePromptDesc,updatePromptHighlights,originalFlags]);
  const changesCount=pendingPublicationChanges(originalFlags,preparedFlags,originalAnnouncement,activeAnnouncement);

  // Keyboard shortcuts. Must sit below `changesCount`: the dependency array is
  // evaluated during render, so declaring it earlier hit the TDZ and crashed
  // the whole admin view ("Cannot access 'changesCount' before initialization").
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (changesCount > 0 && !isReadOnlyAdmin) openReviewChanges();
        return;
      }
      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        setIsCommandPaletteOpen(true);
      } else if (e.key === "?") {
        e.preventDefault();
        setShowShortcutsHelp(v => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [changesCount, isReadOnlyAdmin]);

  async function openReviewChanges() {
    setReviewDrift(null);
    const diff = diffFlags(_withoutHistory(originalFlags), _withoutHistory(preparedFlags || flags));
    setStagedDiff(diff);
    setReviewOpen(true);
    if (!loadedUpdatedAt) return;
    const { data: cur } = await supabase.from("system_config").select("updated_at").eq("id", "global").single();
    if (cur?.updated_at && cur.updated_at !== loadedUpdatedAt) setReviewDrift({ when: cur.updated_at });
  }

  function requestAdminConfirmation(config) {
    setAdminConfirmValue("");
    setAdminConfirm(config);
  }

  async function runAdminConfirmation() {
    if (!adminConfirm?.onConfirm) return;
    if (adminConfirm.requireText && adminConfirmValue.trim().toUpperCase() !== adminConfirm.requireText.toUpperCase()) return;
    setAdminConfirmBusy(true);
    try {
      await adminConfirm.onConfirm();
      setAdminConfirm(null);
      setAdminConfirmValue("");
    } finally {
      setAdminConfirmBusy(false);
    }
  }

  function requestDiscardChanges() {
    requestAdminConfirmation({
      title: "Discard staged changes?",
      description: `${changesCount} staged change${changesCount === 1 ? "" : "s"} will be reset to the currently deployed configuration.`,
      impact: "Students are not affected because these edits are not live yet.",
      confirmLabel: "Discard changes",
      tone: "danger",
      onConfirm: () => {
        applyFlags(originalFlags);
        // These are edited outside `flags`, so they are reset with it.
        setActiveAnnouncement(originalAnnouncement);
        setFeedbackFlashes(originalFlags.feedbackFlashes || []);
        setUpdatePromptTitle(originalFlags.updatePrompt?.title || "");
        setUpdatePromptDesc(originalFlags.updatePrompt?.desc || "");
        setUpdatePromptHighlights((originalFlags.updatePrompt?.highlights || []).join("\n"));
        setDraftBases({});
      },
    });
  }

  async function saveConfig() { setReviewOpen(true); }

  // Shared push sender. Pass a targetUserId to deliver only to that user's devices
  // (used by "Send test to me"); omit it to broadcast to everyone.
  async function postPush({ targetUserId } = {}) {
    // send-push refuses monitors server-side; this just says why up front.
    if (isReadOnlyAdmin) { setPushResult(READ_ONLY_MESSAGE); return; }
    const sessionToken = await window.Clerk?.session?.getToken();
    if (!sessionToken) { setPushResult("Your admin session is unavailable. Refresh and sign in again."); return; }
    setPushSending(true);
    setPushResult("");
    try {
      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          title: pushTitle.trim(),
          body: pushBody.trim(),
          url: pushUrl.trim() || "/",
          image: pushImage(pushPoster),
          ...(targetUserId ? { target_user_id: targetUserId } : {}),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setPushFailureAt(Date.now());
        setPushResult(`Failed: ${data.error || resp.status}`);
      } else if (targetUserId) {
        setPushResult(`Test queued for ${data.queued ?? 0} user(s). Check your device and delivery diagnostics; queueing does not confirm display.`);
        await logAdminAction(admin_id, "push_test", { title: pushTitle.trim() });
      } else {
        const n = data.queued ?? 0;
        setPushResult(`Queued for ${n} user${n !== 1 ? "s" : ""}. Device delivery is tracked separately in diagnostics.`);
        setPushTitle(""); setPushBody(""); setPushUrl(""); setPushPoster("");
        await logAdminAction(admin_id, "push_broadcast", { title: pushTitle.trim() });
      }
    } catch (e) {
      setPushFailureAt(Date.now());
      setPushResult("Error: " + e.message);
    }
    setPushSending(false);
  }

  async function sendPushBroadcast() {
    if (pushPoster.trim() && !pushImage(pushPoster)) return alert("Use an HTTPS image URL or a path starting with /.");
    if (!pushTitle.trim() || !pushBody.trim()) return alert("Fill in title and message.");
    const dup = recentDuplicatePush(pushTitle);
    if (dup && !confirm(`⚠️ A push titled "${dup.title}" was already sent ${Math.round((nowMs() - new Date(dup.sent_at).getTime()) / 60000)} min ago to ${dup.total} device(s).\n\nSend this one anyway?`)) return;
    if (inQuietHours(nowMs()) && !confirm(`⚠️ It's currently quiet hours (${quietHours.start}–${quietHours.end} IST). Sending now will buzz every device.\n\nSend anyway?`)) return;
    if (!confirm(`Send this push notification to ALL subscribed devices?\n\n${pushTitle}\n${pushBody}`)) return;
    await postPush();
  }

  // Sends now to the chosen audience (section, course, saved or custom).
  async function sendPushToAudience() {
    if (pushPoster.trim() && !pushImage(pushPoster)) return alert("Use an HTTPS image URL or a path starting with /.");
    const ids = audienceIds(pushTarget);
    if (!ids || ids.length === 0) return alert("No recipients match that audience.");
    if (!pushTitle.trim() || !pushBody.trim()) return alert("Fill in title and message.");
    const dup = recentDuplicatePush(pushTitle);
    if (dup && !confirm(`⚠️ A push titled "${dup.title}" was already sent ${Math.round((nowMs() - new Date(dup.sent_at).getTime()) / 60000)} min ago. Send this one anyway?`)) return;
    if (inQuietHours(nowMs()) && !confirm(`⚠️ It's currently quiet hours (${quietHours.start}–${quietHours.end} IST). Sending now will buzz their devices.\n\nSend anyway?`)) return;
    setPushSending(true); setPushResult("");
    try {
      const res = await pushToUserIds(ids, { title: pushTitle.trim(), body: pushBody.trim(), url: pushUrl.trim() || "/", image: pushImage(pushPoster), confirmMsg: `Send this push to ${ids.length} user(s) in "${pushTarget}"?` });
      if (res?.ok) {
        setPushResult(`Queued for ${res.data.queued ?? ids.length} user(s). Check diagnostics for delivery.`);
        setPushTitle(""); setPushBody(""); setPushUrl(""); setPushPoster("");
        await logAdminAction(admin_id, "push_targeted", { target: pushTarget, count: ids.length });
      } else if (res) { setPushFailureAt(Date.now()); setPushResult(`Failed: ${res.data?.error || "error"}`); }
    } catch (e) {
      setPushFailureAt(Date.now());
      setPushResult("Error: " + e.message);
    }
    setPushSending(false);
  }

  async function sendTestPushToMe() {
    if (pushPoster.trim() && !pushImage(pushPoster)) return alert("Use an HTTPS image URL or a path starting with /.");
    if (!pushTitle.trim() || !pushBody.trim()) return alert("Fill in title and message.");
    await postPush({ targetUserId: admin_id });
  }

  // ── Audience-size preview ──
  // Estimates how many loaded users match an announcement/push target. Mirrors
  // announcementTargetMatches() in App.jsx. Returns null when it can't be known
  // client-side (e.g. has_friends, which isn't in the profiles projection).
  function audienceCount(target) {
    if (!target || target === "global") return allUsers.length;
    if (target === "has_friends") return null;
    if (target === "section_A" || target === "section_B") {
      const section = target.endsWith("A") ? "A" : "B";
      return allUsers.filter(u => Object.entries(u.courses || {}).some(([code, value]) => !code.startsWith("_") && (value === section || code.endsWith(`_${section}`)))).length;
    }
    if (target.startsWith("subject_")) {
      const code = target.replace("subject_", "");
      return allUsers.filter(u => Object.keys(u.courses || {}).some(c => c === code || c.startsWith(code + "_"))).length;
    }
    return null;
  }

  function snapshotBulkOverrides(label) {
    const backup = {
      label,
      prevOverrides: JSON.parse(JSON.stringify(flags.classOverrides || {})),
      timestamp: new Date().toISOString(),
    };
    setLastBulkOverrideBackup(backup);
    try {
      sessionStorage.setItem("pgp2.bulk-override-backup", JSON.stringify(backup));
    } catch {}
  }

  function undoLastBulkOverrides() {
    if (!lastBulkOverrideBackup) return;
    if (!confirm(`Restore class overrides to before "${lastBulkOverrideBackup.label}"?`)) return;
    setFlags(f => ({ ...f, classOverrides: lastBulkOverrideBackup.prevOverrides || {} }));
    logAdminAction(admin_id, "bulk_override_rollback", { label: lastBulkOverrideBackup.label });
    setLastBulkOverrideBackup(null);
    try {
      sessionStorage.removeItem("pgp2.bulk-override-backup");
    } catch {}
  }

  async function runFeedDiffPreview() {
    setFeedDiffLoading(true);
    setFeedDiffError("");
    try {
      const fresh = await fetchSchedule(true);
      // A failed read comes back as the saved timetable, which would look like a match.
      if (fresh?._meta?.status === "error") throw new Error(fresh._meta.message);
      const incoming = fresh?.CLASSES || [];
      setFeedDiffPreview(diffScheduleFeeds(liveSchedule, incoming));
    } catch (e) {
      setFeedDiffError(e?.message || "Failed to fetch live feed");
    } finally {
      setFeedDiffLoading(false);
    }
  }

  // ── Holiday / day-off bulk cancel ──
  function applyHolidayCancel() {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    if (!holidayStart || !holidayEnd) return alert("Pick a start and end date.");
    if (holidayEnd < holidayStart) return alert("End date must be after start date.");
    const affected = liveSchedule.filter(c => c.date >= holidayStart && c.date <= holidayEnd && c.type !== "break");
    if (affected.length === 0) return alert("No classes found in that range.");
    if (!confirm(`Cancel ${affected.length} class(es) between ${holidayStart} and ${holidayEnd}? This writes overrides — deploy to apply.`)) return;
    snapshotBulkOverrides(`Holiday ${holidayStart}→${holidayEnd}`);
    const next = { ...flags.classOverrides };
    affected.forEach(c => {
      const key = classOverrideKey(c);
      next[c.date] = { ...(next[c.date] || {}), [key]: { ...cancelOverride(lookupOverride(next[c.date], c) || {}, cancelVisibility), modifiedAt: new Date().toISOString(), modifiedBy: admin_id } };
    });
    setFlags({ ...flags, classOverrides: next });
    logAdminAction(admin_id, "holiday_cancel", { start: holidayStart, end: holidayEnd, count: affected.length });
    setHolidayStart(""); setHolidayEnd("");
    alert(`Staged ${affected.length} cancellations. Review & Deploy Config to apply.`);
  }

  function applyBulkTimeShift() {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    if (!shiftCourseCode || !shiftMinutes || !shiftFromDate) {
      return alert("Pick course, shift minutes, and starting date.");
    }
    const affected = sessionsToShift(liveSchedule, shiftCourseCode, shiftFromDate);
    if (affected.length === 0) return alert(`No sessions of ${shiftCourseCode} found from ${shiftFromDate} onwards.`);
    if (!confirm(`Shift ${affected.length} session(s) of ${shiftCourseCode} by ${shiftMinutes > 0 ? `+${shiftMinutes}` : shiftMinutes} minutes from ${shiftFromDate}? Stages overrides — Review & Deploy to apply.`)) return;
    snapshotBulkOverrides(`Time shift ${shiftCourseCode}`);

    const next = shiftSessions(flags.classOverrides, affected, shiftMinutes, { modifiedAt: new Date().toISOString(), modifiedBy: admin_id });

    setFlags({ ...flags, classOverrides: next });
    logAdminAction(admin_id, "bulk_time_shift", { course: shiftCourseCode, minutes: shiftMinutes, fromDate: shiftFromDate, count: affected.length });
    alert(`Staged time shift for ${affected.length} session(s). Review & Deploy Config to apply.`);
    setShiftCourseCode("");
    setShiftMinutes(0);
    setShiftFromDate("");
  }

  function applyHolidayCsv() {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    const raw = holidayCsvInput.trim();
    if (!raw) return;
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const datesToCancel = [];
    const errors = [];

    lines.forEach((line, idx) => {
      const parts = line.split(",").map(p => p.trim());
      const datePart = parts[0];
      if (idx === 0 && datePart.toLowerCase() === "date") return;
      if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        datesToCancel.push({ date: datePart, label: parts[1] || "Holiday" });
      } else {
        errors.push(`Line ${idx + 1}: Invalid date format "${datePart}" (expected YYYY-MM-DD)`);
      }
    });

    if (errors.length > 0) {
      alert(`CSV parsing issues:\n${errors.slice(0, 5).join("\n")}${errors.length > 5 ? `\n...and ${errors.length - 5} more` : ""}`);
      if (datesToCancel.length === 0) return;
    }

    if (datesToCancel.length === 0) return alert("No valid dates found in CSV.");

    const uniqueDates = [...new Set(datesToCancel.map(d => d.date))];
    const affected = liveSchedule.filter(c => uniqueDates.includes(c.date) && c.type !== "break");

    if (affected.length === 0) return alert(`No classes found on the ${uniqueDates.length} date(s).`);
    if (!confirm(`Cancel ${affected.length} class(es) across ${uniqueDates.length} holiday date(s)? Stages overrides — Review & Deploy to apply.`)) return;
    snapshotBulkOverrides(`Holiday CSV (${uniqueDates.length}d)`);

    const next = { ...(flags.classOverrides || {}) };
    affected.forEach(c => {
      const key = classOverrideKey(c);
      next[c.date] = {
        ...(next[c.date] || {}),
        [key]: { ...cancelOverride(lookupOverride(next[c.date], c) || {}, cancelVisibility), modifiedAt: new Date().toISOString(), modifiedBy: admin_id }
      };
    });

    setFlags({ ...flags, classOverrides: next });
    logAdminAction(admin_id, "bulk_holiday_csv", { dates: uniqueDates, count: affected.length });
    setHolidayCsvInput("");
    alert(`Staged cancellations for ${affected.length} class(es) across ${uniqueDates.length} holiday dates. Review & Deploy Config to apply.`);
  }

  // ── Bulk room relocation (e.g. "all A01 classes → A04" for a date range) ──
  function applyRoomRelocation() {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    const from = relocFrom.trim(), to = relocTo.trim();
    if (!from || !to || !relocStart || !relocEnd) return alert("Fill from-room, to-room and both dates.");
    if (relocEnd < relocStart) return alert("End date must be after start date.");
    const affected = classesInRoom(liveSchedule, flags.classOverrides, from, relocStart, relocEnd);
    if (affected.length === 0) return alert(`No classes found in room ${from} in that range.`);
    if (!confirm(`Move ${affected.length} class(es) from ${from} to ${to} between ${relocStart} and ${relocEnd}? Stages overrides — Review & Deploy to apply.`)) return;
    snapshotBulkOverrides(`Relocate ${from}→${to}`);
    // Keeps any time change that is already there, and only swaps the room.
    const next = moveToRoom(flags.classOverrides, affected, to, { modifiedAt: new Date().toISOString(), modifiedBy: admin_id });
    setFlags({ ...flags, classOverrides: next });
    logAdminAction(admin_id, "room_relocation", { from, to, start: relocStart, end: relocEnd, count: affected.length });
    setRelocFrom(""); setRelocTo(""); setRelocStart(""); setRelocEnd("");
    alert(`Staged ${affected.length} room change(s). Review & Deploy Config to apply.`);
  }

  // ── Email → Room Relocation parser ──────────────────────────
  // Reads a pasted notice like "A01 will be shifted to A04 from 5 Aug to 12 Aug"
  // and pre-fills the Room Relocation form (rooms + date range). Best-effort:
  // fills what it can find, leaves the rest for the admin to complete.
  function parseRelocationEmail() {
    const text = (relocEmail || "").trim();
    if (!text) return alert("Paste the email / notice text first.");
    let filled = [];
    // Rooms: first two room-like tokens (letter(s)+digits), or an explicit "X → Y"
    const arrow = text.match(/\b([A-Z]{1,3}-?\d{1,3})\b\s*(?:→|->|to|shifted to|moved to|changed to)\s*([A-Z]{1,3}-?\d{1,3})\b/i);
    if (arrow) {
      setRelocFrom(arrow[1].toUpperCase()); setRelocTo(arrow[2].toUpperCase());
      filled.push(`room ${arrow[1].toUpperCase()} → ${arrow[2].toUpperCase()}`);
    } else {
      const rooms = [...text.matchAll(/\b([A-Z]{1,3}-?\d{1,3})\b/g)].map(m => m[1].toUpperCase());
      if (rooms[0]) { setRelocFrom(rooms[0]); filled.push(`from ${rooms[0]}`); }
      if (rooms[1]) { setRelocTo(rooms[1]); filled.push(`to ${rooms[1]}`); }
    }
    // Dates: ISO first, else "5 Aug", "Aug 5", "05/08/2026"
    const dates = extractDates(text);
    if (dates[0]) { setRelocStart(dates[0]); filled.push(`from ${dates[0]}`); }
    if (dates[1]) { setRelocEnd(dates[1]); filled.push(`to ${dates[1]}`); }
    else if (dates[0]) { setRelocEnd(dates[0]); } // single-day notice
    alert(filled.length ? `Pre-filled: ${filled.join(", ")}.\nReview the Room Relocation fields below, then Relocate.` : "Couldn't find rooms or dates — fill the form manually.");
  }

  // Extract up to 2 dates (chronological) from free text → ["YYYY-MM-DD", ...]
  function extractDates(text) {
    const MONTHS = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };
    const yr = new Date().getFullYear();
    const found = [];
    // ISO
    [...text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)].forEach(m => found.push(`${m[1]}-${m[2]}-${m[3]}`));
    // "5 Aug" / "5th August" / "Aug 5"
    const iso = (y, mo, d) => `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    [...text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,})\b/g)].forEach(m => {
      const mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
      if (mo !== undefined) found.push(iso(yr, mo, +m[1]));
    });
    [...text.matchAll(/\b([A-Za-z]{3,})\s+(\d{1,2})(?:st|nd|rd|th)?\b/g)].forEach(m => {
      const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
      if (mo !== undefined) found.push(iso(yr, mo, +m[2]));
    });
    // dd/mm/yyyy or dd/mm
    [...text.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)].forEach(m => {
      const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : yr;
      found.push(iso(y, +m[2] - 1, +m[1]));
    });
    return [...new Set(found)].sort();
  }

  // ── Quiet hours: block broadcasts during a configured IST window ─────
  const quietHours = flags.quietHours || { enabled: false, start: "23:00", end: "07:00" };
  // Pass a timestamp (render passes the minute-tick `flashNow`; handlers pass Date.now())
  function inQuietHours(nowMs) {
    if (!quietHours.enabled) return false;
    // current IST wall-clock minutes
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(nowMs ?? LOAD_NOW));
    const h = +parts.find(p => p.type === "hour").value, m = +parts.find(p => p.type === "minute").value;
    const cur = h * 60 + m;
    const [sh, sm] = (quietHours.start || "23:00").split(":").map(Number);
    const [eh, em] = (quietHours.end || "07:00").split(":").map(Number);
    const s = sh * 60 + sm, e = eh * 60 + em;
    return s <= e ? (cur >= s && cur < e) : (cur >= s || cur < e); // handle overnight window
  }

  // ── Announcement template library (stored in flags.announcementTemplates) ──
  function saveAnnouncementTemplate() {
    const label = tplLabel.trim();
    if (!label) return alert("Name the template first.");
    if (!announcement?.trim()) return alert("Type an announcement above to save as a template.");
    const entry = { id: Date.now().toString(), label, text: announcement, severity: announcementSeverity };
    setFlags({ ...flags, announcementTemplates: [...(flags.announcementTemplates || []), entry] });
    setTplLabel("");
  }
  function applyAnnouncementTemplate(t) {
    setAnnouncement(t.text || "");
    if (t.severity) setAnnouncementSeverity(t.severity);
  }
  function removeAnnouncementTemplate(id) {
    const prev = flags.announcementTemplates || [];
    setFlags({ ...flags, announcementTemplates: prev.filter(t => t.id !== id) });
    removeWithUndo("Template removed", () => setFlags(f => ({ ...f, announcementTemplates: putBack(f.announcementTemplates, prev, prev.filter(t => t.id === id)) })));
  }

  // ── Override-only expiry cleanup (past-dated classOverrides) ──
  function purgeStaleOverrides() {
    if (staleOverrideDates.length === 0) return;
    if (!window.confirm(`Remove ${staleOverrideDates.length} past-dated override date(s)? Deploy afterwards to shrink the config students download.`)) return;
    const next = { ...(flags.classOverrides || {}) };
    staleOverrideDates.forEach(d => delete next[d]);
    setFlags({ ...flags, classOverrides: next });
    logAdminAction(admin_id, "purge_stale_overrides", { dates: staleOverrideDates.length });
  }

  // ── Aggregated self-test: ping every service in one click ─────────────
  async function runSelfTest() {
    setSelfTesting(true); setSelfTest(null);
    const checks = [];
    // 1. Supabase DB
    try { const t = Date.now(); const { error } = await supabase.from("system_config").select("id").limit(1); checks.push({ name: "Supabase DB", ok: !error, detail: error ? error.message : `${Date.now() - t}ms` }); }
    catch (e) { checks.push({ name: "Supabase DB", ok: false, detail: e.message }); }
    // 2. Insights RPCs
    try { const { error } = await supabase.rpc("get_push_broadcast_stats"); checks.push({ name: "Insights RPCs", ok: !error, detail: error ? error.message : "responding" }); }
    catch (e) { checks.push({ name: "Insights RPCs", ok: false, detail: e.message }); }
    // 3. Check both scheduled push stages, including jobs that are missing.
    try {
      const { data, error } = await supabase.rpc("get_cron_health");
      if (error) checks.push({ name: "Cron jobs", ok: false, detail: error.message });
      else {
        const issues = pushCronIssues(data, nowMs());
        checks.push({ name: "Push cron jobs", ok: issues.length === 0, detail: issues.length ? issues.join("; ") : "cron submitted requests; HTTP delivery must be checked separately" });
      }
    } catch (e) { checks.push({ name: "Cron jobs", ok: false, detail: e.message }); }
    // 4. Probe each stage without the push secret. A deployed function answers
    // 401; a missing function answers 404. No notification is queued or sent.
    for (const fn of ["class-reminders", "dispatch", "send-push"]) {
      try {
        const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${fn}`, {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
          body: JSON.stringify({ __healthcheck: true }),
        });
        checks.push({ name: `${fn} fn`, ok: resp.status === 401, detail: `HTTP ${resp.status}${resp.status === 404 ? " — function missing" : ""}` });
      } catch (e) { checks.push({ name: `${fn} fn`, ok: false, detail: e.message }); }
    }
    // 5. Google Sheets feed
    try { const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), FEED_CHECK_TIMEOUT_MS); const resp = await fetch(`${FEED_URL}?action=ping`, { signal: ctrl.signal }); clearTimeout(timer); checks.push({ name: "Sheets feed", ok: resp.ok, detail: resp.ok ? "reachable" : `HTTP ${resp.status}` }); }
    catch (e) { checks.push({ name: "Sheets feed", ok: false, detail: e.name === "AbortError" ? "timeout" : e.message }); }
    setSelfTest({ at: new Date().toISOString(), checks });
    setSelfTesting(false);
    await logAdminAction(admin_id, "self_test", { failed: checks.filter(c => !c.ok).length });
  }

  // ── Onboarding funnel: signup → picked section → push → active this week ──
  const funnel = (() => {
    const signedUp = allUsers.length;
    const pickedSection = allUsers.filter(u => Object.keys(u.courses || {}).some(c => !c.startsWith("_"))).length;
    const activeWeek = allUsers.filter(u => u.last_seen_at && (LOAD_NOW - new Date(u.last_seen_at).getTime()) <= 7 * 86400000).length;
    const pushDevices = Number(pushSubCount) || 0;
    return { signedUp, pickedSection, pushDevices, activeWeek };
  })();

  // ── Weekly Presence: durable per-user, per-day IST activity ────────────────
  // Index 0 = 6 days ago, index 6 = today. Before the migration is deployed,
  // this falls back to the old single-last-seen snapshot without pretending it
  // is historical data.
  const weeklyPresence = (() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(presenceAsOf - (6 - i) * 86400000);
      return {
        label: d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" }),
        date: d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }),
        isoDate: istDateKey(d),
        users: [],
        hourBuckets: Array(24).fill(0),
      };
    });

    const usersById = new Map(allUsers.map(user => [user.user_id, user]));
    if (presenceHistoryAvailable) {
      presenceHistory.forEach(record => {
        const day = days.find(item => item.isoDate === record.activity_date);
        const u = usersById.get(record.user_id);
        if (!day || !u) return;
        const seenDate = new Date(record.last_seen_at);
        const firstSeenDate = new Date(record.first_seen_at);
        const recordedHours = Object.entries(record.hourly_heartbeats || {})
          .filter(([, count]) => Number(count) > 0)
          .map(([hour]) => Number(hour))
          .filter(hour => hour >= 0 && hour < 24);
        const hours = recordedHours.length ? recordedHours : [Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(seenDate)) % 24];
        const section = userSection(u);
        const isNew = u.updated_at
          ? Math.abs(new Date(u.updated_at).getTime() - firstSeenDate.getTime()) <= 86400000
          : false;
        day.users.push({
          name: u.name || "Student",
          hour: hours[hours.length - 1],
          hours,
          userId: u.user_id,
          section,
          isNew,
          firstSeenTs: firstSeenDate.getTime(),
          seenTs: seenDate.getTime(),
          heartbeatCount: Number(record.heartbeat_count) || 1,
        });
        hours.forEach(hour => { day.hourBuckets[hour]++; });
      });
      return days;
    }

    allUsers.forEach(u => {
      if (!u.last_seen_at) return;
      const seenDate = new Date(u.last_seen_at);
      const dayIdx = days.findIndex(d => d.isoDate === istDateKey(seenDate));
      if (dayIdx === -1) return;
      const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(seenDate)) % 24;
      // Derive section from the first non-underscore course key
      const courseKeys = Object.keys(u.courses || {}).filter(c => !c.startsWith("_"));
      const section = courseKeys.length > 0
        ? (courseKeys.find(c => /_[ABC]$/.test(c))?.match(/_([ABC])$/)?.[1] || "—")
        : "—";
      // Mark as "new" if they signed up (updated_at) within 24h of the day
      const isNew = u.updated_at
        ? Math.abs(new Date(u.updated_at).getTime() - seenDate.getTime()) <= 86400000
        : false;
      days[dayIdx].users.push({
        name: u.name || "Student",
        hour,
        hours: [hour],
        userId: u.user_id,
        section,
        isNew,
        seenTs: seenDate.getTime(),
        firstSeenTs: seenDate.getTime(),
        heartbeatCount: 1,
      });
      days[dayIdx].hourBuckets[hour]++;
    });

    return days;
  })();

  // ── Ghost users: not seen in 7+ days (only if they ever logged in) ──────────
  const ghostUsers = allUsers.filter(u =>
    u.last_seen_at && (LOAD_NOW - new Date(u.last_seen_at).getTime()) > 7 * 86400000
  );

  // ── Admin action leaderboard: audit actions per admin in the last 7 days ──
  const adminLeaderboard = (() => {
    const cutoff = LOAD_NOW - 7 * 86400000;
    const by = {};
    auditLogs.forEach(l => {
      if (new Date(l.created_at).getTime() < cutoff) return;
      const k = l.admin_id || "unknown";
      (by[k] = by[k] || { id: k, count: 0, last: l.created_at, actions: {} });
      by[k].count++;
      by[k].actions[l.action] = (by[k].actions[l.action] || 0) + 1;
      if (l.created_at > by[k].last) by[k].last = l.created_at;
    });
    return Object.values(by).sort((a, b) => b.count - a.count).slice(0, 8);
  })();

  // ── Config drift: what live config layers on top of the bundled snapshot ──
  const configDrift = (() => {
    const overrideDays = Object.keys(flags.classOverrides || {}).length;
    const overrideClasses = Object.values(flags.classOverrides || {}).reduce((a, d) => a + Object.keys(d).length, 0);
    const announcements = (flags.scheduledAnnouncements || []).length;
    const quickLinks = (flags.quickLinks || []).length;
    const total = overrideClasses + announcements + quickLinks;
    return { overrideDays, overrideClasses, announcements, quickLinks, total };
  })();
  const systemOverview = (() => {
    const maintenance = flags.maintenanceMode ? "Live lockout" : flags.maintenanceWindow?.start || flags.maintenanceWindow?.end ? "Window scheduled" : "Open";
    const staleJobs = cronHealth ? pushCronIssues(cronHealth, LOAD_NOW).length : 0;
    const expiredCount = adminRoster.filter(r => {
      return r.expires_at && new Date(r.expires_at) < new Date();
    }).length;
    const items = [
      ...(changesCount ? [{ id: "changes", tone: "watch", title: `${changesCount} staged change${changesCount === 1 ? "" : "s"}`, detail: "Review and deploy when the configuration is ready.", action: "Review changes", onClick: () => setReviewOpen(true) }] : []),
      ...(expiredCount ? [{ id: "expired-roles", tone: "risk", title: `${expiredCount} expired admin role${expiredCount === 1 ? "" : "s"}`, detail: "Revoke or extend to maintain a clean access roster.", action: "Go to Access", onClick: () => { setActiveTab("system", "access"); requestAnimationFrame(() => document.querySelector(".system-roles-card")?.scrollIntoView({ behavior: "smooth", block: "center" })); } }] : []),
      ...(staleJobs ? [{ id: "jobs", tone: "risk", title: `${staleJobs} automation job${staleJobs === 1 ? " needs" : "s need"} attention`, detail: "Open Insights for the latest cron and service health.", action: "Open health", onClick: () => setActiveTab("insights", "health") }] : []),
      ...(flags.maintenanceMode ? [{ id: "maintenance", tone: "risk", title: "Maintenance lockout is live", detail: "Non-admin students cannot access TermFlow until it is turned off and deployed.", action: "Review lockout", onClick: () => { setActiveTab("system", "maintenance"); requestAnimationFrame(() => document.querySelector(".system-maintenance-card")?.scrollIntoView({ behavior: "smooth", block: "center" })); } }] : []),
    ];
    return { maintenance, staleJobs, items: items.slice(0, 4) };
  })();
  const broadcastOverview = (() => {
    const today = ymd(new Date(flashNow));
    const activeBanners = (flags.scheduledAnnouncements || []).filter(item => item.start <= today && today <= item.end).length;
    const scheduledItems = (flags.scheduledAnnouncements || []).filter(item => item.start > today).length + (flags.scheduledPushes || []).length + (flags.scheduledBroadcasts || []).length + (flags.quickLinks || []).filter(item => item.start > today).length;
    return { activeBanners, scheduledItems, subscribers: Number(pushSubCount) || 0 };
  })();

  // ── Broadcast agenda: all scheduled pushes/announcements/deploys, next 21 days ──
  const broadcastAgenda = (() => {
    const items = [];
    (flags.scheduledPushes || []).forEach(p => items.push({ when: `${p.date || ""} ${p.time || ""}`.trim(), sort: `${p.date || ""}T${p.time || "00:00"}`, kind: "Push", label: p.title || "(push)", color: "var(--live-text)" }));
    (flags.scheduledBroadcasts || []).forEach(p => {
      const at = Number.isFinite(Date.parse(p.sendAt)) ? new Date(Date.parse(p.sendAt) + 5.5 * 3600000).toISOString().slice(0, 16) : "";
      items.push({ when: at.replace("T", " "), sort: at, kind: "Push", label: p.title || "(push)", color: "var(--live-text)" });
    });
    (flags.scheduledAnnouncements || []).forEach(a => items.push({ when: a.start || "", sort: `${a.start || ""}T00:00`, kind: "Announcement", label: (a.text || a.message || "").slice(0, 50) || "(announcement)", color: "var(--amber-text)", end: a.end }));
    (flags.scheduledConfigDeploys || []).forEach(d => items.push({ when: (d.at || "").replace("T", " "), sort: d.at || "", kind: "Config deploy", label: "Queued config", color: "var(--violet)" }));
    (flags.quickLinks || []).filter(q => q.start).forEach(q => items.push({ when: q.start, sort: `${q.start}T00:00`, kind: "Quick link", label: q.title || q.url || "(link)", color: "var(--blue-text)", end: q.end }));
    return items.filter(i => i.sort).sort((a, b) => a.sort.localeCompare(b.sort));
  })();

  // ── Double-send guard: was a similar broadcast sent in the last hour? ──
  // Reads the delivery-analytics RPC (pushStats); returns the matching row or null.
  function recentDuplicatePush(title) {
    const t = (title || "").trim().toLowerCase();
    if (!t || !Array.isArray(pushStats)) return null;
    return pushStats.find(s => (s.title || "").trim().toLowerCase() === t && s.sent_at && (nowMs() - new Date(s.sent_at).getTime()) < 3600000) || null;
  }

  // ── Saved audiences: reusable target filters (flags.savedAudiences) ──
  function saveCurrentAudience() {
    if (pushTarget === "all") return alert("Pick a specific audience first (not Everyone).");
    const label = prompt("Name this audience:", pushTarget === "custom" ? "Custom audience" : pushTarget.replace(/_/g, " "));
    if (!label?.trim()) return;
    const saved = { id: Date.now().toString(), label: label.trim(), target: pushTarget };
    if (pushTarget === "custom") saved.filter = { ...audienceFilter };
    setFlags({ ...flags, savedAudiences: [...(flags.savedAudiences || []), saved] });
  }

  // ── Scheduled-announcement overlap detector ──
  // Two announcements clash if their date ranges overlap AND their audiences
  // intersect (same target, or either is global → everyone).
  const announcementOverlaps = (() => {
    const list = (flags.scheduledAnnouncements || []).filter(a => a.start && a.end);
    const clashes = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const datesOverlap = a.start <= b.end && b.start <= a.end;
        const audienceIntersect = a.target === b.target || a.target === "global" || b.target === "global";
        if (datesOverlap && audienceIntersect) clashes.push({ a, b });
      }
    }
    return clashes;
  })();

  // ── Room / time conflict detector (base snapshot) ──
  const scheduleConflicts = (() => {
    const groups = {};
    liveSchedule.forEach(c => {
      if (c.type === "break" || !c.room || !c.start) return;
      const k = `${c.date}|${c.room}|${c.start}`;
      (groups[k] = groups[k] || []).push(c);
    });
    return Object.entries(groups)
      .filter(([, list]) => new Set(list.map(c => `${c.code}_${c.section || ""}`)).size > 1)
      .map(([k, list]) => {
        const [date, room, start] = k.split("|");
        return { date, room, start, codes: [...new Set(list.map(c => c.code))] };
      })
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 20);
  })();

  // ── Bulk CSV dry-run ──
  function previewCsvImport() {
    if (!bulkCsv.trim()) { setCsvPreview(null); return; }
    const lines = bulkCsv.trim().split("\n");
    let valid = 0; const invalid = []; const sample = [];
    lines.forEach((line, i) => {
      const [date, code, section, room, start, end, cancelStr] = line.split(",").map(s => s?.trim());
      if (!date || !code || !section) { invalid.push(i + 1); return; }
      valid++;
      if (sample.length < 5) {
        sample.push(cancelStr?.toLowerCase() === "true"
          ? `${date} · ${code} (${section}) → CANCELLED`
          : `${date} · ${code} (${section}) → ${[room && `room ${room}`, start && `${start}-${end || "?"}`].filter(Boolean).join(", ") || "no change"}`);
      }
    });
    setCsvPreview({ valid, invalid, sample, total: lines.length });
  }

  // ── Config import (JSON restore) ──
  // Note: rollback to a previous deploy already exists as the "Restore Past
  // Version" dropdown in the save footer (reads admin_config_history).
  function handleImportConfig(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const nextFlags = parsed.flags || parsed;
        if (!nextFlags || typeof nextFlags !== "object") throw new Error("No flags object found.");
        if (!confirm("Import this config? It replaces the current unsaved flags — review & Deploy to apply.")) return;
        setFlags(withoutPastPushes(_withoutHistory(nextFlags)));
        if (parsed.announcement !== undefined) setActiveAnnouncement(parsed.announcement);
        setUpdatePromptTitle(nextFlags.updatePrompt?.title || "");
        setUpdatePromptDesc(nextFlags.updatePrompt?.desc || "");
        setUpdatePromptHighlights((nextFlags.updatePrompt?.highlights || []).join("\n"));
        setFeedbackFlashes(Array.isArray(nextFlags.feedbackFlashes) ? nextFlags.feedbackFlashes : []);
        logAdminAction(admin_id, "config_import", { file: file.name });
        alert("Config imported. Review & Deploy Config to apply.");
      } catch (err) {
        alert("Invalid config file: " + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  // ── Admin roles editor ──
  // Roles write straight through to public.admins now, so they take effect
  // immediately instead of being staged until the next config Deploy. That is
  // the point: a role that only applies after a deploy is a role that does not
  // apply during the window you most need it to.
  async function saveAdminRole() {
    if (!roleTarget) return alert(roleUserId.trim() ? "No TermFlow account matches that email or user ID." : "Enter an email or user ID.");
    try {
      const expiresIso = roleExpiresAt ? new Date(roleExpiresAt).toISOString() : null;
      await setAdminRole(roleTarget.user_id, roleValue, expiresIso);
      setRoleUserId("");
      setRoleExpiresAt("");
      await refreshAdminRoles();
    } catch (e) {
      alert(`Could not set role: ${e.message}`);
    }
  }
  async function revokeAdminRole(id) {
    try {
      await removeAdminRole(id);
      await refreshAdminRoles();
    } catch (e) {
      // The last-superadmin guard lands here, and its message is the useful one.
      alert(`Could not remove role: ${e.message}`);
    }
  }
  function requestRevokeAdminRole(id) {
    requestAdminConfirmation({
      title: "Remove admin access?",
      description: `${allUsers.find(u => u.user_id === id)?.name || id} will lose access to protected admin operations.`,
      impact: "This applies immediately and is recorded in the admin audit trail.",
      confirmLabel: "Remove access",
      requireText: "REMOVE",
      tone: "danger",
      onConfirm: () => revokeAdminRole(id),
    });
  }

  // ── Push to an explicit set of user IDs (bulk "Push Selected" + re-engagement) ──
  async function pushToUserIds(ids, { title, body, url = "/?view=today", image, confirmMsg } = {}) {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    if (!ids || ids.length === 0) return alert("No users to push to.");
    const sessionToken = await window.Clerk?.session?.getToken();
    if (!sessionToken) return { ok: false, data: { error: "Your admin session is unavailable. Refresh and sign in again." } };
    if (confirmMsg && !confirm(confirmMsg)) return;
    const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${sessionToken}` },
      body: JSON.stringify({ title, body, url, image, target_user_ids: ids }),
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: resp.ok, data };
  }

  async function pushSelectedUsers() {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    const ids = [...selectedUserIds];
    if (ids.length === 0) return alert("Select users first.");
    const title = prompt(`Push title for ${ids.length} selected user(s):`);
    if (!title) return;
    const body = prompt("Push message:");
    if (!body) return;
    const res = await pushToUserIds(ids, { title: title.trim(), body: body.trim() });
    if (res?.ok) { await logAdminAction(admin_id, "bulk_push", { count: ids.length }); alert(`Queued to ${res.data.queued ?? ids.length} user(s).`); }
    else alert("Failed: " + (res?.data?.error || "unknown"));
  }

  // Runs one profile edit per student and keeps going past failures, so the
  // result can say exactly who was and wasn't saved.
  async function editStudentProfiles(ids, edit) {
    const saved = new Map(), unchanged = [], failed = [];
    let firstError = "";
    for (const uid of ids) {
      try {
        const result = await updateStudentCourses(supabase, uid, edit);
        if (result.changed) saved.set(uid, result.courses);
        else unchanged.push(uid);
      } catch (err) {
        failed.push(uid);
        firstError ||= err.message;
      }
    }
    if (saved.size) {
      const apply = u => saved.has(u.user_id) ? { ...u, courses: saved.get(u.user_id) } : u;
      setAllUsers(users => users.map(apply));
      setSelectedUser(current => current && apply(current));
    }
    return { saved, unchanged, failed, firstError };
  }

  async function applyBulkSectionAssign() {
    if (!selectedUserIds.size || !bulkSectionTarget) return;
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    if (!confirm(`Move ${selectedUserIds.size} student${selectedUserIds.size > 1 ? "s" : ""} to Section ${bulkSectionTarget}? Courses without a Section ${bulkSectionTarget} stay as they are.`)) return;
    setBulkAssigning(true);
    try {
      const taught = taughtSectionsByCode(getSnapshot().CLASSES);
      const { saved, unchanged, failed, firstError } = await editStudentProfiles([...selectedUserIds], moveStudentSection(bulkSectionTarget, taught));
      if (saved.size) await logAdminAction(admin_id, "bulk_section_assign", { target: bulkSectionTarget, count: saved.size, failed: failed.length });
      const summary = `Moved ${saved.size} student${saved.size === 1 ? "" : "s"} to Section ${bulkSectionTarget}.${unchanged.length ? ` ${unchanged.length} had nothing to move.` : ""}`;
      setSelectedUserIds(new Set(failed));
      if (failed.length) alert(`${summary}\n\n${failed.length} could not be saved and are still selected: ${firstError}`);
      else { setSaveMsg(summary); setBulkSectionTarget(""); }
    } finally {
      setBulkAssigning(false);
    }
  }

  async function resetRegistroForUsers(userIds) {
    const ids = Array.isArray(userIds) ? userIds.filter(Boolean) : [];
    if (!ids.length) return;
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    if (!confirm(`Clear Registro sync & cached elective metadata for ${ids.length} student${ids.length > 1 ? "s" : ""}? They will re-sync cleanly on next open.`)) return;
    setBulkAssigning(true);
    try {
      const { saved, failed, firstError } = await editStudentProfiles(ids, withoutCourseKey("_registro"));
      if (saved.size) await logAdminAction(admin_id, "reset_user_registro", { count: saved.size, target_users: [...saved.keys()].slice(0, 10) });
      const summary = `Cleared Registro sync for ${saved.size} student${saved.size === 1 ? "" : "s"}.`;
      if (ids.length > 1) setSelectedUserIds(new Set(failed));
      if (failed.length) alert(`${summary}\n\n${failed.length} could not be saved: ${firstError}`);
      else setSaveMsg(summary);
    } finally {
      setBulkAssigning(false);
    }
  }

  // ── Re-engagement push to inactive users ──
  const inactiveUsers = allUsers.filter(u => {
    if (!u.last_seen_at) return true;
    return (LOAD_NOW - new Date(u.last_seen_at).getTime()) > inactiveDays * 86400000;
  });

  // ── Audit log filtering ──
  const filteredAuditLogs = auditLogs.filter(l => {
    if (auditActionFilter !== "all" && l.action !== auditActionFilter) return false;
    if (auditSearch.trim()) {
      const hay = `${l.action} ${l.admin_id} ${JSON.stringify(l.details || {})}`.toLowerCase();
      if (!hay.includes(auditSearch.trim().toLowerCase())) return false;
    }
    return true;
  });
  const activeStatusUsers = allUsers.filter(u => u.courses?._status?.until && new Date(u.courses._status.until).getTime() > LOAD_NOW);
  const normalizedModerationSearch = moderationSearch.trim().toLowerCase();
  const filteredStatusUsers = activeStatusUsers.filter(u => {
    const until = new Date(u.courses?._status?.until).getTime();
    const expiresSoon = Number.isFinite(until) && until - LOAD_NOW <= 60 * 60000;
    if (moderationScope === "soon" && !expiresSoon) return false;
    if (moderationScope === "later" && expiresSoon) return false;
    if (!normalizedModerationSearch) return true;
    const status = u.courses?._status || {};
    return `${u.name || ""} ${u.email || ""} ${status.text || ""} ${status.emoji || ""}`.toLowerCase().includes(normalizedModerationSearch);
  });
  const moderationExpiringSoon = activeStatusUsers.filter(u => {
    const until = new Date(u.courses?._status?.until).getTime();
    return Number.isFinite(until) && until - LOAD_NOW <= 60 * 60000;
  });
  const visibleStatusUsers = [...filteredStatusUsers].sort((a, b) => {
    if (moderationSort === "name") return (a.name || "").localeCompare(b.name || "");
    if (moderationSort === "recent") return new Date(b.courses?._status?.until || 0) - new Date(a.courses?._status?.until || 0);
    return new Date(a.courses?._status?.until || 0) - new Date(b.courses?._status?.until || 0);
  });
  const pendingFeedbackCount = feedbackList.filter(item => !["resolved", "duplicate"].includes(feedbackState(item, feedbackTriage).status)).length;
  function goToAdminTab(tab, focus) {
    if (tab === 'database') setRecordSearchDataset(null);
    if (tab === 'schedule') setScheduleSection('class');
    setActiveTab(tab, focus);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }
  const expiredAdmins = adminRoster.filter(r => r.expires_at && new Date(r.expires_at) < new Date());
  const adminOverviewTasks = [
    ...(changesCount ? [{ id: "staged", tone: "watch", title: `${changesCount} staged change${changesCount === 1 ? "" : "s"} need review`, detail: "Nothing is live until the configuration is deployed.", action: "Review", mode: "staged", onClick: openReviewChanges }] : []),
    ...(expiredAdmins.length ? [{ id: "expired-roles", tone: "risk", title: `${expiredAdmins.length} expired admin role${expiredAdmins.length === 1 ? "" : "s"}`, detail: "Revoke or extend to maintain a clean access roster.", action: "Review access", mode: "live", onClick: () => goToAdminTab("system", "access") }] : []),
    ...(scheduleConflicts.length ? [{ id: "conflicts", tone: "risk", title: `${scheduleConflicts.length} schedule conflict${scheduleConflicts.length === 1 ? "" : "s"} detected`, detail: "Check room and time collisions before publishing schedule changes.", action: "Open schedule", mode: "readonly", onClick: () => goToAdminTab("schedule") }] : []),
    ...(systemOverview.staleJobs ? [{ id: "jobs", tone: "risk", title: `${systemOverview.staleJobs} automation job${systemOverview.staleJobs === 1 ? " needs" : "s need"} attention`, detail: "Review the latest cron and edge-function health report.", action: "Open health", mode: "live", onClick: () => goToAdminTab("insights", "health") }] : []),
    ...(moderationExpiringSoon.length ? [{ id: "moderation", tone: "watch", title: `${moderationExpiringSoon.length} visible status${moderationExpiringSoon.length === 1 ? "" : "es"} expire within an hour`, detail: "Review student-facing statuses while they are still active.", action: "Moderate", mode: "live", onClick: () => goToAdminTab("moderation") }] : []),
    ...(pendingFeedbackCount ? [{ id: "feedback", tone: "info", title: `${pendingFeedbackCount} feedback item${pendingFeedbackCount === 1 ? "" : "s"} awaiting review`, detail: "Triage student feedback and route useful ideas into announcements.", action: "Review feedback", mode: "live", onClick: () => goToAdminTab("users", "feedback") }] : []),
    ...(ghostUsers.length ? [{ id: "inactive", tone: "info", title: `${ghostUsers.length} student${ghostUsers.length === 1 ? " has" : "s have"} been inactive for 7+ days`, detail: "Review engagement before deciding whether outreach is needed.", action: "Review users", mode: "readonly", onClick: () => goToAdminTab("users", "support") }] : []),
  ];
  const insightIssues = [
    ...(expiredAdmins.length ? [{ id: "expired-roles", tone: "risk", title: `${expiredAdmins.length} expired admin role${expiredAdmins.length === 1 ? "" : "s"}`, detail: "Revoke or extend to maintain a clean access roster.", action: "Review access", tab: "system" }] : []),
    ...(moderationExpiringSoon.length ? [{ id: "statuses", tone: "watch", title: `${moderationExpiringSoon.length} status${moderationExpiringSoon.length === 1 ? "" : "es"} expire within an hour`, detail: "Review the live-status queue before they disappear.", action: "Review statuses", tab: "moderation" }] : []),
    ...(ghostUsers.length ? [{ id: "inactive", tone: "watch", title: `${ghostUsers.length} students have been inactive for 7+ days`, detail: "Use the engagement controls to decide whether outreach is warranted.", action: "Review users", tab: "users" }] : []),
    ...(cronHealth && pushCronIssues(cronHealth, LOAD_NOW).length ? [{ id: "cron", tone: "risk", title: "Push delivery needs attention", detail: pushCronIssues(cronHealth, LOAD_NOW).join("; "), action: "Open health", tab: "insights" }] : []),
  ].slice(0, 4);
  const insightsSessions = activityChartData.reduce((sum, value) => sum + value, 0);
  const insightsWeeklyReach = typeof totalUsers === "number" && totalUsers ? Math.round((activeTiers.wau / totalUsers) * 100) : 0;
  const insightsPushReadiness = typeof totalUsers === "number" && totalUsers ? Math.round((Number(pushSubCount) / totalUsers) * 100) : 0;
  const insightsAbsences = skipStats.reduce((sum, [, count]) => sum + Number(count || 0), 0);
  const insightsEnabledFeatures = FEATURE_FLAGS.filter(feature => flags[feature.key] !== false).length;

  const peakHeatmap = useMemo(() => {
    if (Array.isArray(peakHeatmapData) && peakHeatmapData.length === 7 && Array.isArray(peakHeatmapData[0])) {
      return peakHeatmapData;
    }
    if (!Array.isArray(peakHeatmapData) || peakHeatmapData.length === 0) return null;

    const matrix = Array.from({ length: 7 }, () => Array(24).fill(0));

    for (const item of peakHeatmapData) {
      const d = Number(item?.day_of_week);
      const h = Number(item?.hour);
      if (d >= 0 && d < 7 && h >= 0 && h < 24) matrix[d][h] += Number(item.count) || 0;
    }
    return matrix;
  }, [peakHeatmapData]);

  const flagAdoptionRows = useMemo(() => {
    const allFlagsList = [
      ...FEATURE_FLAGS,
      ...REGISTRO_FLAGS,
      ...CORE_MODULES,
    ];
    return allFlagsList.map(f => {
      let enabled = true;
      if (flags[f.key] !== undefined) {
        enabled = flags[f.key] !== false;
      } else if (flags.features && flags.features[f.key] !== undefined) {
        enabled = flags.features[f.key] !== false;
      } else if (f.key === "diwaliDecor" && typeof diwaliDecorEnabled === "function") {
        enabled = diwaliDecorEnabled(flags);
      }

      const matches = Array.isArray(featureUsageTrend)
        ? featureUsageTrend.filter(u => u.feature === f.key || u.feature === f.key.toLowerCase())
        : [];
      const usageCount = matches.length > 0
        ? matches.reduce((sum, r) => sum + Number(r.count ?? r.users ?? 0), 0)
        : (Array.isArray(featureUsageTrend) && featureUsageTrend.length > 0 ? 0 : null);

      return {
        key: f.key,
        label: f.label,
        enabled,
        usageCount,
      };
    }).sort((a, b) => (b.usageCount ?? -1) - (a.usageCount ?? -1));
  }, [flags, featureUsageTrend]);

  const presenceSeenThisWeek = new Set(weeklyPresence.flatMap(day => day.users.map(user => user.userId))).size;
  const presenceActivityDays = weeklyPresence.reduce((sum, day) => sum + day.users.length, 0);
  const presencePeakDay = weeklyPresence.reduce((peak, day) => day.users.length > peak.users.length ? day : peak, weeklyPresence[0]);
  const dbColumns = [...new Set(dbRows.flatMap(row => Object.keys(row)))];
  const filteredDbRows = dbRows.filter(row => {
    const term = dbSearch.trim().toLowerCase();
    if (!term) return true;
    const values = dbColumn === "all" ? Object.values(row) : [row[dbColumn]];
    return values.some(value => (typeof value === "object" ? JSON.stringify(value) : String(value ?? "")).toLowerCase().includes(term));
  });
  const selectedDbTable = DATABASE_TABLES.find(table => table.id === dbTable) || DATABASE_TABLES[0];
  async function copyDatabaseRow() {
    if (!dbSelectedRow) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(dbSelectedRow, null, 2));
      setDbCopyStatus("Copied");
      setTimeout(() => setDbCopyStatus(""), 1600);
    } catch {
      setDbCopyStatus("Copy failed");
    }
  }
  const scheduleToday = ymd(new Date(LOAD_NOW));
  const scheduleOverrideCount = Object.values(flags.classOverrides || {}).reduce((sum, day) => sum + Object.keys(day || {}).length, 0);
  const upcomingOverrideCount = Object.entries(flags.classOverrides || {}).reduce((sum, [date, day]) => sum + (date >= scheduleToday ? Object.keys(day || {}).length : 0), 0);
  const selectedDayClasses = liveSchedule.filter(c => c.date === liveEditorDate && c.type !== "break").length;
  const selectedDayOverrides = Object.keys(flags.classOverrides?.[liveEditorDate] || {}).length;
  const selectedDayLabel = new Date(`${liveEditorDate}T12:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  async function clearUserStatus(target) {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    if (!confirm(`Clear status for ${target.name || "this student"}?`)) return;
    setModerationBusyId(target.user_id);
    setModerationMessage("");
    const { failed, firstError } = await editStudentProfiles([target.user_id], withoutCourseKey("_status"));
    if (failed.length) setModerationMessage(`Could not clear status: ${firstError}`);
    else {
      await logAdminAction(admin_id, "clear_user_status", { target_user: target.user_id });
      setModerationMessage(`Status cleared for ${target.name || "student"}.`);
    }
    setModerationBusyId(null);
  }
  async function sendReEngagement() {
    const ids = inactiveUsers.map(u => u.user_id).filter(Boolean);
    if (ids.length === 0) return alert("No inactive users in that window.");
    setReEngaging(true); setReEngageMsg("");
    try {
      const res = await pushToUserIds(ids, {
        title: "We miss you at TermFlow 👋",
        body: "Your schedule, mess menu and friends are waiting — jump back in.",
        confirmMsg: `Send a re-engagement push to ${ids.length} user(s) inactive for ${inactiveDays}+ days?`,
      });
      if (!res) { setReEngaging(false); return; }
      if (!res.ok) setReEngageMsg(`Failed: ${res.data.error || "error"}`);
      else { setReEngageMsg(`Queued to ${res.data.queued ?? ids.length} user(s).`); await logAdminAction(admin_id, "reengagement_push", { count: ids.length, inactiveDays }); }
    } catch (e) { setReEngageMsg("Error: " + e.message); }
    setReEngaging(false);
  }

  // ── Targeted push: resolve an audience filter to concrete user IDs ──
  // Returns null for "all" (→ broadcast) or targets that can't be resolved client-side.
  function audienceIds(target) {
    if (!target || target === "all") return null;
    if (target === "custom") return buildBroadcastAudience(allUsers, audienceFilter, stagedAudienceChanges).ids;
    if (target.startsWith("saved:")) {
      const saved = (flags.savedAudiences || []).find(item => item.id === target.slice(6));
      if (!saved) return [];
      return saved.filter ? buildBroadcastAudience(allUsers, saved.filter, stagedAudienceChanges).ids : audienceIds(saved.target);
    }
    if (target === "inactive") return inactiveUsers.map(u => u.user_id).filter(Boolean);
    if (target === "section_A" || target === "section_B") {
      const section = target.endsWith("A") ? "A" : "B";
      return allUsers.filter(u => userSection(u) === section || u.section === section || Object.entries(u.courses || {}).some(([code, value]) => !code.startsWith("_") && (value === section || code.endsWith(`_${section}`)))).map(u => u.user_id).filter(Boolean);
    }
    if (target.startsWith("subject_")) {
      const code = target.replace("subject_", "");
      return allUsers.filter(u => Object.keys(u.courses || {}).some(c => c === code || c.startsWith(code + "_"))).map(u => u.user_id).filter(Boolean);
    }
    return null;
  }
  const stagedAudienceChanges = previewStagedScheduleChanges(liveSchedule, flags.classOverrides, allUsers, originalFlags?.classOverrides).changes;
  const audiencePreview = buildBroadcastAudience(allUsers, audienceFilter, stagedAudienceChanges);

  // ── CSV export helper ──
  function exportCsv(filename, headers, rows) {
    const esc = csvCell;
    const csv = [headers.map(esc).join(","), ...rows.map(r => r.map(esc).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  // Auto-dismiss the undo toast ~7s after it appears (restarts on each new one
  // via its `key`). Effect-based so we avoid ref/global access from render.
  useEffect(() => {
    if (!undoToast) return;
    const t = setTimeout(() => setUndoToast(null), 7000);
    return () => clearTimeout(t);
    // Keyed on `.key` so the dismiss timer only restarts for a genuinely new
    // toast; depending on the whole object would reset it on any field change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoToast?.key]);

  // ── Undo toast for reversible destructive actions ──
  // Apply the change immediately, then surface a "Undo" toast for ~7s. If the
  // admin clicks Undo we call `undo()` to restore. Auto-dismisses otherwise.
  function removeWithUndo(label, undo) {
    // `key` forces the auto-dismiss effect to restart even for back-to-back
    // deletes with the same label.
    setUndoToast({ label, undo, key: nowMs() });
  }
  function runUndo() {
    undoToast?.undo?.();
    setUndoToast(null);
  }

  // ── Typed confirmation for destructive actions ──
  function typedConfirm(word, message) {
    const v = prompt(`${message}\n\nType ${word} to confirm:`);
    return (v || "").trim().toUpperCase() === word.toUpperCase();
  }

  // ── Scheduled config deploy: queue the current pending config for a future time ──
  async function _queueConfigDeploy() {
    setReviewOpen(true);
    setSaveMsg('Select an area, review it, and choose its publication time in IST.');
  }
  async function _removeScheduledDeploy() {
    setReviewOpen(true);
    setSaveMsg('Use the scoped publication queue to manage scheduled changes.');
  }

  async function forceRefresh() {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    const { error } = await supabase.from('system_config').update({updated_at:new Date().toISOString()}).eq('id','global').select('id').single();
    setSaveMsg(error ? 'Refresh failed: '+error.message : 'Refresh signal sent. Staged edits remain private.');
  }

  function requestForceRefresh() {
    requestAdminConfirmation({
      title: "Force every active client to sync?",
      description: "This asks active TermFlow clients to refresh their published settings on their next navigation. Staged edits remain private.",
      impact: "This action is live and affects the whole cohort.",
      confirmLabel: "Force global sync",
      requireText: "REFRESH",
      tone: "danger",
      onConfirm: forceRefresh,
    });
  }

  const [cacheBusting, setCacheBusting] = useState(false);
  const [cacheBustReason, setCacheBustReason] = useState("");

  async function triggerEmergencyCacheBust() {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    setCacheBusting(true);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const trimmedReason = cacheBustReason.trim();

    try {
      const purge = {
        cacheBustEpoch: now,
        cacheBustAt: nowIso,
        ...(trimmedReason ? { cacheBustReason: trimmedReason } : {}),
      };
      // Starts from what is live now, so edits that aren't published stay private
      // and another admin's newer changes aren't overwritten.
      const { data: live, error: readError } = await supabase.from("system_config").select("flags").eq("id", "global").single();
      if (readError) throw readError;
      const updatedFlags = {
        // Until the private copy is confirmed, keep the row's own history
        // rather than delete the only copy.
        ...(privateHistory ? _withoutHistory(live.flags) : live.flags),
        ...purge,
      };

      const { error } = await supabase
        .from("system_config")
        .update({
          updated_at: nowIso,
          flags: updatedFlags,
        })
        .eq("id", "global")
        .select("id")
        .single();

      if (error) throw error;

      applyFlags(current => ({ ...current, ...purge }));
      setOriginalFlags(current => ({ ...current, ...purge }));

      try {
        // Must subscribe before send — Supabase Realtime requires the channel
        // to be joined (SUBSCRIBED) before it can broadcast to other clients.
        const chan = supabase.channel("system-broadcast");
        await new Promise((resolve, reject) => {
          chan.subscribe((status) => {
            if (status === "SUBSCRIBED") resolve();
            else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(status));
          });
        });
        await chan.send({
          type: "broadcast",
          event: "cache-bust",
          payload: { epoch: now, timestamp: nowIso, reason: trimmedReason || null },
        });
        supabase.removeChannel(chan);
      } catch { }

      await logAdminAction(admin_id, "emergency_cache_bust", { epoch: now, timestamp: nowIso, reason: trimmedReason || null });
      setSaveMsg("Emergency cache-bust published! All student clients will wipe stale caches and pull the latest release.");
    } catch (e) {
      setSaveMsg("Cache-bust failed: " + e.message);
    } finally {
      setCacheBusting(false);
    }
  }

  function requestEmergencyCacheBust() {
    requestAdminConfirmation({
      title: "Purge all student caches & fix blank screens?",
      description: "This broadcasts an emergency cache-bust epoch. All active and returning devices will automatically delete cached Service Worker assets, purge stale bundles, and pull the newest production build from scratch.",
      impact: "Forces a clean bundle re-download on every student device.",
      confirmLabel: "Bust Caches & Fix Devices",
      requireText: "PURGE",
      tone: "danger",
      onConfirm: triggerEmergencyCacheBust,
    });
  }

  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildMsg, setRebuildMsg] = useState("");

  async function triggerSnapshotRebuild() {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    const hook = import.meta.env.VITE_DEPLOY_HOOK_URL;
    if (!hook) {
      alert("No deploy hook configured.\n\nCreate one in Vercel → Project Settings → Git → Deploy Hooks, then add its URL as VITE_DEPLOY_HOOK_URL in Vercel env vars.");
      return;
    }
    if (!confirm("Trigger a redeploy to regenerate the bundled snapshot from the live sheet?")) return;
    setRebuilding(true);
    setRebuildMsg("");
    try {
      // Deploy hooks don't send CORS headers — no-cors still fires the request
      await fetch(hook, { method: "POST", mode: "no-cors" });
      await logAdminAction(admin_id, "snapshot_rebuild", {});
      setRebuildMsg("Redeploy triggered — new snapshot goes live in ~2 min.");
    } catch (e) {
      setRebuildMsg("Failed to trigger: " + e.message);
    }
    setRebuilding(false);
  }

  const pushSubscriberIds = new Set(pushSubscribersList || []);
  const userOpsStats = {
    total: allUsers.length,
    activeWeek: allUsers.filter(u => u.last_seen_at && LOAD_NOW - new Date(u.last_seen_at).getTime() <= 7 * 86400000).length,
    needsSetup: allUsers.filter(u => userCourseCount(u) === 0).length,
    atRisk: allUsers.filter(u => !u.last_seen_at || LOAD_NOW - new Date(u.last_seen_at).getTime() > 7 * 86400000).length,
    neverSeen: allUsers.filter(u => !u.last_seen_at).length,
    banned: allUsers.filter(u => flags.bannedUsers?.includes(u.user_id)).length,
  };

  const filteredUsers = allUsers.filter(u => {
    const needle = searchQuery.trim().toLowerCase();
    const matchesSearch = !needle || u.name?.toLowerCase().includes(needle) ||
                          u.email?.toLowerCase().includes(needle) ||
                          u.user_id?.toLowerCase().includes(needle);
    let matchesSection = true;
    if (userSectionFilter !== "All") {
       matchesSection = Object.entries(u.courses || {}).some(([code, value]) =>
         !code.startsWith("_")
         && (!userCourseFilter || code === userCourseFilter || code.startsWith(`${userCourseFilter}_`))
         && (value === userSectionFilter || code.endsWith(`_${userSectionFilter}`))
       );
    }
    const matchesCourse = !userCourseFilter || Object.keys(u.courses || {}).some(code => code === userCourseFilter || code.startsWith(`${userCourseFilter}_`));
    const seenAge = u.last_seen_at ? LOAD_NOW - new Date(u.last_seen_at).getTime() : Infinity;
    const matchesStatus = userStatusFilter === "all"
      || (userStatusFilter === "today" && u.last_seen_at && new Date(u.last_seen_at).getTime() >= LOAD_TODAY_START)
      || (userStatusFilter === "active7" && seenAge <= 7 * 86400000)
      || (userStatusFilter === "attention" && seenAge > 7 * 86400000)
      || (userStatusFilter === "inactive7" && u.last_seen_at && seenAge > 7 * 86400000)
      || (userStatusFilter === "never" && !u.last_seen_at)
      || (userStatusFilter === "setup" && userCourseCount(u) === 0)
      || (userStatusFilter === "push" && pushSubscriberIds.has(u.user_id))
      || (userStatusFilter === "banned" && flags.bannedUsers?.includes(u.user_id));
    return matchesSearch && matchesSection && matchesCourse && matchesStatus;
  }).sort((a, b) => {
    if (userSort === "name") return (a.name || "").localeCompare(b.name || "");
    if (userSort === "courses") return userCourseCount(b) - userCourseCount(a) || (a.name || "").localeCompare(b.name || "");
    const aSeen = a.last_seen_at ? new Date(a.last_seen_at).getTime() : 0;
    const bSeen = b.last_seen_at ? new Date(b.last_seen_at).getTime() : 0;
    return userSort === "oldest" ? aSeen - bSeen : bSeen - aSeen;
  });

  // Any filter or sort change starts again from the first page.
  const userPageKey = [searchQuery, userSectionFilter, userCourseFilter, userStatusFilter, userSort].join("|");
  const userLimit = userPage.key === userPageKey ? userPage.limit : USERS_PER_PAGE;
  const listedUsers = filteredUsers.slice(0, userLimit);

  // `start` (the class's original feed start) scopes the cancel to one session;
  // omitted, it cancels every session of that code/section on the date.
  const cancelClass = (date, code, section, start) => {
    const key = makeOverrideKey(code, section, start);
    const nextOverrides = { ...(flags.classOverrides || {}) };
    const existing = lookupOverride(nextOverrides[date], { code, section, start }) || {};
    nextOverrides[date] = { ...(nextOverrides[date] || {}), [key]: { ...cancelOverride(existing, cancelVisibility), modifiedAt: new Date().toISOString(), modifiedBy: admin_id } };
    setFlags({ ...flags, classOverrides: nextOverrides });
    logAdminAction(admin_id, "cancel_class", { date, class: key });
  };

  // Only lifts the cancellation — leaves room/time overrides on the same key intact
  const restoreClass = (date, code, section, start) => {
    const nextOverrides = { ...(flags.classOverrides || {}) };
    const forDate = { ...(nextOverrides[date] || {}) };
    const keys = [code, `${code}_${section}`];
    if (start) keys.push(`${code}@${start}`, `${code}_${section}@${start}`);
    keys.forEach(key => {
      if (forDate[key]?.type === "cancelled") {
        const restored = restoreCancelledOverride(forDate[key]);
        if (restored) forDate[key] = restored; else delete forDate[key];
      }
    });
    if (Object.keys(forDate).length === 0) delete nextOverrides[date];
    else nextOverrides[date] = forDate;
    setFlags({ ...flags, classOverrides: nextOverrides });
    logAdminAction(admin_id, "restore_class", { date, class: code, section });
  };

  const updateCancellationVisibility = (date, key, override, visibility) => {
    const next = { ...(flags.classOverrides || {}) };
    next[date] = { ...(next[date] || {}), [key]: { ...override, cancellationVisibility: visibility, modifiedAt: new Date().toISOString(), modifiedBy: admin_id } };
    setFlags({ ...flags, classOverrides: next });
  };

  const handleAddOverride = () => {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    const code = overrideClass.trim().toUpperCase();
    // Quick-cancel targets *today in IST*, computed at click time — a UTC date
    // frozen at mount cancelled yesterday's class between 00:00 and 05:29 IST,
    // or after the panel sat open overnight.
    const overrideDate = istDate(new Date());
    if (!code) {
      alert("Please enter a class code to cancel.");
      return;
    }
    if (!LEGEND[code] && !window.confirm(`"${code}" isn't a known course code. Cancel it anyway?`)) return;
    cancelClass(overrideDate, code, overrideSection);
    setOverrideClass("");
    setOverrideSection("All");
  };

  const handleAddRoomOverride = () => {
    if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
    if (!roomOverrideDate || !roomOverrideClass || (!roomOverrideRoom && !roomOverrideStart && !roomOverrideEnd)) {
      alert("Please fill in Date, Class Code, and at least one change (Room, Start Time, or End Time).");
      return;
    }

    const conflicts = detectConflicts(
      { date: roomOverrideDate, room: roomOverrideRoom, start: roomOverrideStart, end: roomOverrideEnd, code: roomOverrideClass, section: roomOverrideSection },
      liveSchedule
    );
    if (conflicts.length > 0) {
      setConflictWarnings(conflicts);
      if (!confirm(`⚠️ Room clash detected with ${conflicts.map(c => `${c.code} (${c.startTime || c.start}–${c.endTime || c.end})`).join(", ")} in room ${roomOverrideRoom}. Save anyway?`)) {
        return;
      }
    } else {
      setConflictWarnings([]);
    }

    const nextOverrides = { ...(flags.classOverrides || {}) };
    nextOverrides[roomOverrideDate] = { ...(nextOverrides[roomOverrideDate] || {}) };
    
    const overrideKey = makeOverrideKey(roomOverrideClass, roomOverrideSection);
    const existing = nextOverrides[roomOverrideDate][overrideKey] || {};
    
    const changes = { ...existing };
    if (roomOverrideRoom) changes.room = roomOverrideRoom;
    if (roomOverrideStart) changes.start = roomOverrideStart;
    if (roomOverrideEnd) changes.end = roomOverrideEnd;
    changes.modifiedAt = new Date().toISOString();
    changes.modifiedBy = admin_id;

    nextOverrides[roomOverrideDate][overrideKey] = changes;
    setFlags({...flags, classOverrides: nextOverrides});
    logAdminAction(admin_id, "edit_class_override", { date: roomOverrideDate, class: overrideKey, changes });
    setRoomOverrideClass("");
    setRoomOverrideRoom("");
    setRoomOverrideStart("");
    setRoomOverrideEnd("");
    setRoomOverrideSection("All");
  };

  // Stale = date-keyed config students still download but that can never apply again
  const todayISO = ymd(new Date(flashNow));
  const staleOverrideDates = Object.keys(flags.classOverrides || {}).filter(d => d < todayISO);
  const staleAnnouncements = (flags.scheduledAnnouncements || []).filter(a => a.end && a.end < todayISO);
  const staleQuickLinks = (flags.quickLinks || []).filter(ql => ql.end && ql.end < todayISO);
  const staleConfigCount = staleOverrideDates.length + staleAnnouncements.length + staleQuickLinks.length;

  const activeOverrideDates = Object.keys(flags.classOverrides || {}).filter(d => d >= todayISO);
  const activeOverrideCount = activeOverrideDates.reduce((acc, d) => acc + Object.keys(flags.classOverrides[d]).length, 0);


  const purgeStaleConfig = () => {
    if (!window.confirm(`Remove ${staleOverrideDates.length} past override date(s), ${staleAnnouncements.length} expired announcement(s) and ${staleQuickLinks.length} expired quick link(s)? Remember to deploy after.`)) return;
    const nextOverrides = { ...(flags.classOverrides || {}) };
    staleOverrideDates.forEach(d => delete nextOverrides[d]);
    setFlags({
      ...flags,
      classOverrides: nextOverrides,
      scheduledAnnouncements: (flags.scheduledAnnouncements || []).filter(a => !(a.end && a.end < todayISO)),
      quickLinks: (flags.quickLinks || []).filter(ql => !(ql.end && ql.end < todayISO)),
    });
    logAdminAction(admin_id, "purge_stale_config", { overrideDates: staleOverrideDates.length, announcements: staleAnnouncements.length, quickLinks: staleQuickLinks.length });
  };

  const saveFeedbackTriage = async (item, next) => {
    if (isReadOnlyAdmin || triageUnavailable) return;
    setTriageBusyId(item.id);
    setWorkflowMessage("");
    const prior = feedbackTriage[String(item.id)];
    const row = { feedback_id: String(item.id), status: next.status, severity: next.severity, owner_id: next.ownerId || null, updated_by: admin_id, updated_at: new Date().toISOString(), ...(prior?.response_target_hours ? { response_target_hours: prior.response_target_hours } : {}), ...(prior?.first_reply_queued_at ? { first_reply_queued_at: prior.first_reply_queued_at } : {}) };
    const { data, error } = await supabase.from("admin_feedback_triage").upsert(row, { onConflict: "feedback_id" }).select().single();
    if (error) setWorkflowMessage(`Feedback update failed: ${error.message}`);
    else {
      setFeedbackTriage(current => ({ ...current, [String(item.id)]: data }));
      const baseStatus = ["resolved", "duplicate"].includes(next.status) ? "resolved" : "pending";
      if (item.status !== baseStatus) {
        const result = await supabase.from("feedback").update({ status: baseStatus }).eq("id", item.id);
        if (result.error) setWorkflowMessage(`Triage saved, but feedback status did not sync: ${result.error.message}`);
        else setFeedbackList(current => current.map(value => value.id === item.id ? { ...value, status: baseStatus } : value));
      }
      await logAdminAction(admin_id, "feedback_triage", { feedback: item.id, status: next.status, severity: next.severity, owner: next.ownerId || null });
    }
    setTriageBusyId(null);
  };

  const setFeedbackResponseTarget = async (item, hours) => {
    if (isReadOnlyAdmin || triageUnavailable || responseTrackingUnavailable) return;
    const prior = feedbackTriage[String(item.id)];
    const state = feedbackState(item, feedbackTriage);
    setTriageBusyId(item.id);
    const row = { feedback_id: String(item.id), status: state.status, severity: state.severity, owner_id: state.ownerId || null, response_target_hours: hours, ...(prior?.first_reply_queued_at ? { first_reply_queued_at: prior.first_reply_queued_at } : {}), updated_by: admin_id, updated_at: new Date().toISOString() };
    const { data, error } = await supabase.from("admin_feedback_triage").upsert(row, { onConflict: "feedback_id" }).select().single();
    if (error) setWorkflowMessage(`Response target failed: ${error.message}`);
    else {
      setFeedbackTriage(current => ({ ...current, [String(item.id)]: data }));
      await logAdminAction(admin_id, "feedback_response_target", { feedback: item.id, hours });
    }
    setTriageBusyId(null);
  };

  const addHandoffNote = async draft => {
    if (isReadOnlyAdmin || handoffUnavailable) return false;
    setHandoffBusy(true);
    setWorkflowMessage("");
    const row = { title: draft.title.trim(), detail: draft.detail.trim(), next_action: draft.next_action.trim(), owner_id: draft.owner_id || null, expires_at: draft.expires_at || null, created_by: admin_id, updated_by: admin_id, ...(draft.incident_key ? { incident_key: draft.incident_key } : {}) };
    const { data, error } = await supabase.from("admin_handoff_notes").insert(row).select().single();
    if (error) setWorkflowMessage(`Handoff note failed: ${error.message}`);
    else {
      setHandoffNotes(current => [data, ...current]);
      await logAdminAction(admin_id, "handoff_note_created", { note: data.id, owner: data.owner_id });
    }
    setHandoffBusy(false);
    return !error;
  };

  const closeHandoffNote = async note => {
    if (isReadOnlyAdmin || handoffUnavailable) return;
    setHandoffBusy(true);
    setWorkflowMessage("");
    const completedAt = new Date().toISOString();
    const { data, error } = await supabase.from("admin_handoff_notes").update({ status: "closed", updated_by: admin_id, updated_at: completedAt, ...(note.incident_key ? { resolved_at: completedAt } : {}) }).eq("id", note.id).select().single();
    if (error) setWorkflowMessage(`Handoff update failed: ${error.message}`);
    else {
      setHandoffNotes(current => current.map(value => value.id === note.id ? data : value));
      await logAdminAction(admin_id, "handoff_note_closed", { note: note.id });
    }
    setHandoffBusy(false);
  };

  const _exportConfigJSON = () => {
    const json = JSON.stringify({ announcement: activeAnnouncement, flags: stripPrivateAdminConfig(configHistory.length ? { ...preparedFlags, configHistory } : preparedFlags) }, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config_backup.json';
    a.click();
    logAdminAction(admin_id, "export_config", {});
  };

  function exportUsersCSV(users) {
    const headers = ["Name", "Email", "Section", "User ID", "Role", "Last Seen"];
    const rows = (users || []).map(u => [
      u.name || "",
      u.email || "",
      u.section || (typeof userSection === "function" ? userSection(u) : ""),
      u.user_id || "",
      adminRoster.find(r => r.user_id === u.user_id)?.role || "student",
      u.last_seen || u.last_seen_at ? new Date(u.last_seen || u.last_seen_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "",
    ]);
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [headers.map(esc).join(","), ...rows.map(r => r.map(esc).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `termflow-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    logAdminAction(admin_id, "export_users_csv", { count: rows.length });
  }

  // ── API Health Check: probes real services ──────────────────
  const checkApiHealth = async () => {
    setHealthChecking(true);
    const next = { supabase: null, sheets: null, mess: null, push: null };

    // 1. Supabase DB latency
    try {
      const t = Date.now();
      const { error } = await supabase.from("system_config").select("id").limit(1);
      next.supabase = error ? "error" : `${Date.now() - t}ms`;
    } catch (e) { next.supabase = "error"; }

    // 2. Push Gateway — verify the edge function responds (sends no push)
    try {
      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ __healthcheck: true }),
      });
      // 400/401 = function is reachable (auth or bad body); 5xx = down
      next.push = resp.status < 500 ? "ok" : "error";
    } catch (e) { next.push = "error"; }

    // 3. Google Sheets live feed — HEAD-like fetch with a short timeout
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), FEED_CHECK_TIMEOUT_MS);
      const resp = await fetch(`${FEED_URL}?action=ping`, { signal: ctrl.signal, redirect: "follow" });
      clearTimeout(timer);
      next.sheets = resp.ok ? "ok" : "error";
    } catch (e) {
      next.sheets = e.name === "AbortError" ? "timeout" : "error";
    }

    // 4. Mess-menu Apps Script — validate both reachability and its menu payload.
    try {
      const result = await fetchMessMenuResult({ fresh: true });
      next.mess = result.source === 'live' ? 'ok' : 'error';
    } catch (e) {
      next.mess = e.name === "AbortError" ? "timeout" : "error";
    }

    setHealthStatus(next);
    setHealthChecking(false);
  };

  // Helper to open the Live Editor modal AND initialise controlled inputs
  const openLiveEditorModal = (c, isNew = false) => {
    setLiveEditorModal(c);
    setModalIsNew(isNew);
    setModalCode(c.code || "");
    setModalName(c.name || "");
    setModalSection(c.section === "Single" ? "All" : (c.section || "All"));
    const override = lookupOverride(flags.classOverrides?.[c.date], c);
    setModalCancelVisibility(override?.type === "cancelled" ? cancellationVisibility(override) : cancelVisibility);
    setModalRoom(c.room || "");
    setModalStart(c.start || "");
    setModalEnd(c.end || "");
    setModalNewType(c.type === "exam" ? "exam" : c.type === "event" ? "event" : c.type === "placement" ? "placement" : "class");
  };

  return {
    user, startImpersonation, syncLogs, timeOverride, setTimeOverride, allChanges, onConfigSaved, totalUsers, accountCount,
    activeUsers, statsLoading, dbSize, announcement, setAnnouncement, activeAnnouncement, setActiveAnnouncement,
    originalAnnouncement, setOriginalAnnouncement, draftBases, setDraftBases, draftResetKeys, setDraftResetKeys,
    diagnosticUserId, setDiagnosticUserId, showAllAdminNotifs, setShowAllAdminNotifs, scheduleSection,
    setScheduleSection, menuTargetDate, activeTab, setActiveTab, showTab, previewTheme, setPreviewTheme, flags,
    applyFlags, popularCourses, overrideClass, setOverrideClass, overrideSection, setOverrideSection, bulkCsv,
    setBulkCsv, copySourceDate, setCopySourceDate, copyTargetDate, setCopyTargetDate, roomOverrideDate,
    setRoomOverrideDate, roomOverrideClass, setRoomOverrideClass, roomOverrideRoom, setRoomOverrideRoom,
    roomOverrideStart, setRoomOverrideStart, roomOverrideEnd, setRoomOverrideEnd, roomOverrideSection,
    setRoomOverrideSection, showAllLogs, setShowAllLogs, displayedLogs, saving, saveMsg, setSaveMsg, deployToast,
    setDeployToast, triggerDeployToast, forceDeployReady, setForceDeployReady, reviewOpen, setReviewOpen,
    stagedDiff, adminConfirm, setAdminConfirm, adminConfirmValue, setAdminConfirmValue, adminConfirmBusy,
    allUsers, presenceHistory, presenceHistoryAvailable, presenceAsOf, searchQuery, setSearchQuery, loadingUsers,
    replyVersion, setReplyVersion, feedbackList, setFeedbackList, feedbackTriage, setFeedbackTriage,
    triageUnavailable, responseTrackingUnavailable, triageBusyId, handoffNotes, incidentDraft, setIncidentDraft,
    handoffUnavailable, incidentTrackingUnavailable, handoffBusy, workflowMessage, setWorkflowMessage, auditLogs,
    announcementTarget, setAnnouncementTarget, selectedUser, noteDirtyRef, setSelectedUser, showStudent, petLevelDraft,
    setPetLevelDraft, petLevelBusy, setPetLevelBusy, petLevelMessage, setPetLevelMessage, petXpDraft,
    setPetXpDraft, petState, petStatus, setPetStateNonce, petUnlockDraft, setPetUnlockDraft, activeUsersListModalOpen,
    setActiveUsersListModalOpen, pushSubscribersModalOpen, setPushSubscribersModalOpen, pushSubscribersList,
    pushSubCount, pushTokenCount, peakHeatmapData, skipStats, friendPingsCount, shareCodes, loginAuditLog,
    broadcastScheduledAt, setBroadcastScheduledAt, bulkSectionTarget, setBulkSectionTarget, bulkAssigning,
    swVersions, maintScheduleStart, setMaintScheduleStart, maintScheduleEnd, setMaintScheduleEnd,
    lastBulkOverrideBackup, feedDiffPreview, setFeedDiffPreview, feedDiffLoading, feedDiffError,
    effectiveRegistroCount, userSectionFilter, setUserSectionFilter, setUserPage, userCourseFilter,
    setUserCourseFilter, userStatusFilter, setUserStatusFilter, userSort, setUserSort, announcementStart,
    setAnnouncementStart, announcementEnd, setAnnouncementEnd, qlTitle, setQlTitle, qlUrl, setQlUrl, qlStart,
    setQlStart, qlEnd, setQlEnd, pushTitle, setPushTitle, pushBody, setPushBody, pushUrl, setPushUrl, pushPoster,
    setPushPoster, pushSending, setPushSending, pushResult, setPushResult, pushFailureAt, setPushFailureAt,
    pushScheduleDate, setPushScheduleDate, pushScheduleTime, setPushScheduleTime, selectedUserIds,
    setSelectedUserIds, wnEmoji, setWnEmoji, wnTitle, setWnTitle, wnDesc, setWnDesc, wnEditingId, setWnEditingId,
    wnPreviewOpen, setWnPreviewOpen, activeTiers, pushStats, cronHealth, announcementSeverity,
    setAnnouncementSeverity, holidayStart, setHolidayStart, holidayEnd, setHolidayEnd, holidayCsvInput,
    setHolidayCsvInput, shiftCourseCode, setShiftCourseCode, shiftMinutes, setShiftMinutes, shiftFromDate,
    setShiftFromDate, conflictWarnings, relocFrom, setRelocFrom, relocTo, setRelocTo, relocStart, setRelocStart,
    relocEnd, setRelocEnd, csvPreview, setCsvPreview, roleUserId, setRoleUserId, roleValue, setRoleValue,
    roleExpiresAt, setRoleExpiresAt, reEngaging, reEngageMsg, inactiveDays, setInactiveDays, configFileRef,
    auditActionFilter, setAuditActionFilter, auditSearch, setAuditSearch, pushTarget, setPushTarget,
    audienceFilter, setAudienceFilter, attendanceRisk, attendanceRiskUnavailable, attendanceCoverage,
    attendanceCoverageUnavailable, featureUsageTrend, featureUsageUnavailable, presentAdmins, scheduleDeployAt,
    relocEmail, setRelocEmail, viewAsUser, setViewAsUser, viewAsDate, setViewAsDate, selfTest, selfTesting,
    tplLabel, setTplLabel, updatePromptTitle, setUpdatePromptTitle, updatePromptDesc, setUpdatePromptDesc,
    updatePromptHighlights, setUpdatePromptHighlights, socialFlashTitle, setSocialFlashTitle, socialFlashMsg,
    setSocialFlashMsg, socialFlashIcon, setSocialFlashIcon, socialFlashDuration, setSocialFlashDuration,
    socialFlashUrl, setSocialFlashUrl, socialFlashSending, socialFlashStatus, triggerSocialFlashBroadcast,
    testSocialFlashLocal, feedbackFlashes, setFeedbackFlashes, flashNow, annFilter, setAnnFilter, annSearch,
    setAnnSearch, editingAnnId, setEditingAnnId, editAnnMsg, setEditAnnMsg, editAnnStart, setEditAnnStart,
    editAnnEnd, setEditAnnEnd, editAnnTarget, setEditAnnTarget, editAnnSeverity, setEditAnnSeverity, openBcast,
    pushMode, setPushMode, selectBroadcastChannel, toggleBroadcastChannel, openContent, setOpenContent,
    cmdSection, setCmdSection, cmdUndoStack, setCmdUndoStack, cmdQuickRoom, setCmdQuickRoom, cmdQuickRoomValue,
    setCmdQuickRoomValue, draggedIdx, setDraggedIdx, ovrFilterType, setOvrFilterType, ovrSearch, setOvrSearch,
    ovrEditKey, setOvrEditKey, ovrEditValues, setOvrEditValues, scheduleView, liveSchedule, liveEditorDate,
    setLiveEditorDate, liveEditorModal, setLiveEditorModal, allNotifsDialogRef, viewAsDialogRef,
    liveEditorDialogRef, isCommandPaletteOpen, setIsCommandPaletteOpen, showShortcutsHelp, setShowShortcutsHelp,
    dbTable, setDbTable, dbRows, dbLoading, dbError, dbSearch, setDbSearch, dbColumn, setDbColumn,
    setDbRefreshKey, dbLoadedAt, dbSelectedRow, setDbSelectedRow, dbCopyStatus, setDbCopyStatus,
    moderationSearch, setModerationSearch, moderationSort, setModerationSort, moderationScope,
    setModerationScope, moderationBusyId, moderationMessage, auditExpandedId, setAuditExpandedId,
    alertRecipients, alertRecipientsState, setAlertRecipientsState, syncPushQueues, originalFlags, setOriginalFlags, configHistory, setLoadedUpdatedAt,
    undoToast, healthStatus, healthChecking, activityChartData, peakHour, weeklyPresenceDay,
    setWeeklyPresenceDay, weeklyPresenceSort, setWeeklyPresenceSort, weeklyPresenceHourFilter,
    setWeeklyPresenceHourFilter, modalSection, setModalSection, cancelVisibility, setCancelVisibility,
    modalCancelVisibility, setModalCancelVisibility, modalRoom, setModalRoom, modalStart, setModalStart,
    modalEnd, setModalEnd, modalCode, setModalCode, modalName, setModalName, modalIsNew, modalNewType,
    setModalNewType, isModernUi, setIsModernUi, abTestName, setAbTestName, abTestRollout, setAbTestRollout,
    abDeleteKey, setAbDeleteKey, flagSearch, setFlagSearch, admin_id, adminRoster, myRole, recordSearchKey,
    recordSearchDataset, openNotificationDiagnostics, openAdminRecordSearch, isBidflowWorkspace, isReadOnlyAdmin,
    setFlags, canManageRoles, runAdminCommand, roleQuery, roleTarget, refreshAdminRoles, fetchDashboardData,
    preparedFlags, changesCount, openReviewChanges, requestAdminConfirmation, runAdminConfirmation,
    requestDiscardChanges, saveConfig, sendPushToAudience, sendPushBroadcast, sendTestPushToMe, audienceCount, undoLastBulkOverrides,
    runFeedDiffPreview, applyHolidayCancel, applyBulkTimeShift, applyHolidayCsv, applyRoomRelocation,
    parseRelocationEmail, quietHours, inQuietHours, saveAnnouncementTemplate, applyAnnouncementTemplate,
    removeAnnouncementTemplate, purgeStaleOverrides, runSelfTest, funnel, weeklyPresence, ghostUsers,
    adminLeaderboard, configDrift, systemOverview, broadcastOverview, broadcastAgenda, recentDuplicatePush,
    saveCurrentAudience, announcementOverlaps, scheduleConflicts, previewCsvImport, handleImportConfig,
    saveAdminRole, requestRevokeAdminRole, pushToUserIds, pushSelectedUsers, editStudentProfiles,
    applyBulkSectionAssign, resetRegistroForUsers, inactiveUsers, filteredAuditLogs, activeStatusUsers,
    moderationExpiringSoon, visibleStatusUsers, pendingFeedbackCount, goToAdminTab, adminOverviewTasks,
    insightIssues, insightsSessions, insightsWeeklyReach, insightsPushReadiness, insightsAbsences,
    insightsEnabledFeatures, peakHeatmap, flagAdoptionRows, presenceSeenThisWeek, presenceActivityDays,
    presencePeakDay, dbColumns, filteredDbRows, selectedDbTable, copyDatabaseRow, scheduleToday,
    scheduleOverrideCount, upcomingOverrideCount, selectedDayClasses, selectedDayOverrides, selectedDayLabel,
    clearUserStatus, sendReEngagement, audienceIds, stagedAudienceChanges, audiencePreview, exportCsv,
    removeWithUndo, runUndo, typedConfirm, requestForceRefresh, cacheBusting, cacheBustReason,
    setCacheBustReason, requestEmergencyCacheBust, rebuilding, rebuildMsg, triggerSnapshotRebuild,
    pushSubscriberIds, userOpsStats, filteredUsers, userPageKey, userLimit, listedUsers, cancelClass,
    restoreClass, updateCancellationVisibility, handleAddOverride, handleAddRoomOverride, todayISO,
    staleOverrideDates, staleConfigCount, activeOverrideCount, purgeStaleConfig, saveFeedbackTriage,
    setFeedbackResponseTarget, addHandoffNote, closeHandoffNote, _exportConfigJSON, exportUsersCSV,
    checkApiHealth, openLiveEditorModal,
  };
}
