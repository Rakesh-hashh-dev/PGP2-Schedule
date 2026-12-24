import { SnowCard } from "./WinterTouches.jsx";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import GroupChat from "./GroupChat.jsx";
import "../styles/friends.css";
import { Copy, Link2, Sparkles, UserPlus, Users, Trash2, ArrowRight, Plus, X, Check, ChevronDown, ChevronUp, ChevronRight, RefreshCw, Globe, Lock, CheckCircle, AlertCircle, Info, AlertTriangle, Star, CalendarOff, Smile, CalendarPlus, BellRing, Coffee, BookOpen, Utensils, Dumbbell, Moon, MessageSquare, Search, LayoutDashboard, GripVertical } from "lucide-react";
import { SkeletonText, EmptyState } from "./ui.jsx";
import MeetupsStrip from "./Meetups.jsx";
import SocialOverviewExtras from "./SocialOverviewExtras.jsx";
import { rankSuggestions, studyDraft } from "../lib/socialStudy.js";
import SocialActivity from "./SocialActivity.jsx";
import GroupWorkspace from "./GroupWorkspace.jsx";
import BuddyPreferences from "./BuddyPreferences.jsx";
import { matchBuddy, loadBuddyPreferences, hydrateBuddyPreferenceSession, saveDiscoveryOptOut, STUDY_PURPOSES } from "../lib/buddyPreferences.js";
import { buddySharedSlot, filterBuddyMatches, loadStudyIntents, updateStudyIntent, readyStudyIntents, loadDiscoveryOptOut, requestBuddyConnection } from "../lib/buddyDiscovery.js";
import { useSocialAvailability } from "../hooks/useSocialAvailability.js";
import { scheduleAvailability, scheduleStatusLabel, friendScheduleFreshness, courseCodes } from "../lib/socialPlanning.js";
import { fetchGroupActivity, subscribeGroupActivity } from "../lib/socialActivity.js";
import "../styles/social-extras.css";
import { fetchMyNudges, scheduleNudge, cancelNudge } from "../lib/nudges.js";

import {
  decodeSchedule, codeDisplayPart, buildShareUrl,
  saveFriend, removeFriend as removeFriendFromStore, updateFriend, writeFriends,
  loadGroups, createGroup, removeGroup as removeGroupFromStore, updateGroup,
  getOrCreateShareCode, pushFriendsToCloud, pushGroupsToCloud,
  refreshFriendCoursesFromCloud, sendFriendPing, hasPendingFriendRequest, deletePingsBetween,
  shareGroupWithMembers, unshareGroupFromMembers,
  avatarGradient,
} from "../lib/friends.js";
import { filterSocialFriends, SOCIAL_VIEW_ITEMS, readSocialNavigation, groupActivitySummary, orderGroupsByActivity, groupWorkspaceRequest } from "../lib/socialWorkspace.js";
import { fmtTime12 } from "../lib/datetime.js";

import { groupInvite, groupInviteUrl } from "../lib/groupInvites.js";
import { useBackClose } from "../lib/backClose.js";
import { useDialog, dialogProps } from "../hooks/useDialog.js";

// profiles still holds pre-cutover DEV ghost rows (the data source for
// migrate-user's on-login restore) — exclude them wherever we list students,
// same as AdminDashboard. Once Phase 2 deletes the ghosts and drops the RPC,
// this resolves to an empty set and the filter is a no-op.
let devGhostIdsPromise = null;
function fetchDevGhostIds(supabase) {
  if (!devGhostIdsPromise) {
    devGhostIdsPromise = (async () => {
      try {
        const { data } = await supabase.rpc("get_dev_user_ids");
        return new Set((data || []).map(r => (typeof r === "string" ? r : r.dev_user_id)));
      } catch {
        return new Set();
      }
    })();
  }
  return devGhostIdsPromise;
}

const TOAST_META = {
  success: { Icon: CheckCircle, color: "#1FA971" },
  error:   { Icon: AlertCircle, color: "#e74c3c" },
  info:    { Icon: Info,        color: "#6D5BD0" },
  warning: { Icon: AlertTriangle, color: "#C9882B" },
};

function Toast({ message, type = "info", action, onDone }) {
  const { Icon, color } = TOAST_META[type] || TOAST_META.info;
  return (
    <div className={`fr-toast fr-toast-${type}`} onAnimationEnd={e => e.animationName === "toast-out" && onDone?.()}>
      <Icon size={15} style={{ color, flex: "none" }} />
      <span className="fr-toast-text">{message}</span>
      {action && (
        <button className="fr-toast-action" onClick={() => { action.onClick(); onDone?.(); }}>
          {action.label}
        </button>
      )}
    </div>
  );
}

function IncomingRequestItem({ item, onAccept, onDecline, variant = "row" }) {
  return (
    <div className={variant === "card" ? "fr-request-row" : "fr-incoming-row"}>
      <div className="fr-incoming-avatar">{(item.name || "?")[0].toUpperCase()}</div>
      <span className="fr-incoming-name">{item.name || "Student"}</span>
      <div className="fr-incoming-actions">
        <button
          className="fr-incoming-btn fr-incoming-accept"
          onClick={e => { e.stopPropagation(); onAccept?.(item); }}
          title="Accept"
          aria-label={`Accept ${item.name || "student"}`}
        >
          <Check size={12} strokeWidth={2.8} />
        </button>
        <button
          className="fr-incoming-btn fr-incoming-decline"
          onClick={e => { e.stopPropagation(); onDecline?.(item); }}
          title="Decline"
          aria-label={`Decline ${item.name || "student"}`}
        >
          <X size={12} strokeWidth={2.8} />
        </button>
      </div>
    </div>
  );
}

import {
  STATUS_PRESETS, STATUS_DURATIONS, statusUntil,
  fmtStatusUntil, loadMyStatus, setMyStatus,
  fetchFriendPresence, isAwayNow, fmtAwayEnd, activeStatus,
} from "../lib/status.js";

const STATUS_ICONS = {
  chai: Coffee,
  library: BookOpen,
  mess: Utensils,
  sports: Dumbbell,
  resting: Moon,
};

function StatusIcon({ id, size = 14, className = "" }) {
  const Icon = STATUS_ICONS[id] || MessageSquare;
  return <Icon size={size} className={className} />;
}

function StatusModal({ current, onSave, onClose }) {
  useBackClose(onClose);
  const dialogRef = useDialog(true, onClose);
  const [presetId, setPresetId] = useState(current?.id || null);
  const [customText, setCustomText] = useState(current && !current.id ? current.text : "");
  const [availability, setAvailability] = useState(current?.availability || "unspecified");
  const [durationIdx, setDurationIdx] = useState(1); // default 1 hr

  const preset = STATUS_PRESETS.find(p => p.id === presetId) || null;
  const text = preset ? preset.text : customText.trim() || (availability === "available" ? "Available to meet" : availability === "unavailable" ? "Busy outside class" : "");
  const canSet = !!text;

  const handleSet = () => {
    if (!canSet) return;
    onSave({
      id: preset?.id || null,
      emoji: preset?.emoji || "💬",
      text,
      availability,
      until: statusUntil(STATUS_DURATIONS[durationIdx].mins),
    });
  };

  return (
    <div className="fr-modal-backdrop" onClick={onClose}>
      <div className="fr-status-modal" ref={dialogRef} {...dialogProps(null, { labelledBy: "fr-status-title" })} onClick={e => e.stopPropagation()}>
        <div className="fr-friends-modal-title-row">
          <h2 className="fr-friends-modal-title" id="fr-status-title">Set a status</h2>
          <button type="button" className="fr-modal-close" onClick={onClose} aria-label="Close status picker"><X size={18} /></button>
        </div>
        <div className="fr-status-presets">
          {STATUS_PRESETS.map(p => (
            <button
              key={p.id}
              className={`fr-status-preset ${presetId === p.id ? "is-active" : ""}`}
              onClick={() => { setPresetId(prev => prev === p.id ? null : p.id); setCustomText(""); }}
            >
              <span className="fr-status-preset-emoji" style={{ display: 'inline-flex', verticalAlign: '-3px' }}><StatusIcon id={p.id} size={15} /></span> {p.text}
            </button>
          ))}
        </div>
        <input
          className="fr-add-input"
          type="text"
          placeholder="Or write your own…"
          maxLength={40}
          value={customText}
          onChange={e => { setCustomText(e.target.value); if (e.target.value) setPresetId(null); }}
          onKeyDown={e => e.key === "Enter" && handleSet()}
        />
        <label className="fr-availability-select">Availability
          <select className="fr-add-input" aria-label="Availability" value={availability} onChange={e => setAvailability(e.target.value)}>
            <option value="unspecified">No availability set</option>
            <option value="available">Available to meet</option>
            <option value="unavailable">Busy outside class</option>
          </select>
        </label>
        <div className="fr-status-durations">
          <span className="fr-status-durations-label">Clear after</span>
          {STATUS_DURATIONS.map((d, i) => (
            <button
              key={d.label}
              className={`fr-status-duration ${durationIdx === i ? "is-active" : ""}`}
              onClick={() => setDurationIdx(i)}
            >
              {d.label}
            </button>
          ))}
        </div>
        <div className="fr-status-modal-foot">
          {current && (
            <button className="fr-btn fr-btn-secondary fr-btn-small" onClick={() => onSave(null)}>
              Clear status
            </button>
          )}
          <button className="fr-btn fr-btn-primary" style={{ marginLeft: "auto" }} onClick={handleSet} disabled={!canSet}>
            <Check size={14} /> Set status
          </button>
        </div>
      </div>
    </div>
  );
}

import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, arrayMove, useSortable, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

function SortableFriendItem({ f, renderFriendCard, isCompact }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: f.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 10 : 1, position: 'relative' };
  return (
    <div ref={setNodeRef} style={style}>
      {renderFriendCard(f, isCompact, { attributes, listeners, setActivatorNodeRef })}
    </div>
  );
}

function FriendSkeleton() {
  return (
    <div className="fr-friend-card fr-sk-card">
      <div className="fr-sk-avatar sk-shimmer" />
      <div className="fr-sk-info">
        <div className="sk-shimmer" style={{ height: 14, width: "55%", borderRadius: 6 }} />
        <div className="sk-shimmer" style={{ height: 11, width: "35%", borderRadius: 5, marginTop: 6 }} />
      </div>
      <div className="fr-sk-actions">
        <div className="sk-shimmer" style={{ height: 32, width: 84, borderRadius: 10 }} />
      </div>
    </div>
  );
}


import { getPetByKey } from "./greetingPets.jsx";
import PetHat from "./PetHat.jsx";
import PetNeckwear from "./PetNeckwear.jsx";
import { titleLabel } from "../lib/pet.js";
import { fetchFriendPets } from "../lib/petStorage.js";

