// Inbox: feedback, reports and live status moderation.
// `admin` is the shared state and actions from useAdminWorkspace.
import { Trash2, Check, Search, AlertTriangle, X, Shield, ChevronRight, Clock3, Eye, ListFilter } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { LOAD_NOW } from './adminShared.js';
import { AdminModerationQueue, Avatar, FeedbackResponseTracking, FeedbackTriage } from './adminParts.jsx';
import { sendFeedbackReply } from './feedbackReply.js';

export function FeedbackTriageCard({ admin }) {
  const {
    adminRoster, allUsers, feedbackList, feedbackTriage, flags, isReadOnlyAdmin, replyVersion,
    saveFeedbackTriage, setActiveTab, setFlags, setSelectedUser, setWnDesc, setWnEmoji, setWnTitle,
    triageBusyId, triageUnavailable,
  } = admin;
  return (
    <FeedbackTriage client={supabase} replyVersion={replyVersion} feedback={feedbackList} users={allUsers} triage={feedbackTriage} roster={adminRoster} busyId={triageBusyId} onSave={saveFeedbackTriage} onInspect={setSelectedUser} readOnly={isReadOnlyAdmin} unavailable={triageUnavailable} tags={flags.feedbackTags || {}} onToggleTag={(id, tag) => { const current = flags.feedbackTags?.[id] || []; const next = current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag]; setFlags({ ...flags, feedbackTags: { ...(flags.feedbackTags || {}), [id]: next } }); }}
      onReply={async (item, student) => {
        if (isReadOnlyAdmin) return;
        const message = prompt(`Reply to ${student?.name || "user"} and notify via push:`)?.trim();
        if (!message) return;
        if (message.length > 2000) return alert("Please limit your reply to 2,000 characters.");
        const result = await sendFeedbackReply(admin, item, message);
        alert(result.text);
      }}
      onWhatsNew={item => { setWnTitle(item.message.slice(0, 58)); setWnDesc(item.message); setWnEmoji("✨"); setActiveTab("broadcast", "content"); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
  );
}

export function ResponseTrackingCard({ admin }) {
  const {
    allUsers, feedbackList, feedbackTriage, isReadOnlyAdmin, responseTrackingUnavailable,
    setFeedbackResponseTarget, triageBusyId, triageUnavailable,
  } = admin;
  return (
    <FeedbackResponseTracking feedback={feedbackList} users={allUsers} triage={feedbackTriage} busyId={triageBusyId} onSetTarget={setFeedbackResponseTarget} readOnly={isReadOnlyAdmin} unavailable={triageUnavailable || responseTrackingUnavailable} />
  );
}

export function ReportedContent({ admin }) {
  const { adminRoster, admin_id, myRole } = admin;
  return (
    ['superadmin','monitor','moderator'].includes(myRole) && <AdminModerationQueue userId={admin_id} role={myRole} roster={adminRoster} />
  );
}

export function StatusModeration({ admin }) {
  const {
    activeStatusUsers, clearUserStatus, moderationBusyId, moderationExpiringSoon, moderationMessage,
    moderationScope, moderationSearch, moderationSort, setModerationScope, setModerationSearch,
    setModerationSort, setSelectedUser, visibleStatusUsers,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-moderation moderation-workspace" style={{ gridColumn: "1 / -1" }}>
      <div className="moderation-hero">
        <div><span className="moderation-eyebrow"><Shield size={13} /> Student-facing content</span><h2>Live status moderation</h2><p>Review what is visible across student cards and remove inappropriate or outdated statuses.</p></div>
        <div className="moderation-live-pill"><i /> {activeStatusUsers.length} visible now</div>
      </div>
      <div className="moderation-summary-grid" role="group" aria-label="Filter statuses by urgency">
        <button type="button" className={moderationScope === "all" ? "active" : ""} onClick={() => setModerationScope("all")}><span>Active now</span><strong>{activeStatusUsers.length}</strong><small>all visible statuses</small><ChevronRight size={16} /></button>
        <button type="button" className={`${moderationExpiringSoon.length ? "is-watch" : ""} ${moderationScope === "soon" ? "active" : ""}`} onClick={() => setModerationScope("soon")}><span>Ending within 1h</span><strong>{moderationExpiringSoon.length}</strong><small>prioritise review</small><ChevronRight size={16} /></button>
        <button type="button" className={moderationScope === "later" ? "active" : ""} onClick={() => setModerationScope("later")}><span>Ending later</span><strong>{activeStatusUsers.length - moderationExpiringSoon.length}</strong><small>more than 1h left</small><ChevronRight size={16} /></button>
        <div><span>Latest expiry</span><strong>{activeStatusUsers.length ? new Date(Math.max(...activeStatusUsers.map(u => new Date(u.courses?._status?.until || 0).getTime()))).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "—"}</strong><small>furthest scheduled</small></div>
      </div>
      <div className="moderation-queue-head"><div><span>Review queue</span><strong>{visibleStatusUsers.length} status{visibleStatusUsers.length === 1 ? "" : "es"}</strong></div><small>Clearing is immediate and recorded in the audit trail.</small></div>
      <div className="admin-workspace-toolbar moderation-toolbar">
        <label className="admin-search-control"><Search size={15} /><input value={moderationSearch} onChange={e => setModerationSearch(e.target.value)} placeholder="Search student or status…" aria-label="Search active statuses" />{moderationSearch && <button type="button" onClick={() => setModerationSearch("")} aria-label="Clear moderation search"><X size={14} /></button>}</label>
        <label className="admin-select-control"><ListFilter size={15} /><select value={moderationSort} onChange={e => setModerationSort(e.target.value)} aria-label="Sort active statuses"><option value="expiry">Expires soonest</option><option value="recent">Expires latest</option><option value="name">Student name</option></select></label>
      </div>
      {moderationMessage && <div className={`admin-inline-notice moderation-notice ${moderationMessage.startsWith("Could not") ? "is-error" : ""}`}>{moderationMessage.startsWith("Could not") ? <AlertTriangle size={15} /> : <Check size={15} />}{moderationMessage}</div>}
      <div className="moderation-list">
        {visibleStatusUsers.length === 0 ? <div className="moderation-empty"><span>{activeStatusUsers.length ? <Search size={20} /> : <Shield size={20} />}</span><strong>{activeStatusUsers.length ? "No statuses match" : "Everything is clear"}</strong><p>{activeStatusUsers.length ? "Try another search or urgency filter." : "There are no student statuses requiring moderation right now."}</p>{activeStatusUsers.length && <button type="button" className="admin-btn outline" onClick={() => { setModerationSearch(""); setModerationScope("all"); }}>Clear filters</button>}</div> : visibleStatusUsers.map(u => {
          const status = u.courses._status;
          const expiresAt = new Date(status.until);
          const minutesLeft = Math.max(0, Math.ceil((expiresAt.getTime() - LOAD_NOW) / 60000));
          const expiresSoon = minutesLeft <= 60;
          return <article key={u.user_id} className={`moderation-row ${expiresSoon ? "is-expiring" : ""}`} role="button" tabIndex={0} onClick={() => setSelectedUser(u)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedUser(u); } }}>
            <div className="moderation-person"><Avatar name={u.name} email={u.email || u.user_id} /><span className={`moderation-urgency-dot ${expiresSoon ? "is-expiring" : ""}`} title={expiresSoon ? "Expires within one hour" : "Active"} /></div>
            <div className="moderation-status"><div className="moderation-identity"><strong>{u.name || "Unnamed student"}</strong><small>{u.email || u.user_id}</small></div><blockquote><span>{status.emoji || "💬"}</span>{status.text || "No status message"}</blockquote></div>
            <div className={`moderation-expiry ${expiresSoon ? "is-expiring" : ""}`}><Clock3 size={14} /><div><span>{expiresSoon ? `${minutesLeft} min left` : "Scheduled expiry"}</span><strong>{expiresAt.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</strong></div></div>
            <div className="moderation-actions"><button type="button" onClick={e => { e.stopPropagation(); setSelectedUser(u); }} className="admin-btn outline moderation-inspect"><Eye size={14} /> Inspect</button><button type="button" onClick={e => { e.stopPropagation(); clearUserStatus(u); }} disabled={moderationBusyId === u.user_id} className="admin-btn outline moderation-clear"><Trash2 size={14} /> {moderationBusyId === u.user_id ? "Clearing…" : "Remove status"}</button></div>
          </article>;
        })}
      </div>
    </section>
  );
}