export default function FriendsPanel({
  userId, userName, enrolled, friends, setFriends,
  groups, setGroups, allClasses, now, onCompare, onGroupCompare, onOpenLeave,
  statusEnabled = true, meetupsEnabled = true, nudgeEnabled = true, awayEnabled = true,
  petsEnabled = true, snow = false,
  planDraft = null, onPlanDraftConsumed, onSplitDraft,
  friendNotifItems = [], onAcceptFriend, onDeclineFriend,
  groupInviteToken = null, onGroupInviteConsumed,
}) {
  const currentAccount = useRef(userId);
  useEffect(() => { currentAccount.current = userId; }, [userId]);
  const discoveryAvailability = useSocialAvailability(userId);
  const [addCode, setAddCode] = useState("");
  const [addError, setAddError] = useState("");
  const [toast, setToast] = useState(null); // { message, type, action? }
  const [pendingDelete, setPendingDelete] = useState(null); // { id, timeoutId }
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [newGroupName, setNewGroupName] = useState("");
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [navigation, setNavigation] = useState(() => readSocialNavigation(userId));
  const restoredNavigation = navigation.userId === userId ? navigation : readSocialNavigation(userId);
  const expandedGroup = restoredNavigation.groupId;
  const socialView = restoredNavigation.view;
  const navigate = useCallback(patch => setNavigation(previous => {
    const value = { ...(previous.userId === userId ? previous : readSocialNavigation(userId)), ...patch };
    try { localStorage.setItem(`pgp2.social-navigation:${userId}`, JSON.stringify(value)); } catch { /* optional device preference */ }
    return value;
  }), [userId]);
  const setExpandedGroup = useCallback(groupId => navigate({ groupId }), [navigate]);
  const setSocialView = useCallback(view => navigate({ view }), [navigate]);
  const [workspaceRequest, setWorkspaceRequest] = useState(null);
  const [groupActivity, setGroupActivity] = useState({});
  const [activityError, setActivityError] = useState("");
  const groupActivityKey = groups.map(group => `${group.id}:${group.visibility}:${group.inviteMembers?.length || 0}`).sort().join("|");
  useEffect(() => {
    if (!userId) return;
    let alive = true; let timer;
    const load = async () => {
      try { const snapshot = await fetchGroupActivity(userId, groups); if (alive) { setGroupActivity({ userId, summary: groupActivitySummary(groups, snapshot, userId) }); setActivityError(""); } }
      catch { if (alive) setActivityError("Recent group activity could not be loaded. Open a group to retry its chat."); }
    };
    const refresh = () => { clearTimeout(timer); timer = setTimeout(load, 150); };
    refresh();
    const stop = subscribeGroupActivity(userId, refresh, `${userId}:workspace`);
    window.addEventListener("pgp2:social-read", refresh); window.addEventListener("focus", refresh);
    const interval = setInterval(refresh, 60000);
    return () => { alive = false; clearTimeout(timer); clearInterval(interval); stop(); window.removeEventListener("pgp2:social-read", refresh); window.removeEventListener("focus", refresh); };
    // Membership key isolates activity from unrelated group editor state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, groupActivityKey]);
  const activitySummary = groupActivity.userId === userId ? groupActivity.summary : {};
  const orderedGroups = orderGroupsByActivity(groups, activitySummary);
  const [focusPollId, setFocusPollId] = useState(null);
  const [preferenceSnapshot, setPreferenceSnapshot] = useState(() => ({ userId, value: loadBuddyPreferences(userId) }));
  const buddyPreferences = preferenceSnapshot.userId === userId ? preferenceSnapshot.value : loadBuddyPreferences(userId);
  const preferenceHydration = useRef({ userId, revision: 0 });
  const setBuddyPreferences = useCallback(value => {
    if (currentAccount.current !== userId) return false;
    if (preferenceHydration.current.userId === userId) ++preferenceHydration.current.revision;
    setPreferenceSnapshot({ userId, value });
    return true;
  }, [userId]);
  const [buddyPreferencesError, setBuddyPreferencesError] = useState("");
  useEffect(() => {
    let alive = true;
    const session = { userId, revision: 0 };
    preferenceHydration.current = session;
    hydrateBuddyPreferenceSession(session, { isCurrent: () => alive && currentAccount.current === userId, onHydrated: value => { setPreferenceSnapshot({ userId, value }); setBuddyPreferencesError(""); } })
      .catch(error => { if (alive) setBuddyPreferencesError(error.message); });
    return () => { alive = false; };
  }, [userId]);
  const openActivityGroup = (groupId, pollId) => {
    setWorkspaceRequest(previous => groupWorkspaceRequest(previous, groupId, "chat"));
    setSocialView("groups"); setExpandedGroup(groupId); setFocusPollId(pollId || null);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const element = document.getElementById(`fr-group-${groupId}`);
      element?.scrollIntoView({ block: "start", behavior: "smooth" });
      if (!pollId) element?.querySelector(".fr-group-summary")?.focus({ preventScroll: true });
    }));
  };
  const [friendFilter, setFriendFilter] = useState("all");
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [showConnectModal, setShowConnectModal] = useState(false);
  // Dismiss the cloud only for this visit to Social.
  const [dismissedHintOwner, setDismissedHintOwner] = useState(null);
  const [shareCode, setShareCode] = useState(null);
  const myCode = shareCode?.userId === userId ? shareCode?.code : null;
  const openConnect = () => setShowConnectModal(true);
  const isGenerating = !!userId && !myCode; // code still being fetched/created
  const [isAdding, setIsAdding] = useState(false);
  const [syncingFriendId, setSyncingFriendId] = useState(null);
  const [sharingGroupId, setSharingGroupId] = useState(null);
  const [inviteLinks, setInviteLinks] = useState({});
  const [groupRequests, setGroupRequests] = useState({});
  const ownedGroupIds = groups.filter(group => !group.isReceived).map(group => group.id).join("|");
  useEffect(() => {
    if (!userId || !ownedGroupIds) return;
    let live = true;
    Promise.all(ownedGroupIds.split("|").map(async groupId => {
      try { return [groupId, await groupInvite("list", { groupId })]; }
      catch { return [groupId, []]; }
    })).then(entries => { if (live) setGroupRequests(prev => ({ ...prev, ...Object.fromEntries(entries) })); });
    return () => { live = false; };
  }, [userId, ownedGroupIds]);
  const [joinPreview, setJoinPreview] = useState(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState("");
  useEffect(() => {
    if (!userId || !groupInviteToken) return;
    let live = true;
    groupInvite("preview", { token: groupInviteToken })
      .then(preview => { if (live) { setInviteError(""); setJoinPreview(preview); setSocialView("groups"); } })
      .catch(error => { if (live) { setInviteError(error.message || "Could not open invite"); setJoinPreview({ invalid: true }); } });
    return () => { live = false; };
  }, [userId, groupInviteToken, setSocialView]);

  async function openGroupMembers(group, tab = "members") {
    setWorkspaceRequest(previous => groupWorkspaceRequest(previous, group.id, tab));
    setFocusPollId(null);
    setSocialView("groups");
    setExpandedGroup(group.id);
    if (group.isReceived) return;
    try {
      const requests = await groupInvite("list", { groupId: group.id });
      setGroupRequests(prev => ({ ...prev, [group.id]: requests || [] }));
    } catch { /* Invite database may not be installed yet. */ }
  }

  async function createGroupLink(group) {
    setInviteBusy(true);
    try {
      const invite = await groupInvite("create", { groupId: group.id });
      setInviteLinks(prev => ({ ...prev, [group.id]: invite.token }));
      const copied = await copyText(groupInviteUrl(invite.token));
      showToast(copied ? "Group invite link copied" : "Invite link ready; copy it below", copied ? "success" : "info");
    } catch (error) {
      showToast(error.code === "PGRST202" ? "Group invites need the database migration first" : (error.message || "Could not create invite link"), "error");
    } finally { setInviteBusy(false); }
  }

  async function reviewGroupRequest(group, request, approve) {
    setInviteBusy(true);
    try {
      const result = await groupInvite(approve ? "approve" : "decline", { groupId: group.id, requesterId: request.userId });
      setGroupRequests(prev => ({ ...prev, [group.id]: (prev[group.id] || []).map(r => r.userId === request.userId ? { ...r, status: result.status } : r) }));
      if (approve) {
        const inviteMembers = [...(group.inviteMembers || []), { userId: result.userId, name: result.name }];
        setGroups(updateGroup(group.id, { inviteMembers }));
      }
      showToast(approve ? `${request.name} joined the group` : "Request declined", "success");
    } catch (error) { showToast(error.message || "Could not review request", "error"); }
    finally { setInviteBusy(false); }
  }

  async function requestGroupJoin() {
    if (!groupInviteToken) return;
    setInviteBusy(true);
    try {
      const preview = await groupInvite("request", { token: groupInviteToken });
      setJoinPreview(preview);
      showToast(preview.status === "approved" ? "You're already a member" : "Request sent to the group owner", "success");
    } catch (error) { setInviteError(error.message || "Could not request to join"); }
    finally { setInviteBusy(false); }
  }
  // Show skeleton only when no local friends and still might be syncing from cloud
  const [initialLoading, setInitialLoading] = useState(friends.length === 0);
  if (initialLoading && friends.length > 0) setInitialLoading(false);
  useEffect(() => {
    if (friends.length > 0) return;
    const t = setTimeout(() => setInitialLoading(false), 1400);
    return () => clearTimeout(t);
  }, [friends.length]);

  const [buddySnapshot, setBuddySnapshot] = useState(null);
  const [optOutSnapshot, setOptOutSnapshot] = useState(() => ({ userId, value: loadDiscoveryOptOut(userId), loaded: false }));
  const preferenceChanges = useRef(0);
  const optOutRequests = useRef(new Set());
  const [optOutBusyOwner, setOptOutBusyOwner] = useState(null);
  const optOutMatchmaker = optOutSnapshot.userId === userId ? optOutSnapshot.value : loadDiscoveryOptOut(userId);
  const discoveryReady = optOutSnapshot.userId === userId && optOutSnapshot.loaded;
  const [discoveryError, setDiscoveryError] = useState("");
  const [buddyFilters, setBuddyFilters] = useState({ userId, course: "all", purpose: "all" });
  const activeBuddyFilters = { ...(buddyFilters.userId === userId ? buddyFilters : { course: "all", purpose: "all" }), ...(!buddyPreferences.discoverable ? { purpose: "all" } : {}) };
  const [studySnapshot, setStudySnapshot] = useState(() => ({ userId, rows: loadStudyIntents(userId, now) }));
  const studyIntents = (studySnapshot.userId === userId ? studySnapshot.rows : loadStudyIntents(userId, now)).filter(intent => intent.expiresAt > now.getTime());
  const readyStudies = readyStudyIntents(studyIntents, friends, userId, now);
  const changeStudyIntent = (candidate, remove = false) => setStudySnapshot({ userId, rows: updateStudyIntent(userId, candidate, new Date(), remove) });
  const [buddyRequest, setBuddyRequest] = useState(null);
  const connectionRequests = useRef(new Set());
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const version = preferenceChanges.current;
    import("../lib/supabase.js").then(async ({ supabase }) => {
      const result = await supabase.from("profiles").select("courses").eq("user_id", userId).maybeSingle();
      if (!alive || version !== preferenceChanges.current) return;
      if (result.error) throw result.error;
      const value = result.data?.courses?._hide_from_matchmaker === true;
      setOptOutSnapshot({ userId, value, loaded: true }); setDiscoveryError("");
      try { localStorage.setItem(`pgp2.opt-out-matchmaker:${encodeURIComponent(userId)}`, String(value)); } catch { /* optional account cache */ }
    }).catch(() => { if (alive) setDiscoveryError("Could not confirm discovery settings. Refresh to try again."); });
    return () => { alive = false; };
  }, [userId]);

  const toggleOptOut = async () => {
    if (!userId || optOutRequests.current.has(userId)) return;
    const next = !optOutMatchmaker; const owner = userId;
    optOutRequests.current.add(owner); setOptOutBusyOwner(owner);
    ++preferenceChanges.current;
    setOptOutSnapshot({ userId, value: next, loaded: true }); setDiscoveryError("");
    try {
      const saved = await saveDiscoveryOptOut(next, { isCurrent: () => currentAccount.current === owner });
      if (saved !== next) return;
      if (currentAccount.current !== owner) return;
      try { localStorage.setItem(`pgp2.opt-out-matchmaker:${encodeURIComponent(owner)}`, String(next)); } catch { /* cloud succeeded */ }
    } catch {
      if (currentAccount.current === owner) {
        setOptOutSnapshot({ userId: owner, value: optOutMatchmaker, loaded: true });
        setDiscoveryError("Could not save discovery visibility. Your previous setting was restored.");
      }
    } finally { optOutRequests.current.delete(owner); if (currentAccount.current === owner) setOptOutBusyOwner(null); }
  };
  const suggestedBuddiesRaw = buddySnapshot?.userId === userId ? buddySnapshot.matches : null;
  const minute = Math.floor(now.getTime() / 60000);
  const { loaded: plansReady, commitments } = discoveryAvailability;
  const ranked = useMemo(() => {
    if (socialView !== "friends" || !discoveryReady || !userId || !enrolled || optOutMatchmaker) return [];
    const candidates = (suggestedBuddiesRaw || [])
      .filter(match => !friends.some(friend => friend.cloudId === match.user_id))
      .map(match => ({ ...match, ...matchBuddy(enrolled, match.courses, buddyPreferences, match.courses?._buddy_preferences) }))
      .filter(match => match.eligible);
    return rankSuggestions(candidates, meetupsEnabled && plansReady
      ? { userId, enrolled, allClasses, now: new Date(minute * 60000), commitments } : null);
  }, [socialView, discoveryReady, userId, enrolled, optOutMatchmaker, suggestedBuddiesRaw, friends, buddyPreferences, meetupsEnabled, plansReady, allClasses, minute, commitments]);
  const suggestedBuddies = filterBuddyMatches(ranked, activeBuddyFilters);

  useEffect(() => {
    if (!userId || !enrolled || optOutMatchmaker || !discoveryReady) return;
    let alive = true;
    async function fetchMatches() {
      if (!Object.keys(enrolled).some(key => !key.startsWith("_"))) { if (alive) setBuddySnapshot({ userId, matches: [] }); return; }
      const { supabase } = await import("../lib/supabase.js");
      const [{ data, error }, devGhostIds] = await Promise.all([
        supabase.from("profiles").select("user_id, courses").neq("user_id", userId),
        fetchDevGhostIds(supabase),
      ]);
      if (!alive) return;
      if (error || !data) { setDiscoveryError("Could not load buddy suggestions. Refresh to try again."); return; }
      const friendCloudIds = new Set(friends.map(friend => friend.cloudId).filter(Boolean));
      const matches = data.map(profile => {
        if (devGhostIds.has(profile.user_id) || friendCloudIds.has(profile.user_id) || profile.courses?._hide_from_matchmaker || isAwayNow(profile.courses?._away)) return null;
        if (!Object.keys(profile.courses || {}).some(key => !key.startsWith("_"))) return null;
        const match = matchBuddy(enrolled, profile.courses, buddyPreferences, profile.courses?._buddy_preferences);
        return match.eligible ? { user_id: profile.user_id, name: profile.courses?._name || "Student", courses: profile.courses, ...match } : null;
      }).filter(Boolean).sort((a, b) => b.rank - a.rank);
      setBuddySnapshot({ userId, matches }); setDiscoveryError("");
    }
    fetchMatches().catch(() => { if (alive) setDiscoveryError("Could not load buddy suggestions. Refresh to try again."); });
    return () => { alive = false; };
  }, [userId, enrolled, friends, optOutMatchmaker, discoveryReady, buddyPreferences]);

  const showToast = (message, type = "success", action = null) => setToast({ message, type, action });

  const [myStatusRaw, setMyStatusState] = useState(() => loadMyStatus());
  const myStatus = activeStatus(myStatusRaw);
  const [showStatusModal, setShowStatusModal] = useState(false);

  const handleSaveStatus = (status) => {
    setMyStatusState(status);
    setShowStatusModal(false);
    setMyStatus(userId, status); // localStorage + cloud, fire-and-forget
    showToast(status ? "Status set — friends can see it now" : "Status cleared", "success");
  };

  // Friends' statuses come from a fresh fetch, not the local friends cache —
  // the cache strips `_` keys and can be minutes stale, too old for a 30-min
  // status. Keyed by cloudId; expired entries drop out at render time.
  const [friendStatuses, setFriendStatuses] = useState({});
  const friendCloudKey = friends.map(f => f.cloudId).filter(Boolean).sort().join(",");
  useEffect(() => {
    // No clearing branch needed: renders gate on statusEnabled, and a fetch
    // replaces the whole map whenever the friend list changes.
    if ((!statusEnabled && !awayEnabled) || !friendCloudKey) return;
    let alive = true;
    const refresh = () => { if (document.visibilityState === "visible") fetchFriendPresence(friendCloudKey.split(",")).then(map => { if (alive) setFriendStatuses(map); }); };
    refresh(); const timer = setInterval(refresh, 60000); window.addEventListener("focus", refresh);
    return () => { alive = false; clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [statusEnabled, awayEnabled, friendCloudKey]);

  // Friends' companions. Same batched-by-cloudId shape as presence above, but
  // through the definer-side RPC — pet_state itself is self-only, and the RPC
  // returns the pet, its level and what it is wearing, and nothing else (no XP,
  // no ledger, no timestamps).
  const [friendPets, setFriendPets] = useState({});
  useEffect(() => {
    if (!petsEnabled || !friendCloudKey) return undefined;
    let alive = true;
    fetchFriendPets(friendCloudKey.split(",")).then(map => { if (alive) setFriendPets(map); });
    return () => { alive = false; };
  }, [petsEnabled, friendCloudKey]);

  // "Ping me when free" (Phase C): pending nudges keyed by the friend's id
  const [myNudges, setMyNudges] = useState({});
  useEffect(() => {
    if (!nudgeEnabled || !userId) return;
    fetchMyNudges(userId).then(setMyNudges);
  }, [nudgeEnabled, userId]);

  const handleToggleNudge = async (f, endHHMM) => {
    const key = f.cloudId || f.id;
    const existing = myNudges[key];
    if (existing) {
      await cancelNudge(existing.id);
      setMyNudges(prev => { const next = { ...prev }; delete next[key]; return next; });
      showToast("Free-time nudge cancelled", "info");
      return;
    }
    const [h, m] = endHHMM.split(":").map(Number);
    const fireAt = new Date(now);
    fireAt.setHours(h, m, 0, 0);
    const row = await scheduleNudge(userId, f, fireAt.toISOString());
    if (row) {
      setMyNudges(prev => ({ ...prev, [key]: row }));
      showToast(`We'll nudge you around ${fmtStatusUntil(row.fire_at)} when ${f.name.split(" ")[0]}'s class ends`, "success");
    } else {
      showToast("Couldn't schedule the nudge", "error");
    }
  };

  // Plan drafts from a group card (CompareView drafts arrive via planDraft prop)
  const [groupPlanDraft, setGroupPlanDraft] = useState(null);
  const openGroupPlan = (group) => {
    setSocialView("overview");
    const memberCloudIds = group.isReceived
      ? (group.cloudMemberIds || []).filter(cid => cid !== userId)
      : [...(group.memberIds || [])
          .map(id => friends.find(f => f.id === id)?.cloudId)
          .filter(Boolean), ...(group.inviteMembers || []).map(m => m.userId)];
    setGroupPlanDraft({
      title: group.name,
      groupId: group.id,
      groupName: group.name,
      memberCloudIds,
    });
  };

  useEffect(() => {
    if (!userId) return;
    let live = true;
    getOrCreateShareCode(userId, userName || "User").then(code => {
      if (live) setShareCode({ userId, code });
    });
    return () => { live = false; };
  }, [userId, userName]);

  useEffect(() => {
    if (!friends.length) return;
    refreshFriendCoursesFromCloud(friends).then(updated => {
      if (updated) {
        setFriends(updated);
        pushFriendsToCloud(userId, updated);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const myCodeDisplay = codeDisplayPart(myCode);
  const showShareHint = dismissedHintOwner !== userId && !!myCode && !showConnectModal;

  // In-app browsers (WhatsApp, Instagram, LinkedIn) often lack or block
  // navigator.clipboard — fall back to the legacy textarea + execCommand path.
  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* fall through to legacy path */ }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { }
    ta.remove();
    return ok;
  }

  async function copyCode() {
    if (!myCode) return;
    const ok = await copyText(myCode);
    showToast(ok ? "Code copied!" : "Failed to copy", ok ? "success" : "error");
  }

  async function copyLink() {
    if (!myCode) return;
    const ok = await copyText(buildShareUrl(myCode));
    showToast(ok ? "Link copied!" : "Failed to copy", ok ? "success" : "error");
  }

  // codeOverride lets other UI (e.g. the group builder) reuse this flow with its
  // own input. Guarded by typeof because onClick passes an event object.
  // Returns true when the request/add succeeded.
  async function handleAddFriend(codeOverride) {
    setAddError("");
    let input = (typeof codeOverride === "string" ? codeOverride : addCode).trim();
    if (!input) return false;

    if (input.startsWith("http")) {
      try {
        const url = new URL(input);
        const fParam = url.searchParams.get("f");
        if (fParam) input = fParam;
      } catch (e) { }
    }

    setIsAdding(true);
    const decoded = await decodeSchedule(input);
    setIsAdding(false);

    if (!decoded) {
      setAddError("Invalid link or code. Ask your friend to share their invite link again.");
      return false;
    }

    if (decoded.id && friends.some(f => f.cloudId === decoded.id)) {
      setAddError("You're already friends with this person.");
      return false;
    }

    if (decoded.id && myCode) {
      const alreadySent = await hasPendingFriendRequest(userId, decoded.id);
      if (alreadySent) {
        setAddError(`Request already sent to ${decoded.name}. Waiting for them to accept.`);
        setIsAdding(false);
        return false;
      }
      // Cloud user: send a friend request — they must accept before either side is added
      await sendFriendPing(decoded.id, userId, userName, { type: "friend_request", fromCode: myCode });
      setAddCode("");
      showToast(`Friend request sent to ${decoded.name}!`, "success");
      return true;
    } else {
      // Local/offline code: no request flow possible, add immediately
      const updated = saveFriend(decoded.name, decoded.courses, decoded.id);
      setFriends(updated);
      pushFriendsToCloud(userId, updated);
      setAddCode("");
      showToast(`Added ${decoded.name}!`, "success");
      if (decoded.id) sendFriendPing(decoded.id, userId, userName);
      return true;
    }
  }

  function handleRemoveFriend(id) {
    const friend = friends.find(f => f.id === id);
    const updated = removeFriendFromStore(id);
    setFriends(updated);
    pushFriendsToCloud(userId, updated);
    if (friend?.cloudId) {
      deletePingsBetween(userId, friend.cloudId).then(() => {
        sendFriendPing(friend.cloudId, userId, userName, { type: "friend_removed" });
      });
    }
  }

  function handleToggleFavourite(e, f) {
    e.stopPropagation();
    const updated = updateFriend(f.id, { isFavourite: !f.isFavourite });
    setFriends(updated);
    pushFriendsToCloud(userId, updated);
  }

  async function handleRefreshFriend(id) {
    setSyncingFriendId(id);
    // "all" refreshes every cloud friend; a specific id refreshes just that friend
    const only = id === "all"
      ? null
      : [friends.find(f => f.id === id)?.cloudId].filter(Boolean);
    const updated = await refreshFriendCoursesFromCloud(friends, only);
    setSyncingFriendId(null);
    if (updated) {
      setFriends(updated);
      pushFriendsToCloud(userId, updated);
      showToast("Schedule refreshed!", "success");
    } else {
      showToast("Already up to date", "info");
    }
  }

  function handleCreateGroup() {
    if (!newGroupName.trim()) return;
    const updated = createGroup(newGroupName.trim());
    setGroups(updated);
    pushGroupsToCloud(userId, updated);
    setNewGroupName("");
    setShowNewGroup(false);
    showToast("Group created! Add friends and they'll see it automatically.", "success");
  }

  async function handleRemoveGroup(id, isReceived = false) {
    const group = groups.find(g => g.id === id);
    if (!group) return;

    // Cancel any existing pending delete first
    if (pendingDelete) clearTimeout(pendingDelete.timeoutId);

    // Optimistic hide — don't touch localStorage yet
    setGroups(prev => prev.filter(g => g.id !== id));
    setExpandedGroup(prev => prev === id ? null : prev);

    const commitDelete = async () => {
      try { await groupInvite(isReceived ? "leave" : "close", { groupId: id }); }
      catch (error) { if (error.code !== "PGRST202") console.warn("[group] invite cleanup failed:", error.message); }
      const updated = removeGroupFromStore(id);
      pushGroupsToCloud(userId, updated);
      if (!isReceived && (group.visibility === "shared" || group.visibility === "global") && group.cloudMemberIds?.length) {
        await unshareGroupFromMembers(id, group.cloudMemberIds, userId);
      }
      setPendingDelete(null);
    };

    const timeoutId = setTimeout(commitDelete, 8000);
    setPendingDelete({ id, timeoutId });

    showToast(isReceived ? "Left group" : "Group deleted", "info", {
      label: "Undo",
      onClick: () => {
        clearTimeout(timeoutId);
        setPendingDelete(null);
        setGroups(loadGroups()); // restore from localStorage (not yet deleted)
      },
    });
  }

  async function handleToggleFriendInGroup(groupId, friendId) {
    const group = groups.find(g => g.id === groupId);
    if (!group) return;
    const members = group.memberIds || [];
    const next = members.includes(friendId)
      ? members.filter(m => m !== friendId)
      : [...members, friendId];
    let updated = updateGroup(groupId, { memberIds: next });
    setGroups(updated);

    if (group.visibility === "shared" || group.visibility === "global") {
      await unshareGroupFromMembers(groupId, group.cloudMemberIds, userId);
      const updatedGroup = updated.find(g => g.id === groupId);
      const targetFriends = group.visibility === "global"
        ? friends
        : friends.filter(f => (updatedGroup.memberIds || []).includes(f.id));
      const { cloudMemberIds } = await shareGroupWithMembers(userId, userName, updatedGroup, targetFriends);
      updated = updateGroup(groupId, { cloudMemberIds });
      setGroups(updated);
    }
    pushGroupsToCloud(userId, updated);
  }

  async function handleSetGroupPrivacy(group, newPrivacy) {
    const oldPrivacy = group.visibility || "private";
    if (oldPrivacy === newPrivacy) return;

    // Optimistic: update local state immediately so the UI feels instant
    const optimistic = updateGroup(group.id, { visibility: newPrivacy });
    setGroups(optimistic);
    setSharingGroupId(group.id);

    if ((oldPrivacy === "shared" || oldPrivacy === "global") && group.cloudMemberIds?.length) {
      await unshareGroupFromMembers(group.id, group.cloudMemberIds, userId);
    }

    if (newPrivacy === "private") {
      const updated = updateGroup(group.id, { visibility: "private", cloudMemberIds: [] });
      setGroups(updated);
      pushGroupsToCloud(userId, updated);
      showToast("Group is now private", "info");
    } else if (newPrivacy === "shared") {
      const targetFriends = friends.filter(f => (group.memberIds || []).includes(f.id));
      const cloudCount = targetFriends.filter(f => f.cloudId).length;
      if (!cloudCount) {
        showToast("No group members have accounts yet", "warning");
        // Revert optimistic since we can't actually share
        const reverted = updateGroup(group.id, { visibility: oldPrivacy });
        setGroups(reverted);
        setSharingGroupId(null);
        return;
      }
      const { cloudMemberIds } = await shareGroupWithMembers(userId, userName, group, targetFriends);
      const updated = updateGroup(group.id, { visibility: "shared", cloudMemberIds });
      setGroups(updated);
      pushGroupsToCloud(userId, updated);
      showToast(`Visible to ${cloudCount} member${cloudCount !== 1 ? "s" : ""}`, "success");
    } else if (newPrivacy === "global") {
      const cloudCount = friends.filter(f => f.cloudId).length;
      if (!cloudCount) {
        showToast("None of your friends have accounts yet", "warning");
        const reverted = updateGroup(group.id, { visibility: oldPrivacy });
        setGroups(reverted);
        setSharingGroupId(null);
        return;
      }
      const { cloudMemberIds } = await shareGroupWithMembers(userId, userName, group, friends);
      const updated = updateGroup(group.id, { visibility: "global", cloudMemberIds });
      setGroups(updated);
      pushGroupsToCloud(userId, updated);
      showToast(`Shared with all ${cloudCount} friend${cloudCount !== 1 ? "s" : ""}`, "success");
    }
    setSharingGroupId(null);
  }

  function getFriendStatusNow(friend) {
    const presence = friendStatuses[friend.cloudId] || {};
    return scheduleAvailability(friend, allClasses || [], now, {
      status: statusEnabled ? presence.status : null,
      away: awayEnabled ? presence.away : null,
    });
  }

  const sortedFriends = [...friends].sort((a, b) => {
    if (a.isFavourite !== b.isFavourite) return a.isFavourite ? -1 : 1;
    if (a.isFavourite && b.isFavourite) {
      const aOrder = a.favOrder !== undefined ? a.favOrder : 9999;
      const bOrder = b.favOrder !== undefined ? b.favOrder : 9999;
      if (aOrder !== bOrder) return aOrder - bOrder;
    }
    return a.name.localeCompare(b.name);
  });
  const freeNowFriends = sortedFriends.filter(friend => { const status = getFriendStatusNow(friend); return status?.state === "free" || (status?.state === "available" && status.scheduleKnown); });
  const availableNow = sortedFriends.filter(friend => getFriendStatusNow(friend).state === "available");
  const incomingRequests = friendNotifItems?.filter(item => item.kind === "friend_request") || [];
  const filteredWorkspaceFriends = filterSocialFriends(sortedFriends, {
    query: workspaceSearch,
    filter: friendFilter,
    getStatus: getFriendStatusNow,
  });

  const [showAllFriendsModal, setShowAllFriendsModal] = useState(false);
  const [friendSearchQuery, setFriendSearchQuery] = useState("");
  const [showAllGroupsModal, setShowAllGroupsModal] = useState(false);
  const [groupSearchQuery, setGroupSearchQuery] = useState("");
  const [showAllBuddiesModal, setShowAllBuddiesModal] = useState(false);

  // Student directory ("find people") modal — lists everyone using the app
  const [showDirectory, setShowDirectory] = useState(false);
  useBackClose(() => setShowConnectModal(false), showConnectModal);
  useBackClose(() => setShowAllFriendsModal(false), showAllFriendsModal);
  useBackClose(() => setShowAllGroupsModal(false), showAllGroupsModal);
  useBackClose(() => setShowAllBuddiesModal(false), showAllBuddiesModal);
  useBackClose(() => setShowDirectory(false), showDirectory);
  const connectDialogRef = useDialog(showConnectModal, () => setShowConnectModal(false));
  const allFriendsDialogRef = useDialog(showAllFriendsModal, () => setShowAllFriendsModal(false));
  const allGroupsDialogRef = useDialog(showAllGroupsModal, () => setShowAllGroupsModal(false));
  const allBuddiesDialogRef = useDialog(showAllBuddiesModal, () => setShowAllBuddiesModal(false));
  const directoryDialogRef = useDialog(showDirectory, () => setShowDirectory(false));
  const [directorySnapshot, setDirectorySnapshot] = useState(null);
  const directory = directorySnapshot?.userId === userId ? directorySnapshot.rows : null;
  const setDirectory = rows => setDirectorySnapshot({ userId, rows });
  const [dirSearch, setDirSearch] = useState("");
  const [requestSnapshot, setRequestSnapshot] = useState({ userId, ids: new Set() });
  const requestedIds = requestSnapshot.userId === userId ? requestSnapshot.ids : new Set();
  const setRequestedIds = update => setRequestSnapshot(previous => ({ userId, ids: update(previous.userId === userId ? previous.ids : new Set()) }));

  useEffect(() => {
    const isModalOpen = showAllFriendsModal || showAllGroupsModal || showAllBuddiesModal || showDirectory || showConnectModal;
    if (isModalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [showAllFriendsModal, showAllGroupsModal, showAllBuddiesModal, showDirectory, showConnectModal]);

  async function openDirectory() {
    setShowDirectory(true);
    if (directory !== null) return; // fetched once per visit
    const { supabase } = await import("../lib/supabase.js");
    const [{ data, error }, devGhostIds] = await Promise.all([
      supabase.from("profiles").select("user_id, courses").neq("user_id", userId),
      fetchDevGhostIds(supabase),
    ]);
    if (currentAccount.current !== userId) return;
    if (error || !data) {
      setDirectory([]);
      showToast("Couldn't load students", "error");
      return;
    }
    const myCourseKeys = Object.keys(enrolled || {}).filter(k => !k.startsWith("_"));
    const list = data
      .filter(p => !devGhostIds.has(p.user_id)) // pre-cutover dev ghost rows
      .filter(p => !p.courses?._hide_from_matchmaker) // respect discovery opt-out
      .map(p => {
        const theirs = Object.keys(p.courses || {}).filter(k => !k.startsWith("_"));
        if (!p.courses?._name && theirs.length === 0) return null; // skip empty shell profiles
        return {
          user_id: p.user_id,
          name: p.courses?._name || "Student",
          shared: myCourseKeys.filter(c => theirs.includes(c)).length,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.shared - a.shared || a.name.localeCompare(b.name));
    setDirectory(list);
  }

  async function handleDirectoryAdd(event) {
    const person = directory?.find(row => row.user_id === event.currentTarget.dataset.userId);
    if (person) await requestBuddy(person);
  }

  // Manual "add friends to a group" builder inside the Study Buddies section
  const [manualGroupOpen, setManualGroupOpen] = useState(false);
  const [manualGroupId, setManualGroupId] = useState(null);
  const [manualNewName, setManualNewName] = useState("");
  const [manualAddCode, setManualAddCode] = useState("");

  async function handleManualAddFriend() {
    const ok = await handleAddFriend(manualAddCode);
    if (ok) setManualAddCode("");
  }

  function handleManualCreateGroup() {
    if (!manualNewName.trim()) return;
    const updated = createGroup(manualNewName.trim());
    setGroups(updated);
    pushGroupsToCloud(userId, updated);
    setManualGroupId(updated[updated.length - 1].id);
    setManualNewName("");
    showToast("Group created", "success");
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const activeIdx = friends.findIndex(f => f.id === active.id);
      const overIdx = friends.findIndex(f => f.id === over.id);
      if (activeIdx !== -1 && overIdx !== -1) {
        const sortedFavs = sortedFriends.filter(f => f.isFavourite);
        const oldIndex = sortedFavs.findIndex(f => f.id === active.id);
        const newIndex = sortedFavs.findIndex(f => f.id === over.id);
        const newFavs = arrayMove(sortedFavs, oldIndex, newIndex);
        
        const updated = friends.map(f => {
          if (f.isFavourite) {
            const index = newFavs.findIndex(nf => nf.id === f.id);
            return { ...f, favOrder: index };
          }
          return f;
        });
        
        writeFriends(updated);
        setFriends(updated);
        pushFriendsToCloud(userId, updated);
      }
    }
  };

  const handleCompareAll = useCallback(() => {
    if (!friends.length || !onGroupCompare) return;
    const targetFriends = [...friends]
      .sort((a, b) => (b.isFavourite ? 1 : 0) - (a.isFavourite ? 1 : 0))
      .slice(0, 6);
    onGroupCompare({
      name: `All Friends (${targetFriends.length})`,
      memberIds: targetFriends.map(f => f.id),
    });
  }, [friends, onGroupCompare]);

  const renderFriendCard = (f, isCompact = false, dragHandle = null) => {
    const fCourseCount = courseCodes(f.courses).length;
    const [c1, c2] = avatarGradient(f.name);
    const status = getFriendStatusNow(f);
    const freshness = friendScheduleFreshness(f, now);
    const presence = f.cloudId ? friendStatuses[f.cloudId] : null;
    const selfStatus = statusEnabled ? activeStatus(presence?.status) : null;
    const away = awayEnabled && isAwayNow(presence?.away) ? presence.away : null;
    const theirPet = petsEnabled && f.cloudId ? friendPets[f.cloudId] : null;
    return (
      <div key={f.id} className={`fr-friend-card ${isCompact ? "compact" : ""} ${f.isFavourite && !isCompact ? "favourite-glow" : ""}`} style={{ '--accent': c1 }}>
        <div className="fr-friend-avatar" style={{ background: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`, boxShadow: `0 4px 16px ${c1}66` }}>
          {f.imageUrl ? <img src={f.imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : f.name[0]?.toUpperCase()}
        </div>
        <div className="fr-friend-info">
          <span className="fr-friend-name">{f.name}</span>
          <div className="fr-friend-meta-row">
            <span className="fr-friend-meta">{fCourseCount} course{fCourseCount !== 1 ? "s" : ""}</span><small className="fr-availability-source">{freshness === "stale" ? "Stale timetable estimate · sync to refresh" : freshness === "unverified" ? "Unverified timetable estimate" : "Timetable estimate"}{f.lastCheckedAt && Number.isFinite(new Date(f.lastCheckedAt).getTime()) ? ` · checked ${new Date(f.lastCheckedAt).toLocaleString()}` : " · source not checked"}{f.profileUpdatedAt ? ` · profile updated ${new Date(f.profileUpdatedAt).toLocaleString()}` : " · source update unknown"} · Other commitments private</small>
            {theirPet && (
              <span className="fr-friend-pet" title={`${theirPet.name || getPetByKey(theirPet.key).label} · Level ${theirPet.level}${theirPet.title ? ` · ${titleLabel(theirPet.title) || ""}` : ""}`}>
                {/* data-motion="off": a friends list can hold dozens of these,
                    and idle-animating every one is a real cost for decoration. */}
                <span
                  className="dg-pet fr-friend-pet-art"
                  data-pet={theirPet.key}
                  data-motion="off"
                  data-coat={theirPet.coat || undefined}
                  data-neck={theirPet.neck || undefined}
                  aria-hidden="true"
                >
                  {(() => { const P = getPetByKey(theirPet.key).Svg; return <P />; })()}
                  <PetHat hat={theirPet.hat || null} />
                  <PetNeckwear neck={theirPet.neck || null} />
                </span>
                {theirPet.name || getPetByKey(theirPet.key).label} · Lv {theirPet.level}
              </span>
            )}
          </div>
          {away && (
            <span className="fr-friend-status fr-friend-away">
              <CalendarOff size={11} /> Away till {fmtAwayEnd(away.to)}
            </span>
          )}
          {!away && status && (
            <span className={`fr-friend-status fr-friend-status-${status.state}`} title={status.state === "free" ? "Timetable estimate: no scheduled class right now. Personal availability is unverified." : status.state === "unknown" ? "A complete matching timetable is unavailable. This friend is not counted as free." : undefined}>
              <span className="fr-friend-status-dot" />
              {scheduleStatusLabel(status)}
              {nudgeEnabled && status.state === "busy" && status.end && (
                <button
                  className={`fr-nudge-btn ${myNudges[f.cloudId || f.id] ? "is-active" : ""}`}
                  title={myNudges[f.cloudId || f.id] ? "Cancel the free-time nudge" : "Notify me when their class ends"}
                  onClick={() => handleToggleNudge(f, status.end)}
                >
                  <BellRing size={11} />
                </button>
              )}
            </span>
          )}
          {selfStatus && (
            <span className="fr-friend-selfstatus" title={`till ${fmtStatusUntil(selfStatus.until)}`}>
              <span className="fr-friend-selfstatus-emoji" style={{ display: 'inline-flex', verticalAlign: '-3px' }}><StatusIcon id={selfStatus.id} size={13} /></span>
              {selfStatus.text}
              <span className="fr-friend-selfstatus-till">· till {fmtStatusUntil(selfStatus.until)}</span>
            </span>
          )}
        </div>
        <div className="fr-friend-actions">
          <button 
            className="fr-btn fr-btn-compare" 
            onClick={() => onCompare(f)}
            style={{
              '--btn-bg': `${c1}1A`,
              '--btn-color': c1,
              '--btn-border': `${c1}40`,
              '--btn-bg-hover': `${c1}26`,
              '--btn-border-hover': `${c1}80`
            }}
          >
            Compare <ArrowRight size={13} />
          </button>
          <div className="fr-friend-icon-group">
          {dragHandle && (
            <button
              ref={dragHandle.setActivatorNodeRef}
              className="fr-btn fr-btn-icon fr-drag-handle"
              type="button"
              aria-label={`Reorder ${f.name}`}
              title="Reorder favourite: Space to pick up, arrow keys to move, Space to drop"
              {...dragHandle.attributes}
              {...dragHandle.listeners}
            >
              <GripVertical size={14} />
            </button>
          )}
          <button
            className={`fr-btn fr-btn-icon ${f.isFavourite ? 'favourite-active' : ''}`}
            onClick={(e) => handleToggleFavourite(e, f)}
            aria-label={f.isFavourite ? "Remove from favourites" : "Add to favourites"}
            title={f.isFavourite ? "Remove from favourites" : "Add to favourites"}
          >
            <Star size={14} fill={f.isFavourite ? "currentColor" : "none"} style={{ color: f.isFavourite ? "#FBBF24" : "var(--muted)" }} />
          </button>
          {f.cloudId && (
            <button
              className="fr-btn fr-btn-icon"
              onClick={() => handleRefreshFriend(f.id)}
              disabled={syncingFriendId === f.id}
              aria-label="Sync friend's schedule"
              title="Sync latest schedule"
            >
              <RefreshCw size={14} className={syncingFriendId === f.id ? "spin-icon" : ""} />
            </button>
          )}
          <button className="fr-btn fr-btn-icon fr-btn-delete" onClick={() => handleRemoveFriend(f.id)} aria-label="Remove friend">
            <Trash2 size={14} />
          </button>
          </div>
        </div>
      </div>
    );
  };

  const renderGroupCard = (group, isCompact = false) => {
    const selectedFriends = friends.filter(f => (group.memberIds || []).includes(f.id));
    const inviteOnlyMembers = (group.inviteMembers || []).filter(member => !selectedFriends.some(f => f.cloudId === member.userId));
    const memberCount = selectedFriends.length + inviteOnlyMembers.length;
    const isExpanded = expandedGroup === group.id && !isCompact; // don't expand in compact mode
    const pendingCount = (groupRequests[group.id] || []).filter(request => request.status === "pending").length;

    const displayMembers = group.isReceived
      ? (group.cloudMemberIds || [])
          .filter(cid => cid !== userId)
          .map(cid => friends.find(f => f.cloudId === cid) || { id: cid, name: cid === group.ownerId ? group.ownerName || "Owner" : "Member" })
      : [...selectedFriends, ...inviteOnlyMembers.map(member => ({ id: member.userId, name: member.name || "Member" }))];

    const displayCount = displayMembers.length;

    return (
      <div id={`fr-group-${group.id}`} key={group.id} className={`fr-group-card ${group.isReceived ? "fr-group-received" : ""} ${isCompact ? "compact" : ""}`}>
        <div className="fr-group-head">
          <button type="button" className="fr-group-summary" aria-expanded={!isCompact ? isExpanded : undefined}
            onClick={() => { if (isExpanded) setExpandedGroup(null); else openGroupMembers(group, null); }}>
            <span className="fr-group-emblem"><Users size={19} strokeWidth={2} /></span>
            <span className="fr-group-info">
              <span className="fr-group-name">{group.name}</span>
              <span className="fr-group-meta">
                {group.isReceived ? `Shared by ${group.ownerName || "a classmate"}` : `${memberCount} member${memberCount !== 1 ? "s" : ""}`}
              </span>
              <span className="fr-group-last-message">{activitySummary[group.id]?.preview || "Open group workspace"}</span>
            </span>
            <span className="fr-group-summary-end">
              {displayCount > 0 && <span className="fr-group-member-preview" aria-label={`${displayCount} visible group members`}>
                {displayMembers.slice(0, 3).map((f, fi) => {
                  const [c1] = avatarGradient(f.name);
                  return <span key={f.id} className="fr-group-avatar-dot" style={{ background: c1, zIndex: 10 - fi }} title={f.name}>
                    {f.imageUrl ? <img src={f.imageUrl} alt="" /> : f.name[0]?.toUpperCase()}
                  </span>;
                })}
                {displayCount > 3 && <span className="fr-group-avatar-dot fr-group-avatar-more">+{displayCount - 3}</span>}
              </span>}
              {!isCompact && (isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />)}
              {isCompact && <ChevronRight size={16} />}
            </span>
          </button>
          <div className="fr-group-card-footer">
            <div className="fr-group-card-tags">
              {!group.isReceived && <span className={`fr-privacy-badge fr-privacy-badge-${group.visibility || "private"}`}>
                {group.visibility === "global" ? <Globe size={11} /> : group.visibility === "shared" ? <Users size={11} /> : <Lock size={11} />}
                {group.visibility === "global" ? "Global" : group.visibility === "shared" ? "Members" : "Private"}
              </span>}
              {group.isReceived && <span className="fr-group-shared-badge"><Globe size={11} /> Joined</span>}
              {pendingCount > 0 && <span className="fr-group-pending-badge">{pendingCount} pending</span>}
              {activitySummary[group.id]?.unread > 0 && <span className="fr-group-pending-badge" aria-label={`${activitySummary[group.id].unread} unread messages`}>{activitySummary[group.id].unread} unread</span>}
            </div>
            <div className="fr-group-actions">
              {!group.isReceived && <button type="button" className="fr-btn fr-btn-small fr-group-add-members" onClick={() => openGroupMembers(group)}>
                <UserPlus size={13} /> Add members
              </button>}
              {!group.isReceived && <button type="button" className="fr-btn fr-btn-small fr-group-share-link" disabled={inviteBusy} onClick={() => createGroupLink(group)}>
                <Link2 size={13} /> Invite link
              </button>}
              {(memberCount >= 1 || group.isReceived) && <button type="button" className="fr-btn fr-btn-compare" onClick={() => onGroupCompare(group)}>
                Compare <ArrowRight size={13} />
              </button>}
            </div>
          </div>
        </div>
        {isExpanded && !isCompact && (
          <div className="fr-group-body">
            <GroupWorkspace key={`${userId}:${group.id}:${workspaceRequest?.groupId === group.id ? workspaceRequest.nonce : "restored"}`} group={group} userId={userId} userName={userName} meetupsEnabled={meetupsEnabled} friends={friends} allClasses={allClasses} enrolled={enrolled} now={now} showToast={showToast} focusPollId={focusPollId} initialTab={workspaceRequest?.groupId === group.id ? workspaceRequest.tab : null} chat={<GroupChat key={`${userId}:${group.id}`} group={group} userId={userId} userName={userName} focusPollId={focusPollId} />}>
            {group.isReceived ? (
              <>
                <p className="fr-group-body-label">Members in this group:</p>
                {displayMembers.length === 0 ? (
                  <EmptyState compact icon={Users} sub="Add the group members as friends to see them here." />
                ) : (
                  <div className="fr-group-members">
                    {displayMembers.map(f => (
                      <div key={f.id} className="fr-member-chip in" style={{ cursor: "default", overflow: 'hidden' }}>
                        {f.imageUrl ? <img src={f.imageUrl} alt="" className="fr-member-initial" style={{ width: 24, height: 24, padding: 0, objectFit: 'cover' }} /> : <span className="fr-member-initial">{f.name[0]}</span>}
                        {f.name}
                      </div>
                    ))}
                  </div>
                )}
                <div className="fr-group-body-footer" style={{ justifyContent: "flex-end" }}>
                  {meetupsEnabled && <button type="button" className="fr-btn fr-btn-small" onClick={() => openGroupPlan(group)}><CalendarPlus size={14} /> Plan together</button>}
                  {confirmDeleteId === group.id ? (
                    <div className="fr-confirm-row" onClick={e => e.stopPropagation()}>
                      <span className="fr-confirm-label">Leave group?</span>
                      <button className="fr-btn fr-btn-danger fr-btn-small" onClick={() => { setConfirmDeleteId(null); handleRemoveGroup(group.id, true); }}>Yes</button>
                      <button className="fr-btn fr-btn-small" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                    </div>
                  ) : (
                    <button className="fr-btn fr-btn-danger fr-btn-small" onClick={e => { e.stopPropagation(); setConfirmDeleteId(group.id); }}>
                      <X size={14} /> Leave group
                    </button>
                  )}
                </div>
                
              </>
            ) : (
              <>
                <div className="fr-privacy-row">
                  <div className="fr-privacy-row-top">
                    <span className="fr-privacy-label">Privacy</span>
                    <div className="fr-privacy-picker" role="radiogroup" aria-label="Group privacy">
                      {[
                        { key: "private", Icon: Lock,  label: "Private",  desc: "Only you" },
                        { key: "shared",  Icon: Users, label: "Members",  desc: "Group members" },
                        { key: "global",  Icon: Globe, label: "Global",   desc: "All friends" },
                      ].map(({ key, Icon, label, desc }) => (
                        <button
                          key={key}
                          type="button"
                          className={`fr-privacy-opt fr-privacy-opt-${key} ${(group.visibility || "private") === key ? "on" : ""}`}
                          onClick={() => handleSetGroupPrivacy(group, key)}
                          disabled={sharingGroupId === group.id}
                          title={desc}
                          role="radio"
                          aria-checked={(group.visibility || "private") === key}
                        >
                          {sharingGroupId === group.id && (group.visibility || "private") !== key
                            ? <RefreshCw size={12} className="spin-icon" />
                            : <Icon size={12} />
                          }
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="fr-privacy-hint">
                    {(group.visibility || "private") === "private" && (
                      <>
                        <Lock size={12} style={{ flexShrink: 0, opacity: 0.8 }} />
                        <span><strong>Private</strong> — only visible to you on your schedule.</span>
                      </>
                    )}
                    {(group.visibility || "private") === "shared" && (
                      <>
                        <Users size={12} style={{ flexShrink: 0, opacity: 0.8 }} />
                        <span><strong>Members</strong> — shared with group members. Enables live schedule compare & group chat.</span>
                      </>
                    )}
                    {(group.visibility || "private") === "global" && (
                      <>
                        <Globe size={12} style={{ flexShrink: 0, opacity: 0.8 }} />
                        <span><strong>Global</strong> — visible to all your friends on Campus.</span>
                      </>
                    )}
                  </div>
                </div>
                <p className="fr-group-body-label">Tap friends to add or remove them. Choose Members above to share the group with selected friends:</p>
                {friends.length === 0 ? (
                  <EmptyState compact icon={UserPlus} sub="No friends yet. Share an invite link below to add classmates." />
                ) : (
                  <div className="fr-group-members">
                    {friends.map(f => {
                      const inGroup = (group.memberIds || []).includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          className={`fr-member-chip ${inGroup ? "in" : ""}`}
                          onClick={() => handleToggleFriendInGroup(group.id, f.id)}
                          title={inGroup ? `Remove ${f.name} from group` : `Add ${f.name} to group`}
                        >
                          {f.imageUrl ? (
                            <img src={f.imageUrl} alt="" className="fr-member-initial" style={{ width: 24, height: 24, padding: 0, objectFit: 'cover' }} />
                          ) : (
                            <span className="fr-member-initial">{f.name[0]?.toUpperCase()}</span>
                          )}
                          <span>{f.name}</span>
                          {inGroup && <Check size={12} strokeWidth={2.8} className="fr-member-check" />}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="fr-group-invite-box">
                  <strong>Invite classmates by link</strong>
                  <p>Anyone with the link can request to join. You approve each request.</p>
                  <div className="fr-group-invite-actions">
                    <button className="fr-btn fr-btn-secondary fr-btn-small" disabled={inviteBusy} onClick={() => createGroupLink(group)}>
                      <Link2 size={13} /> {inviteLinks[group.id] ? "Copy invite link" : "Create invite link"}
                    </button>
                    {inviteLinks[group.id] && <input className="fr-add-input" readOnly aria-label="Group invite link" value={groupInviteUrl(inviteLinks[group.id])} onFocus={e => e.target.select()} />}
                    <button className="fr-btn fr-btn-small" onClick={() => openGroupMembers(group)}><RefreshCw size={13} /> Check requests</button>
                  </div>
                  {(group.inviteMembers || []).length > 0 && <p>Joined by link: {(group.inviteMembers || []).map(m => m.name).join(", ")}</p>}
                  {(groupRequests[group.id] || []).filter(r => r.status === "pending").map(request => (
                    <div className="fr-group-request" key={request.userId}>
                      <span>{request.name} wants to join</span>
                      <button className="fr-btn fr-btn-primary fr-btn-small" disabled={inviteBusy} onClick={() => reviewGroupRequest(group, request, true)}>Approve</button>
                      <button className="fr-btn fr-btn-small" disabled={inviteBusy} onClick={() => reviewGroupRequest(group, request, false)}>Decline</button>
                    </div>
                  ))}
                </div>
                <div className="fr-group-body-footer">
                  {meetupsEnabled && memberCount >= 1 && <button type="button" className="fr-btn fr-btn-small" onClick={() => openGroupPlan(group)}><CalendarPlus size={14} /> Plan together</button>}
                  <button className="fr-btn fr-btn-primary" style={{ padding: "6px 14px", fontSize: 12.5 }} onClick={e => { e.stopPropagation(); setExpandedGroup(null); showToast("Changes saved", "success"); }}>
                    <Check size={13} strokeWidth={2.8} /> Done
                  </button>
                  {confirmDeleteId === group.id ? (
                    <div className="fr-confirm-row" onClick={e => e.stopPropagation()}>
                      <span className="fr-confirm-label">Delete group?</span>
                      <button className="fr-btn fr-btn-danger fr-btn-small" onClick={() => { setConfirmDeleteId(null); handleRemoveGroup(group.id); }}>Yes</button>
                      <button className="fr-btn fr-btn-small" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                    </div>
                  ) : (
                    <button className="fr-btn fr-btn-danger fr-btn-small" onClick={e => { e.stopPropagation(); setConfirmDeleteId(group.id); }}>
                      <Trash2 size={13} /> Delete group
                    </button>
                  )}
                </div>
                
              </>
            )}
            </GroupWorkspace>
          </div>
        )}
      </div>
    );
  };

  const filtering = activeBuddyFilters.course !== "all" || activeBuddyFilters.purpose !== "all";
  const resetBuddies = () => setBuddyFilters({ userId, course: "all", purpose: "all" });
  const buddyFilterControls = <details className="fr-study-filters">
    <summary>Filters · {activeBuddyFilters.course === "all" ? "All courses" : activeBuddyFilters.course} · {activeBuddyFilters.purpose === "all" ? "All purposes" : activeBuddyFilters.purpose}</summary>
    <div className="fr-buddy-filters">
    <label>Shared course<select className="fr-add-input" value={activeBuddyFilters.course} onChange={event => setBuddyFilters({ userId, ...activeBuddyFilters, course: event.target.value })}><option value="all">All shared courses</option>{Object.keys(enrolled || {}).filter(code => !code.startsWith("_")).map(code => <option key={code} value={code}>{code}</option>)}</select></label>
    <div role="group" aria-label="Shared study purpose"><button type="button" className="fr-btn fr-btn-small" aria-pressed={activeBuddyFilters.purpose === "all"} onClick={() => setBuddyFilters({ userId, ...activeBuddyFilters, purpose: "all" })}>All purposes</button>{STUDY_PURPOSES.map(purpose => <button type="button" key={purpose} className="fr-btn fr-btn-small" disabled={!buddyPreferences.discoverable} aria-pressed={activeBuddyFilters.purpose === purpose} onClick={() => setBuddyFilters({ userId, ...activeBuddyFilters, purpose })}>{purpose}</button>)}</div>
    {!buddyPreferences.discoverable && <small>Enable matching in Study-buddy preferences to use consent-based purpose matches.</small>}
    {filtering && <button type="button" className="fr-text-button" onClick={resetBuddies}>Reset filters</button>}
    </div>
  </details>;
  const requestBuddy = async (match, study = false) => {
    if (!userId || connectionRequests.current.has(userId)) return;
    const owner = userId;
    connectionRequests.current.add(owner);
    setBuddyRequest({ userId: owner, candidateId: match.user_id });
    try {
      const result = await requestBuddyConnection({ userId: owner, userName, candidate: match, isCurrent: () => currentAccount.current === owner });
      if (!result) return;
      setRequestedIds(previous => new Set([...previous, match.user_id]));
      if (study) changeStudyIntent(match);
      showToast(study ? "Connection requested. After acceptance, you can choose and send a study invitation." : result.alreadySent ? "Request already sent" : `Request sent to ${match.name}!`, "info");
    } catch (error) { if (currentAccount.current === owner) showToast(error.message || "Could not send friend request", "error"); }
    finally { connectionRequests.current.delete(owner); if (currentAccount.current === owner) setBuddyRequest(null); }
  };
  const renderBuddyCard = (match, isCompact = false) => {
    const [c1, c2] = avatarGradient(match.name);
    const score = match.score || 0;
    const compatLabel = match.reasons?.join(" · ") || "Shared courses";
    const slot = match.slot;
    return (
      <div key={match.user_id} className={`fr-friend-card fr-buddy fr-buddy-suggestion ${isCompact ? "compact" : ""}`}
        style={{ '--buddy-c1': c1, '--buddy-c2': c2 }}>
        <div className="fr-buddy-avatar-wrap">
          <div className="fr-friend-avatar" style={{ background: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)` }}>
            {match.name[0]?.toUpperCase() || "?"}
          </div>
          <span className="fr-buddy-dot" style={{ background: c1 }} />
        </div>
        <div className="fr-friend-info">
          <div className="fr-buddy-header">
            <span className="fr-friend-name">{match.name || "Student"}</span>
            <span className="fr-buddy-match">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/>
                <polyline points="17 6 23 6 23 12"/>
              </svg>
              {score}% <span className="fr-buddy-match-text">course overlap</span>
            </span>
          </div>
          <span className="fr-buddy-compat">{compatLabel}</span>
          <details className="fr-match-why"><summary>Why this match?</summary>
            Course overlap counts shared courses out of all distinct courses you both take. Shared study preferences count when both people enable matching.
            {match.timeBonus > 0 && (match.timeBonus === 12 ? " A shared hour today boosts this match." : " A shared hour this week boosts this match.")}
          </details>
          {match.sharedCourses?.length > 0 && <span className="fr-buddy-compat">Courses: {match.sharedCourses.join(", ")}</span>}
          {meetupsEnabled && <span className="fr-buddy-window">{!discoveryAvailability.loaded ? "Shared time unavailable until your plans finish loading." : slot ? `Shared timetable window: ${new Date(`${slot.date}T12:00:00`).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} · ${fmtTime12(slot.start)}–${fmtTime12(slot.end)}` : "No known shared hour in the next seven days."} {slot && "Your known plans are checked; confirm their availability."}</span>}
        </div>
        <div className="fr-buddy-divider" />
        <div className="fr-friend-actions">
          <button type="button" className="fr-btn fr-buddy-add-btn" disabled={buddyRequest?.userId === userId || requestedIds.has(match.user_id)} style={{ background: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)` }} onClick={() => requestBuddy(match)}>
            <UserPlus size={14} /> {requestedIds.has(match.user_id) ? "Requested" : "Add"}
          </button>
          {meetupsEnabled && <button type="button" className="fr-btn fr-btn-secondary fr-btn-small" disabled={buddyRequest?.userId === userId || studyIntents.some(intent => intent.candidateId === match.user_id)} onClick={() => requestBuddy(match, true)}>Connect to study</button>}
        </div>
      </div>
    );
  };

  const filteredFriendsForModal = sortedFriends.filter(f => f.name.toLowerCase().includes(friendSearchQuery.toLowerCase()));
  const groupedFriends = {};
  filteredFriendsForModal.forEach(f => {
    const letter = f.isFavourite ? '★ Favourites' : (f.name[0]?.toUpperCase() || '#');
    if (!groupedFriends[letter]) groupedFriends[letter] = [];
    groupedFriends[letter].push(f);
  });
  const alphabet = ["★", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")];
  const activeLetters = Object.keys(groupedFriends).sort((a, b) => {
    if (a === '★ Favourites') return -1;
    if (b === '★ Favourites') return 1;
    return a.localeCompare(b);
  });

  const filteredGroupsForModal = groups.filter(g => g.name.toLowerCase().includes(groupSearchQuery.toLowerCase()));
  const sortedGroups = [...filteredGroupsForModal].sort((a, b) => a.name.localeCompare(b.name));
  const groupedGroups = {};
  sortedGroups.forEach(g => {
    const letter = g.name[0]?.toUpperCase() || '#';
    if (!groupedGroups[letter]) groupedGroups[letter] = [];
    groupedGroups[letter].push(g);
  });
  const activeGroupLetters = Object.keys(groupedGroups).sort();

  return (
    <div className="fr-page">
      {toast && <Toast message={toast.message} type={toast.type} action={toast.action} onDone={() => setToast(null)} />}

      {showAllFriendsModal && (
        <div className="fr-modal-backdrop" onClick={() => setShowAllFriendsModal(false)}>
          <div className="fr-friends-modal" ref={allFriendsDialogRef} {...dialogProps(null, { labelledBy: "fr-all-friends-title" })} onClick={e => e.stopPropagation()}>
            <div className="fr-friends-modal-head">
              <div className="fr-friends-modal-title-row">
                <h2 className="fr-friends-modal-title" id="fr-all-friends-title">All Friends</h2>
                <button type="button" className="fr-modal-close" aria-label="Close all friends" onClick={() => setShowAllFriendsModal(false)}>
                  <X size={18} />
                </button>
              </div>
              <input
                type="text"
                className="fr-friends-modal-search"
                placeholder="Search friends..."
                value={friendSearchQuery}
                onChange={e => setFriendSearchQuery(e.target.value)}
                autoFocus
              />
            </div>
            
            <div className="fr-friends-modal-body" id="fr-modal-scroll-body">
              {activeLetters.length === 0 ? (
                <p className="fr-empty">No friends found.</p>
              ) : (
                activeLetters.map(letter => (
                  <div key={letter} className="fr-friends-modal-group" id={`fr-group-${letter}`}>
                    <h4 className="fr-friends-modal-letter">{letter}</h4>
                    <div className="fr-friend-list">
                      {letter === '★ Favourites' ? (
                        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                          <SortableContext items={groupedFriends[letter].map(f => f.id)} strategy={verticalListSortingStrategy}>
                            {groupedFriends[letter].map(f => <SortableFriendItem key={f.id} f={f} renderFriendCard={renderFriendCard} isCompact={true} />)}
                          </SortableContext>
                        </DndContext>
                      ) : (
                        groupedFriends[letter].map(f => renderFriendCard(f, true))
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="fr-az-scroller">
              {alphabet.map(letter => {
                const groupKey = letter === '★' ? '★ Favourites' : letter;
                const isActive = activeLetters.includes(groupKey);
                return (
                  <div 
                    key={letter} 
                    className={`fr-az-letter ${isActive ? 'active' : ''}`}
                    style={{ opacity: isActive ? 1 : 0.4, cursor: isActive ? 'pointer' : 'default', fontSize: letter === '★' ? 14 : undefined }}
                    onClick={() => {
                      if (isActive) {
                        const el = document.getElementById(`fr-group-${groupKey}`);
                        if (el) el.scrollIntoView({ behavior: 'smooth' });
                      }
                    }}
                  >
                    {letter}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Groups Modal ── */}
      {showAllGroupsModal && (
        <div className="fr-modal-backdrop" onClick={() => setShowAllGroupsModal(false)}>
          <div className="fr-friends-modal" ref={allGroupsDialogRef} {...dialogProps(null, { labelledBy: "fr-all-groups-title" })} onClick={e => e.stopPropagation()}>
            <div className="fr-friends-modal-head">
              <div className="fr-friends-modal-title-row">
                <h2 className="fr-friends-modal-title" id="fr-all-groups-title">All Groups</h2>
                <button type="button" className="fr-modal-close" aria-label="Close all groups" onClick={() => setShowAllGroupsModal(false)}>
                  <X size={18} />
                </button>
              </div>
              <input
                type="text"
                className="fr-friends-modal-search"
                placeholder="Search groups..."
                value={groupSearchQuery}
                onChange={e => setGroupSearchQuery(e.target.value)}
                autoFocus
              />
            </div>
            <div className="fr-friends-modal-body" id="fr-modal-scroll-body-groups">
              {activeGroupLetters.length === 0 ? (
                <p className="fr-empty">No groups found.</p>
              ) : (
                activeGroupLetters.map(letter => (
                  <div key={letter} className="fr-friends-modal-group" id={`fr-group-letter-${letter}`}>
                    <h4 className="fr-friends-modal-letter">{letter}</h4>
                    <div className="fr-group-list">
                      {groupedGroups[letter].map(g => renderGroupCard(g, true))}
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="fr-az-scroller">
              {alphabet.map(letter => {
                const isActive = activeGroupLetters.includes(letter);
                return (
                  <div 
                    key={letter} 
                    className={`fr-az-letter ${isActive ? 'active' : ''}`}
                    style={{ opacity: isActive ? 1 : 0.4, cursor: isActive ? 'pointer' : 'default' }}
                    onClick={() => {
                      if (isActive) {
                        const el = document.getElementById(`fr-group-letter-${letter}`);
                        if (el) el.scrollIntoView({ behavior: 'smooth' });
                      }
                    }}
                  >
                    {letter}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Student Directory Modal (find people) ── */}
      {showDirectory && (
        <div className="fr-modal-backdrop" onClick={() => setShowDirectory(false)}>
          <div className="fr-friends-modal" ref={directoryDialogRef} {...dialogProps(null, { labelledBy: "fr-directory-title" })} onClick={e => e.stopPropagation()}>
            <div className="fr-friends-modal-head">
              <div className="fr-friends-modal-title-row">
                <h2 className="fr-friends-modal-title" id="fr-directory-title">Find Students</h2>
                <button type="button" className="fr-modal-close" aria-label="Close find students" onClick={() => setShowDirectory(false)}>
                  <X size={18} />
                </button>
              </div>
              <input
                type="text"
                className="fr-friends-modal-search"
                placeholder="Search students..."
                value={dirSearch}
                onChange={e => setDirSearch(e.target.value)}
                autoFocus
              />
            </div>
            <div className="fr-friends-modal-body">
              {directory === null ? (
                <SkeletonText lines={4} />
              ) : (() => {
                const friendIds = new Set(friends.map(f => f.cloudId).filter(Boolean));
                const visible = directory.filter(p => p.name.toLowerCase().includes(dirSearch.toLowerCase()));
                if (!visible.length) return <p className="fr-empty">No students found.</p>;
                return (
                  <div className="fr-friend-list">
                    {visible.map(p => {
                      const isFriend = friendIds.has(p.user_id);
                      const isSent = requestedIds.has(p.user_id);
                      const [c1, c2] = avatarGradient(p.name);
                      return (
                        <div key={p.user_id} className="fr-friend-card fr-buddy compact" style={{ "--accent": c1 }}>
                          <div className="fr-friend-avatar" style={{ background: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)` }}>
                            {p.name[0]?.toUpperCase() || "?"}
                          </div>
                          <div className="fr-friend-info">
                            <span className="fr-friend-name">{p.name}</span>
                            <div className="fr-friend-meta-row">
                              <span className="fr-friend-meta">
                                {p.shared > 0 ? `${p.shared} shared course${p.shared !== 1 ? "s" : ""}` : "No shared courses"}
                              </span>
                            </div>
                          </div>
                          <div className="fr-friend-actions">
                            {isFriend ? (
                              <span className="fr-dir-state fr-dir-friends"><Check size={12} strokeWidth={3} /> Friends</span>
                            ) : isSent ? (
                              <span className="fr-dir-state fr-dir-sent">Sent</span>
                            ) : (
                              <button type="button" className="fr-btn fr-btn-primary" data-user-id={p.user_id} disabled={buddyRequest?.userId === userId} onClick={handleDirectoryAdd}>
                                <UserPlus size={13} /> Add
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ── Status Modal ── */}
      {showStatusModal && (
        <StatusModal current={myStatus} onSave={handleSaveStatus} onClose={() => setShowStatusModal(false)} />
      )}

      {/* ── Suggested Buddies Modal ── */}
      {showAllBuddiesModal && (
        <div className="fr-modal-backdrop" onClick={() => setShowAllBuddiesModal(false)}>
          <div className="fr-friends-modal" ref={allBuddiesDialogRef} {...dialogProps(null, { labelledBy: "fr-buddies-title" })} onClick={e => e.stopPropagation()}>
            <div className="fr-friends-modal-head">
              <div className="fr-friends-modal-title-row">
                <h2 className="fr-friends-modal-title" id="fr-buddies-title">Suggested Buddies</h2>
                <button type="button" className="fr-modal-close" aria-label="Close suggested buddies" onClick={() => setShowAllBuddiesModal(false)}>
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="fr-friends-modal-body" style={{ paddingRight: 24 }}>
              <div className="fr-friend-list">
                {buddyFilterControls}
                {suggestedBuddies.map(match => renderBuddyCard(match, true))}
                {!suggestedBuddies.length && <p className="fr-extra-help">No buddies match these filters. <button type="button" className="fr-text-button" onClick={resetBuddies}>Clear filters</button></p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Add people sheet ── */}
      {showConnectModal && (
        <div className="fr-modal-backdrop" onClick={() => setShowConnectModal(false)}>
          <div className="fr-connect-modal" ref={connectDialogRef} {...dialogProps(null, { labelledBy: "fr-connect-title" })} onClick={e => e.stopPropagation()}>
            <div className="fr-connect-head">
              <div>
                <span className="fr-eyebrow">Grow your circle</span>
                <h2 id="fr-connect-title">Add people</h2>
                <p>Find classmates, share your invite, or paste a friend&rsquo;s code.</p>
              </div>
              <button className="fr-modal-close" onClick={() => setShowConnectModal(false)} aria-label="Close add people">
                <X size={18} />
              </button>
            </div>

            <button className="fr-connect-directory" onClick={() => { setShowConnectModal(false); openDirectory(); }}>
              <span className="fr-connect-icon"><Search size={18} /></span>
              <span><strong>Find classmates</strong><small>Browse students and see shared courses</small></span>
              <ChevronRight size={18} />
            </button>

            <div className="fr-connect-grid">
              <div className="fr-connect-panel">
                <span className="fr-connect-label">Your invite</span>
                {isGenerating ? (
                  <p className="fr-share-empty">Generating secure share code...</p>
                ) : myCode ? (
                  <>
                    <div className="fr-code-display"><span className="fr-code-text">{myCodeDisplay}</span></div>
                    <div className="fr-share-actions">
                      <button className="fr-btn fr-btn-primary" onClick={copyCode}><Copy size={15} /> Copy code</button>
                      <button className="fr-btn fr-btn-secondary" onClick={copyLink}><Link2 size={15} /> Copy link</button>
                    </div>
                  </>
                ) : (
                  <p className="fr-share-empty">Complete your course setup first to share your schedule.</p>
                )}
              </div>
              <div className="fr-connect-panel">
                <span className="fr-connect-label">Have an invite?</span>
                <p className="fr-connect-help">Paste a code or invite link to add someone directly.</p>
                <div className="fr-add-row">
                  <input
                    className="fr-add-input"
                    type="text"
                    aria-label="Friend invite code or link"
                    placeholder="Paste code or invite link"
                    value={addCode}
                    onChange={e => { setAddCode(e.target.value); setAddError(""); }}
                    onKeyDown={e => e.key === "Enter" && handleAddFriend()}
                    autoFocus
                  />
                  <button className="fr-btn fr-btn-primary fr-btn-add" onClick={handleAddFriend} disabled={!addCode.trim() || isAdding}>
                    {isAdding ? "Adding…" : "Add"}
                  </button>
                </div>
                {addError && <p className="fr-add-error">{addError}</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Page Header ── */}
      <SnowCard snow={snow} on="social">
      <header className="fr-workspace-head">
        <div className="fr-workspace-copy">
          <span className="fr-eyebrow">Campus connections</span>
          <h1>Social</h1>
          <p>See timetable gaps, compare schedules, and keep your study circles moving.</p>
          <div className="fr-workspace-metrics" aria-label="Social summary">
            <span><strong>{friends.length}</strong> friends</span>
            <span><strong>{groups.length}</strong> groups</span>
            <span className="is-live"><i /> <strong>{freeNowFriends.length}</strong> without classes</span>
          </div>
        </div>
        <div className="fr-workspace-actions">
          <span className={`fr-share-hint-anchor${showShareHint ? " has-hint" : ""}`}>
            {showShareHint && (
              <span className="fr-share-cloud" role="note">
                <button type="button" className="fr-share-cloud-body" onClick={openConnect}>
                  <span className="fr-share-cloud-icon" aria-hidden="true"><Sparkles size={13} /></span>
                  <span className="fr-share-cloud-copy">
                    <strong>Your share code is in here</strong>
                    <small><code>{myCodeDisplay}</code> tap to copy &amp; invite</small>
                  </span>
                </button>
                <button type="button" className="fr-share-cloud-close" onClick={() => setDismissedHintOwner(userId)} aria-label="Dismiss share code tip">
                  <X size={13} />
                </button>
                <span className="fr-share-cloud-dot fr-share-cloud-dot-lg" aria-hidden="true" />
                <span className="fr-share-cloud-dot fr-share-cloud-dot-sm" aria-hidden="true" />
              </span>
            )}
            <button className="fr-btn fr-btn-primary fr-add-people-btn" onClick={openConnect}>
              <UserPlus size={16} /> Add people
            </button>
          </span>
          {statusEnabled && (
            <button
              className={`fr-btn fr-btn-secondary fr-btn-small fr-status-chip ${myStatus ? "has-status" : ""}`}
              onClick={() => setShowStatusModal(true)}
              title={myStatus ? `${myStatus.text} · till ${fmtStatusUntil(myStatus.until)}` : "Set a status your friends can see"}
            >
              {myStatus
                ? <><span className="fr-status-chip-emoji"><StatusIcon id={myStatus.id} size={14} /></span><span>{myStatus.text}</span></>
                : <><Smile size={14} /><span>Set status</span></>}
            </button>
          )}
          {friends.length > 0 && (
            <button
              className="fr-btn fr-btn-secondary fr-btn-small"
              onClick={() => handleRefreshFriend("all")}
              disabled={!!syncingFriendId}
              aria-label="Sync all friends"
            >
              <RefreshCw size={14} className={syncingFriendId ? "spin-icon" : ""} />
              <span>Sync all</span>
            </button>
          )}
        </div>
      </header>
      </SnowCard>

      <nav className="fr-view-tabs" aria-label="Social sections">
        {SOCIAL_VIEW_ITEMS.map(({ id, label }) => {
          const Icon = id === "overview" ? LayoutDashboard : id === "friends" ? UserPlus : Users;
          const count = id === "friends" ? friends.length : id === "groups" ? groups.length : null;
          return (
          <button
            key={id}
            type="button"
            className={socialView === id ? "is-active" : ""}
            aria-current={socialView === id ? "page" : undefined}
            onClick={() => setSocialView(id)}
          >
            <Icon size={15} /> {label}{typeof count === "number" && <span>{count}</span>}
          </button>
          );
        })}
      </nav>

      {statusEnabled && socialView === "overview" && <section className="fr-extra-section">
        <h3 className="fr-section-title">Available now · {availableNow.length}</h3>
        <p className="fr-extra-help">{availableNow.length ? "These friends marked themselves available." : "Nobody has marked themselves available. Check timetable gaps below."}</p>
        <div className="fr-study-strip">{availableNow.map(friend => <button type="button" key={friend.id} onClick={() => onCompare(friend)}>{friend.name}<small>Compare</small></button>)}</div>
      </section>}
      {meetupsEnabled && (socialView === "overview" || socialView === "friends") && studyIntents.length > 0 && <section className="fr-extra-section" aria-label="Study connection follow-ups">
        <div className="fr-extra-head"><div><span className="fr-card-kicker">Your study connections</span><h2>Plan after connecting</h2></div></div>
        {readyStudies.map(intent => <div key={intent.candidateId} className="fr-study-followup"><span><strong>You’re connected with {intent.friend.name}.</strong><small>Choose a time and review the invitation before sending.</small></span><button type="button" className="fr-btn fr-btn-primary fr-btn-small" disabled={!discoveryAvailability.loaded} onClick={() => {
          const fresh = buddySharedSlot({ candidate: { user_id: intent.candidateId, name: intent.friend.name, courses: intent.friend.courses }, userId, enrolled, allClasses, now: new Date(), commitments: discoveryAvailability.commitments });
          setGroupPlanDraft(studyDraft(fresh || { durationMin: 60, memberCloudIds: [intent.candidateId] }, friends, enrolled)); setSocialView("overview");
        }}>Plan study session</button><button type="button" className="fr-text-button" onClick={() => changeStudyIntent({ user_id: intent.candidateId, name: intent.name }, true)}>Dismiss</button></div>)}
        {studyIntents.filter(intent => !readyStudies.some(ready => ready.candidateId === intent.candidateId)).map(intent => <div key={intent.candidateId} className="fr-study-followup"><span>Waiting for {intent.name} to accept your connection. A study invitation has not been sent.</span><button type="button" className="fr-text-button" onClick={() => changeStudyIntent({ user_id: intent.candidateId, name: intent.name }, true)}>Dismiss</button></div>)}
        {!discoveryAvailability.loaded && <p className="fr-extra-help">{discoveryAvailability.error || "Loading your known plans before choosing a study time…"}<button type="button" className="fr-text-button" onClick={discoveryAvailability.refresh}>Retry availability</button></p>}
      </section>}

      {socialView === "overview" && <>
        {incomingRequests.length > 0 && (
          <section className="fr-overview-card fr-requests-card">
            <div className="fr-overview-card-head">
              <div><span className="fr-card-kicker">Your next actions</span><h2>People waiting to connect</h2></div>
              <span className="fr-count-badge">{incomingRequests.length}</span>
            </div>
            <div className="fr-request-list">{incomingRequests.map(item => <IncomingRequestItem key={item.id} item={item} onAccept={onAcceptFriend} onDecline={onDeclineFriend} variant="card" />)}</div>
          </section>
        )}
        <SocialActivity key={`${userId}:activity`} userId={userId} userName={userName} groups={groups} now={now} onOpenGroup={openActivityGroup} meetupsEnabled={meetupsEnabled} />
      </>}

      {/* ── Confirmed plans follow pending actions ── */}
      {socialView === "overview" && meetupsEnabled && (
        <MeetupsStrip
          onSplitDraft={onSplitDraft}
          confirmedOnly
          userId={userId}
          userName={userName}
          friends={friends}
          allClasses={allClasses}
          enrolled={enrolled}
          now={now}
          draft={planDraft || groupPlanDraft}
          onDraftConsumed={() => { setGroupPlanDraft(null); onPlanDraftConsumed?.(); }}
          showToast={showToast}
        />
      )}

      {socialView === "overview" && <>
        {meetupsEnabled && <SocialOverviewExtras key={`${userId}:suggestions`} userId={userId} enrolled={enrolled} friends={friends} groups={groups} allClasses={allClasses} now={now} presence={awayEnabled ? friendStatuses : {}} onPlan={setGroupPlanDraft} />}
      </>}
      {(socialView === "overview" || socialView === "friends") && <BuddyPreferences key={`${userId}:preferences`} userId={userId} preferences={buddyPreferences} enrolled={enrolled} onSaved={value => { if (setBuddyPreferences(value)) showToast("Study preferences saved"); }} />}
      {buddyPreferencesError && socialView === "friends" && <p className="fr-meetup-error" role="alert">{buddyPreferencesError}</p>}

      {socialView === "overview" && (
        <div className="fr-overview-grid fr-tab-pane">
          <section className="fr-overview-card fr-free-card">
            <div className="fr-overview-card-head">
              <div><span className="fr-card-kicker fr-live-kicker"><i /> Timetable gaps</span><h2>Friends without scheduled classes</h2></div>
              <div className="fr-free-tools">
                {friends.length >= 2 && onGroupCompare && (
                  <button
                    type="button"
                    className="fr-text-button fr-compare-all-subtle"
                    onClick={handleCompareAll}
                    title={`Compare availability across ${Math.min(friends.length, 6)} friends`}
                  >
                    <Users size={13} /> Compare All
                  </button>
                )}
                <button className="fr-text-button" onClick={() => { setFriendFilter("free"); setSocialView("friends"); }}>View all <ArrowRight size={13} /></button>
              </div>
            </div>
            {freeNowFriends.length > 0 ? (
              <div className="fr-people-preview">
                {freeNowFriends.slice(0, 3).map(friend => renderFriendCard(friend, true))}
              </div>
            ) : (
              <div className="fr-quiet-empty"><Coffee size={20} /><span>No friends are showing a timetable gap right now.</span></div>
            )}
          </section>

          <section className="fr-overview-card fr-circle-card">
            <div className="fr-overview-card-head">
              <div><span className="fr-card-kicker">Study circles</span><h2>Your groups</h2></div>
              <button className="fr-text-button" onClick={() => setSocialView("groups")}>View all <ArrowRight size={13} /></button>
            </div>
            {groups.length > 0 ? (
              <div className="fr-overview-groups">
                {orderedGroups.slice(0, 3).map(group => renderGroupCard(group, true))}
              </div>
            ) : (
              <div className="fr-quiet-empty"><Users size={20} /><span>Create a group to compare several schedules together.</span></div>
            )}
          </section>

          {onOpenLeave && (
            <button type="button" className="fr-overview-card fr-leave-card" onClick={onOpenLeave}>
              <span className="fr-leave-cta-icon"><CalendarOff size={19} /></span>
              <span><strong>Planning time away?</strong><small>Check what you&rsquo;ll miss before you go.</small></span>
              <ChevronRight size={18} />
            </button>
          )}
        </div>
      )}

      <div className="fr-layout">
      <div className="fr-left-col">

      {/* ── Groups ── */}
      {socialView === "groups" && (
      <section className="fr-groups-section fr-sec-groups">
        {joinPreview && <div className="fr-group-invite-box fr-group-join-preview">
          {joinPreview.invalid ? <p>{inviteError}</p> : <>
            <strong>Join {joinPreview.groupName}</strong>
            <p>Study circle by {joinPreview.ownerName}. The owner approves join requests.</p>
            {joinPreview.status === "new" && <button className="fr-btn fr-btn-primary fr-btn-small" disabled={inviteBusy} onClick={requestGroupJoin}>Request to join</button>}
            {joinPreview.status === "pending" && <p>Request pending approval</p>}
            {joinPreview.status === "approved" && <p>You are a member. Refresh to see the group if it is not listed yet.</p>}
            {joinPreview.status === "owner" && <p>This is your group.</p>}
            {joinPreview.status === "declined" && <button className="fr-btn fr-btn-primary fr-btn-small" disabled={inviteBusy} onClick={requestGroupJoin}>Request again</button>}
            {inviteError && <p role="alert">{inviteError}</p>}
          </>}
          <button className="fr-btn fr-btn-small" onClick={() => { setJoinPreview(null); onGroupInviteConsumed?.(); }}>Dismiss</button>
        </div>}
        <div className="fr-section-header">
          <h3 className="fr-section-title"><Users size={15} /> Groups</h3>
          <button className="fr-btn fr-btn-secondary fr-btn-small" style={{ borderRadius: 20 }} onClick={() => setShowNewGroup(s => !s)}>
            {showNewGroup ? <X size={13} /> : <Plus size={13} />}
            {showNewGroup ? "Cancel" : "New Group"}
          </button>
        </div>

        {showNewGroup && (
          <div className="fr-new-group">
            <input
              className="fr-add-input"
              type="text"
              placeholder="Group name (e.g., Finance Gang)"
              value={newGroupName}
              onChange={e => setNewGroupName(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleCreateGroup()}
              autoFocus
            />
            <button className="fr-btn fr-btn-primary fr-btn-add" onClick={handleCreateGroup} disabled={!newGroupName.trim()}>
              Create
            </button>
          </div>
        )}

        {groups.length === 0 && !showNewGroup ? (
          <EmptyState
            icon={Users}
            title="No groups yet"
            sub="Compare schedules with multiple friends at once."
            action={
              <button className="fr-btn fr-btn-primary fr-empty-cta" onClick={() => setShowNewGroup(true)}>
                <Plus size={14} /> Create your first group
              </button>
            }
          />
        ) : (
          <div className="fr-group-list">
            {activityError && <p className="fr-meetup-error" role="status">{activityError}</p>}
            {orderedGroups.map(group => renderGroupCard(group, false))}
          </div>
        )}

      </section>
      )}

      {/* ── Incoming Requests ── */}
      {socialView === "friends" && incomingRequests.length > 0 && (
        <div className="fr-incoming-requests">
          <div className="fr-incoming-label"><UserPlus size={12} /> Incoming Requests</div>
          {incomingRequests.map(item => (
            <div key={item.id} className="fr-incoming-row">
              <div className="fr-incoming-avatar">{(item.name || "?")[0].toUpperCase()}</div>
              <span className="fr-incoming-name">{item.name}</span>
              <div className="fr-incoming-actions">
                <button className="fr-incoming-btn fr-incoming-accept" onClick={e => { e.stopPropagation(); onAcceptFriend?.(item); }} title="Accept">
                  <Check size={12} strokeWidth={2.8} />
                </button>
                <button className="fr-incoming-btn fr-incoming-decline" onClick={e => { e.stopPropagation(); onDeclineFriend?.(item); }} title="Decline">
                  <X size={12} strokeWidth={2.8} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Saved Friends ── */}
      {socialView === "friends" && (
      <section className="fr-friends-section fr-sec-friends">
        <div className="fr-section-header">
          <h3 className="fr-section-title">
            Your friends
            {friends.length > 0 && <span style={{ fontSize: 11, background: "rgba(0,0,0,0.05)", padding: "2px 8px", borderRadius: 10, color: "var(--muted)", fontWeight: 600 }}>{friends.length}</span>}
          </h3>
          <div className="fr-section-actions">
            {friends.length >= 2 && onGroupCompare && (
              <button
                type="button"
                className="fr-btn fr-btn-secondary fr-btn-small fr-compare-all-btn"
                onClick={handleCompareAll}
                title={`Compare schedule availability across ${Math.min(friends.length, 6)} friends`}
              >
                <Users size={13} /> Compare All ({Math.min(friends.length, 6)})
              </button>
            )}
            <button className="fr-btn fr-btn-secondary fr-btn-small" onClick={openConnect}>
              <UserPlus size={14} /> Add people
            </button>
          </div>
        </div>
        {friends.length > 0 && (
          <div className="fr-friend-tools">
            <label className="fr-friend-search">
              <Search size={15} />
              <input value={workspaceSearch} onChange={e => setWorkspaceSearch(e.target.value)} placeholder="Search friends" aria-label="Search friends" />
            </label>
            <div className="fr-filter-row" aria-label="Filter friends">
              {[
                ["all", "All"], ["free", "No classes"], ["available", "Available to meet"], ["busy", "In class"], ["favourites", "Favourites"],
              ].map(([id, label]) => (
                <button key={id} type="button" aria-pressed={friendFilter === id} className={friendFilter === id ? "is-active" : ""} onClick={() => setFriendFilter(id)}>{label}</button>
              ))}
            </div>
          </div>
        )}
        {initialLoading && friends.length === 0 ? (
          <div className="fr-friend-list">
            <FriendSkeleton />
            <FriendSkeleton />
            <FriendSkeleton />
          </div>
        ) : friends.length === 0 ? (
          <div className="fr-empty-state">
            <Users size={40} strokeWidth={1.2} />
            <p>No friends added yet</p>
            <span>Find classmates or share your invite to start comparing schedules.</span>
            <button
              className="fr-btn fr-btn-primary fr-empty-cta"
              onClick={openDirectory}
            >
              <UserPlus size={14} /> Find classmates
            </button>
          </div>
        ) : filteredWorkspaceFriends.length === 0 ? (
          <div className="fr-quiet-empty fr-filter-empty"><Search size={20} /><span>No friends match this view.</span></div>
        ) : (
          <div className="fr-friend-list">
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={filteredWorkspaceFriends.filter(f => f.isFavourite).map(f => f.id)} strategy={verticalListSortingStrategy}>
                {filteredWorkspaceFriends.map(f =>
                  f.isFavourite 
                    ? <SortableFriendItem key={f.id} f={f} renderFriendCard={renderFriendCard} isCompact={false} />
                    : renderFriendCard(f, false)
                )}
              </SortableContext>
            </DndContext>
          </div>
        )}
        
      </section>
      )}

      </div>{/* /fr-left-col */}
      <div className="fr-right-col">

      {/* ── Suggested Study Buddies ── */}
      {socialView === "friends" && (
      <section className="fr-friends-section fr-sec-buddies fr-tab-pane" style={{ marginBottom: 24 }}>
        <div className="fr-section-header">
           <h3 className="fr-section-title">Suggested Study Buddies</h3>
           <label className="fr-optout-label">
             <input type="checkbox" checked={optOutMatchmaker} disabled={optOutBusyOwner === userId} onChange={toggleOptOut} />
             Opt Out
           </label>
        </div>
        {!optOutMatchmaker && buddyFilterControls}
        {discoveryError && <p className="fr-meetup-error" role="alert">{discoveryError}</p>}
        {!discoveryReady && !discoveryError && <p className="fr-extra-help">Loading your discovery settings…</p>}
        {!optOutMatchmaker && suggestedBuddies && suggestedBuddies.length > 0 && (
          <div className="fr-friend-list" style={{ marginTop: 12 }}>
            {suggestedBuddies.slice(0, 3).map(match => renderBuddyCard(match, false))}
          </div>
        )}
        
        {!optOutMatchmaker && suggestedBuddies && suggestedBuddies.length > 3 && (
          <button
            className="fr-btn fr-btn-secondary fr-show-all-btn"
            onClick={() => setShowAllBuddiesModal(true)}
          >
            Show all {suggestedBuddies.length} buddies
          </button>
        )}
        {optOutMatchmaker && (
           <div className="fr-empty-state" style={{ padding: "16px", minHeight: "auto", background: "rgba(0,0,0,0.02)" }}>
              <span style={{ fontSize: 13 }}>You are hidden from the matchmaker.</span>
           </div>
        )}
        {!optOutMatchmaker && discoveryReady && !discoveryError && !suggestedBuddiesRaw && <p className="fr-extra-help" role="status">Finding study matches…</p>}
        {!optOutMatchmaker && discoveryReady && !discoveryError && suggestedBuddiesRaw && !suggestedBuddies.length && (
           <div className="fr-empty-state" style={{ padding: "16px", minHeight: "auto", background: "rgba(0,0,0,0.02)" }}>
              <span>{filtering ? "No matches for these filters." : "No matches yet. Update your study preferences or find someone by name."}</span>
              <button type="button" className="fr-text-button" onClick={filtering ? resetBuddies : openDirectory}>{filtering ? "Clear filters" : "Find students"}</button>
           </div>
        )}

        {/* Manual group builder — works regardless of matchmaker results */}
        <button
          className="fr-btn fr-btn-secondary fr-manual-group-toggle"
          onClick={() => { setManualGroupOpen(o => !o); if (manualGroupOpen) setManualGroupId(null); }}
        >
          <Users size={14} />
          {manualGroupOpen ? "Close" : "Add friends to a group"}
          {manualGroupOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {manualGroupOpen && (
          <div className="fr-manual-group-panel">
            {/* Step 1: pick or create a group */}
            <div className="fr-mg-step">
              <span className="fr-mg-step-num">1</span>
              <span className="fr-mg-step-label">Pick a group</span>
            </div>
            {groups.filter(g => !g.isReceived).length > 0 && (
              <div className="fr-group-members">
                {groups.filter(g => !g.isReceived).map(g => (
                  <button
                    key={g.id}
                    className={`fr-member-chip ${manualGroupId === g.id ? "in" : ""}`}
                    onClick={() => setManualGroupId(manualGroupId === g.id ? null : g.id)}
                  >
                    <Users size={12} /> {g.name}
                    <span className="fr-mg-chip-count">{(g.memberIds || []).length}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="fr-new-group" style={{ marginTop: 8 }}>
              <input
                className="fr-add-input"
                type="text"
                placeholder={groups.filter(g => !g.isReceived).length ? "Or create a new group…" : "Name your group (e.g. Finance Gang)…"}
                value={manualNewName}
                onChange={e => setManualNewName(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleManualCreateGroup()}
              />
              <button className="fr-btn fr-btn-primary fr-btn-add" onClick={handleManualCreateGroup} disabled={!manualNewName.trim()}>
                Create
              </button>
            </div>

            {/* Step 2: members — only once a group is chosen */}
            {manualGroupId && (
              <>
                <div className="fr-mg-divider" />
                <div className="fr-mg-step">
                  <span className="fr-mg-step-num">2</span>
                  <span className="fr-mg-step-label">Tap friends to add or remove</span>
                </div>
                {friends.length > 0 && (
                  <div className="fr-group-members">
                    {friends.map(f => {
                      const grp = groups.find(g => g.id === manualGroupId);
                      const inGroup = (grp?.memberIds || []).includes(f.id);
                      return (
                        <button
                          key={f.id}
                          className={`fr-member-chip ${inGroup ? "in" : ""}`}
                          onClick={() => handleToggleFriendInGroup(manualGroupId, f.id)}
                        >
                          <span className="fr-member-initial">{f.name[0]}</span>
                          {f.name}
                          {inGroup && <Check size={12} strokeWidth={3} />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Add someone who isn't a friend yet */}
                <p className="fr-mg-hint">
                  {friends.length === 0
                    ? "No friends yet — paste an invite link to add your first:"
                    : "Missing someone? Paste their invite link:"}
                </p>
                <div className="fr-add-row" style={{ display: "flex", gap: 8 }}>
                  <input
                    className="fr-add-input"
                    type="text"
                    placeholder="Paste a friend's invite link…"
                    value={manualAddCode}
                    onChange={e => { setManualAddCode(e.target.value); setAddError(""); }}
                    onKeyDown={e => e.key === "Enter" && handleManualAddFriend()}
                    style={{ flex: 1, margin: 0 }}
                  />
                  <button
                    className="fr-btn fr-btn-primary fr-btn-add"
                    onClick={handleManualAddFriend}
                    disabled={!manualAddCode.trim() || isAdding}
                    style={{ margin: 0 }}
                  >
                    {isAdding ? "..." : "Add"}
                  </button>
                </div>
                {addError && manualAddCode && <p className="fr-add-error" style={{ margin: "6px 0 0" }}>{addError}</p>}

                <div className="fr-mg-footer">
                  <span className="fr-mg-count">
                    {(groups.find(g => g.id === manualGroupId)?.memberIds || []).length} member{(groups.find(g => g.id === manualGroupId)?.memberIds || []).length !== 1 ? "s" : ""}
                  </span>
                  {confirmDeleteId === manualGroupId ? (
                    <div className="fr-confirm-row">
                      <span className="fr-confirm-label">Delete group?</span>
                      <button
                        className="fr-btn fr-btn-danger fr-btn-small"
                        onClick={() => {
                          const id = manualGroupId;
                          setConfirmDeleteId(null);
                          setManualGroupId(null);
                          handleRemoveGroup(id);
                        }}
                      >
                        Yes
                      </button>
                      <button className="fr-btn fr-btn-small" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                    </div>
                  ) : (
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        className="fr-btn fr-btn-danger fr-btn-small"
                        onClick={() => setConfirmDeleteId(manualGroupId)}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                      <button
                        className="fr-btn fr-btn-primary fr-btn-small"
                        onClick={() => { setManualGroupOpen(false); setManualGroupId(null); showToast("Group updated", "success"); }}
                      >
                        <Check size={13} strokeWidth={2.8} /> Done
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </section>
      )}


      </div>{/* /fr-right-col */}
      </div>{/* /fr-layout */}
    </div>
  );
}
