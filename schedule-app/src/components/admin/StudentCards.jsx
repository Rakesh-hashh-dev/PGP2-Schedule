// Students: the directory, support tools and the student windows.
// `admin` is the shared state and actions from useAdminWorkspace.
import { hasAdminCapability } from '../../lib/adminCapabilities.js';
import {
  Users, Trash2, Check, Search, RefreshCw, AlertTriangle, XCircle, VenetianMask, Ban, Database, X, BellRing, BarChart2,
  GraduationCap, Shield, Copy, Activity, ChevronRight, Clock3, Download, Filter, PawPrint, BookOpen, Zap,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { logAdminAction } from '../../lib/adminAudit.js';
import { setAdminRole, removeAdminRole, READ_ONLY_MESSAGE } from '../../lib/adminRoles.js';
import { dialogProps } from '../../hooks/useDialog.js';
import { LEGEND } from '../../data/schedule.js';
import { lookupOverride, cancellationVisibility } from '../../lib/overrides.js';
import { classEnd, classStart } from '../../lib/bulkChanges.js';
import { PETS, getPetByKey } from '../greetingPets.jsx';
import { SERVER_LEVEL_CAP } from '../../lib/pet.js';
import { resetSetup, withoutCourseKey } from '../../lib/adminProfiles.js';
import { FEATURE_FLAGS, LOAD_NOW, USERS_PER_PAGE, relativeUserActivity, userCourseCount, userSection } from './adminShared.js';
import { AdminModal, AdminStudentNotes, AdminStudentSupport, Avatar, SupportQueue } from './adminParts.jsx';

export function StudentsSummary({ admin }) {
  const { fetchDashboardData, pushSubscriberIds, setUserStatusFilter, statsLoading, userOpsStats } = admin;
  return (
    <section className="admin-users-overview admin-span-all admin-g-users">
      <div className="admin-users-overview-head">
        <div>
          <span className="admin-users-kicker"><Users size={14} /> User operations</span>
          <h2>Understand the cohort. Act on the exceptions.</h2>
          <p>One place to monitor adoption, find a student, and take a safe account action.</p>
        </div>
        <button type="button" className="admin-btn outline" onClick={fetchDashboardData} disabled={statsLoading}>
          <RefreshCw size={14} className={statsLoading ? "spin-icon" : ""} /> Refresh users
        </button>
      </div>
      <div className="admin-users-metrics">
        {[
          { id: "all", label: "Registered", value: userOpsStats.total, note: "Production profiles", tone: "violet", Icon: Users },
          { id: "active7", label: "Active in 7 days", value: userOpsStats.activeWeek, note: userOpsStats.total ? `${Math.round((userOpsStats.activeWeek / userOpsStats.total) * 100)}% of users` : "No users yet", tone: "green", Icon: Activity },
          { id: "setup", label: "Need setup", value: userOpsStats.needsSetup, note: "No courses selected", tone: "amber", Icon: GraduationCap },
          { id: "attention", label: "Need attention", value: userOpsStats.atRisk, note: `${userOpsStats.neverSeen} never active`, tone: "coral", Icon: AlertTriangle },
        ].map(({ id, label, value, note, tone, Icon }) => (
          <button type="button" className={`admin-users-metric is-${tone}`} key={id} onClick={() => { setUserStatusFilter(id); document.getElementById("admin-user-directory")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
            <span className="admin-users-metric-icon"><Icon size={17} /></span>
            <span><small>{label}</small><strong>{statsLoading ? "…" : value}</strong><em>{note}</em></span>
            <ChevronRight size={15} className="admin-users-metric-arrow" />
          </button>
        ))}
      </div>
      <div className="admin-users-attention">
        <span><BellRing size={14} /> Push reach <strong>{pushSubscriberIds.size}</strong></span>
        <button type="button" onClick={() => { setUserStatusFilter("never"); document.getElementById("admin-user-directory")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{userOpsStats.neverSeen} never active</button>
        <button type="button" onClick={() => { setUserStatusFilter("banned"); document.getElementById("admin-user-directory")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{userOpsStats.banned} banned</button>
        <span className="admin-users-attention-note">Metrics use the latest profile heartbeat and saved enrollment.</span>
      </div>
    </section>
  );
}

export function SupportQueueCard({ admin }) {
  const { allUsers, feedbackList, feedbackTriage, setSelectedUser } = admin;
  return (
    <SupportQueue users={allUsers} feedback={feedbackList} triage={feedbackTriage} onInspect={setSelectedUser} onFeedback={() => document.querySelector(".admin-users-feedback")?.scrollIntoView({ behavior: "smooth", block: "start" })} />
  );
}

export function OnboardingFunnel({ admin }) {
  const { funnel } = admin;
  return (
    <section className="admin-card admin-g-users admin-users-funnel" style={{ display: "flex", flexDirection: "column" }}>
      <h2><BarChart2 size={20} color="var(--green)" /> Onboarding Funnel</h2>
      <p className="admin-subtext">Where students drop off between signing up and staying active. Push count is device-based; the rest are user counts.</p>
      {(() => {
        const steps = [
          { label: "Signed up", n: funnel.signedUp, color: "var(--green)" },
          { label: "Picked a section", n: funnel.pickedSection, color: "var(--blue-text)" },
          { label: "Enabled push (devices)", n: funnel.pushDevices, color: "var(--live-text)" },
          { label: "Active this week", n: funnel.activeWeek, color: "var(--violet)" },
        ];
        const max = Math.max(funnel.signedUp, 1);
        return (
          <div className="funnel-list">
            {steps.map((s, i) => {
              const pct = Math.round((s.n / max) * 100);
              const prev = i > 0 ? steps[i - 1].n : null;
              const drop = prev != null && prev > 0 ? Math.round(((prev - s.n) / prev) * 100) : null;
              return (
                <div key={s.label}>
                  <div className="funnel-head">
                    <span className="funnel-label">{s.label}</span>
                    <span className="funnel-value"><b>{s.n}</b> <span>({pct}%{drop != null && drop > 0 ? `, −${drop}%` : ""})</span></span>
                  </div>
                  <div className="funnel-track">
                    <div className="funnel-fill" style={{ width: `${pct}%`, background: s.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}
    </section>
  );
}

export function EnrollmentStats({ admin }) {
  const { popularCourses } = admin;
  return (
    <section className="admin-card admin-g-users admin-users-enrollment">
      <h2><Database size={20} color="var(--violet)" /> Enrollment Stats</h2>
      <p className="admin-subtext">Top 5 most popular courses by enrollment.</p>
      <div className="funnel-list enroll-list">
         {popularCourses.length === 0 ? <div className="admin-empty">No data.</div> : 
            popularCourses.slice(0, 5).map(([code, count]) => {
               const max = popularCourses[0][1];
               const pct = Math.round((count / max) * 100);
               return (
                  <div key={code}>
                     <div className="funnel-head">
                        <span className="funnel-label" title={LEGEND?.[code]?.name || code}>{code}</span>
                        <span className="funnel-value"><span>{count} enrolled</span></span>
                     </div>
                     <div className="funnel-track">
                        <div className="funnel-fill" style={{ width: `${pct}%`, background: "var(--violet)" }}></div>
                     </div>
                  </div>
               )
            })
         }
      </div>
    </section>
  );
}

export function StudentDirectory({ admin }) {
  const {
    activeUsers, admin_id, allUsers, applyBulkSectionAssign, attendanceCoverage, attendanceRisk, bulkAssigning,
    bulkSectionTarget, exportCsv, exportUsersCSV, filteredUsers, flags, isReadOnlyAdmin, listedUsers,
    loadingUsers, pushSelectedUsers, pushSubscriberIds, removeWithUndo, resetRegistroForUsers, searchQuery,
    selectedUserIds, setBulkSectionTarget, setFlags, setSearchQuery, setSelectedUser, setSelectedUserIds,
    setUserCourseFilter, setUserPage, setUserSectionFilter, setUserSort, setUserStatusFilter, startImpersonation,
    userCourseFilter, userLimit, userOpsStats, userPageKey, userSectionFilter, userSort, userStatusFilter,
  } = admin;
  return (
    <section id="admin-user-directory" className="admin-card admin-directory-card admin-span-all admin-g-users admin-users-directory">
      <header className="admin-users-directory-head">
        <div>
          <span className="admin-users-kicker"><Search size={13} /> Directory</span>
          <h2>User Directory</h2>
          <p>Search by name, email, or ID. Filters can be combined.</p>
        </div>
        <button className="admin-btn outline" onClick={() => exportCsv(
          "termflow-users-filtered.csv",
          ["User ID", "Name", "Email", "Section", "Courses", "Last active", "Push", "Banned"],
          filteredUsers.map(u => [u.user_id, u.name || "", u.email || "", userSection(u), Object.keys(u.courses || {}).filter(c => !c.startsWith("_")).join(";"), u.last_seen_at || "", pushSubscriberIds.has(u.user_id) ? "Yes" : "No", flags.bannedUsers?.includes(u.user_id) ? "Yes" : "No"]),
        )} disabled={filteredUsers.length === 0}><Download size={14} /> Export {filteredUsers.length}</button>
      </header>
    
      <div className="admin-users-toolbar">
        <label className="admin-users-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Search name, email, or user ID" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
          {searchQuery && <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear search"><X size={14} /></button>}
        </label>
        <label className="admin-users-select"><Filter size={14} /><span>Section</span><select value={userSectionFilter} onChange={e => setUserSectionFilter(e.target.value)}><option value="All">All</option><option value="A">A</option><option value="B">B</option></select></label>
        <label className="admin-users-select"><BookOpen size={14} /><span>Course</span><select value={userCourseFilter} onChange={e => setUserCourseFilter(e.target.value)}><option value="">All</option>{[...new Set([...Object.keys(LEGEND || {}), ...attendanceRisk.map(row => row.code), ...(attendanceCoverage || []).map(row => row.code)])].map(code => <option key={code} value={code}>{code}</option>)}</select></label>
        <label className="admin-users-select"><Clock3 size={14} /><span>Sort</span><select value={userSort} onChange={e => setUserSort(e.target.value)}><option value="recent">Recently active</option><option value="oldest">Least recently active</option><option value="name">Name A–Z</option><option value="courses">Most courses</option></select></label>
        <button type="button" className="admin-btn outline" onClick={() => exportUsersCSV(allUsers)} disabled={!allUsers.length} title="Export all registered users as CSV">
          <Download size={14} /> Export CSV
        </button>
      </div>
    
      <div className="admin-users-segments" role="group" aria-label="Filter users by status">
        {[
          ["all", "All", userOpsStats.total], ["today", "Active today", activeUsers], ["active7", "Active 7d", userOpsStats.activeWeek],
          ["inactive7", "Inactive 7d+", Math.max(0, userOpsStats.atRisk - userOpsStats.neverSeen)], ["never", "Never active", userOpsStats.neverSeen],
          ["setup", "Needs setup", userOpsStats.needsSetup], ["push", "Push enabled", pushSubscriberIds.size], ["banned", "Banned", userOpsStats.banned],
        ].map(([id, label, count]) => <button type="button" className={userStatusFilter === id ? "is-active" : ""} aria-pressed={userStatusFilter === id} onClick={() => setUserStatusFilter(id)} key={id}>{label}<span>{count}</span></button>)}
      </div>
    
      {/* Bulk section assignment tool */}
      <section className="admin-card admin-g-users admin-users-section-assign">
        <div className="admin-card-head">
          <h3>Bulk section assignment</h3>
        </div>
        <p className="admin-subtext">Move multiple students between sections. Select students from the directory below, choose target section, and apply.</p>
        <div className="admin-field-row" style={{ alignItems: "center", gap: 10 }}>
          <span className="admin-subtext" style={{ fontWeight: 600 }}>{selectedUserIds.size} selected</span>
          <select className="admin-input" style={{ maxWidth: 180 }} value={bulkSectionTarget} onChange={e => setBulkSectionTarget(e.target.value)}>
            <option value="">Move to section…</option>
            <option value="A">Section A</option>
            <option value="B">Section B</option>
          </select>
          <button
            className="admin-btn primary"
            disabled={!selectedUserIds.size || !bulkSectionTarget || bulkAssigning || isReadOnlyAdmin}
            onClick={applyBulkSectionAssign}
          >
            {bulkAssigning ? "Applying…" : `Apply to ${selectedUserIds.size} student${selectedUserIds.size !== 1 ? "s" : ""}`}
          </button>
        </div>
      </section>
    
      <div className="admin-users-results-bar">
        <label>
          <input type="checkbox" aria-label="Select all filtered users" checked={filteredUsers.length > 0 && filteredUsers.every(u => selectedUserIds.has(u.user_id))} onChange={e => {
            const next = new Set(selectedUserIds);
            filteredUsers.forEach(u => e.target.checked ? next.add(u.user_id) : next.delete(u.user_id));
            setSelectedUserIds(next);
          }} />
          <span>Select all {filteredUsers.length}</span>
        </label>
        <span><strong>{filteredUsers.length}</strong> of {allUsers.length} users</span>
      </div>
    
      {selectedUserIds.size > 0 && (
         <div className="admin-users-bulkbar">
            <span><Check size={14} /> {selectedUserIds.size} selected</span>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
               <select
                 className="admin-input"
                 style={{ maxWidth: 130, height: 28, fontSize: 11, padding: "2px 6px" }}
                 value={bulkSectionTarget}
                 onChange={e => setBulkSectionTarget(e.target.value)}
               >
                 <option value="">Move section…</option>
                 <option value="A">Section A</option>
                 <option value="B">Section B</option>
               </select>
               {bulkSectionTarget && (
                 <button
                   className="admin-btn primary"
                   style={{ height: 28, fontSize: 11, padding: "0 8px" }}
                   onClick={applyBulkSectionAssign}
                   disabled={bulkAssigning || isReadOnlyAdmin}
                 >
                   {bulkAssigning ? "…" : "Apply"}
                 </button>
               )}
    
               <button className="admin-btn danger" disabled={isReadOnlyAdmin} onClick={() => {
                  if (!confirm(`Ban ${selectedUserIds.size} selected user${selectedUserIds.size > 1 ? "s" : ""}? Takes effect on next Deploy.`)) return;
                  const next = [...(flags.bannedUsers || [])];
                  selectedUserIds.forEach(id => { if(!next.includes(id)) next.push(id) });
                  setFlags({...flags, bannedUsers: next});
                  setSelectedUserIds(new Set());
               }}><Ban size={13} /> Ban</button>
               
               <button className="admin-btn outline" disabled={isReadOnlyAdmin} onClick={() => {
                  let next = [...(flags.bannedUsers || [])];
                  selectedUserIds.forEach(id => { next = next.filter(b => b !== id) });
                  setFlags({...flags, bannedUsers: next});
                  setSelectedUserIds(new Set());
               }}>Unban</button>
    
               <button className="admin-btn outline" onClick={pushSelectedUsers} disabled={isReadOnlyAdmin}><BellRing size={12} /> Push</button>
               <button className="admin-btn outline" onClick={() => resetRegistroForUsers([...selectedUserIds])} disabled={bulkAssigning || isReadOnlyAdmin}><RefreshCw size={12} /> Reset Registro</button>
    
               <button className="admin-btn outline" onClick={() => setSelectedUserIds(new Set())}>Clear</button>
            </div>
         </div>
      )}
    
      <div className="admin-users-table" role="table" aria-label="Users">
        <div className="admin-users-table-head" role="row">
          <span>User</span><span>Status</span><span>Enrollment</span><span>Push</span><span>Actions</span>
        </div>
        {loadingUsers ? (
          <div className="admin-loading">Loading users...</div>
        ) : filteredUsers.length === 0 ? (
          <div className="admin-empty">No users found.</div>
        ) : (
          listedUsers.map(u => {
            const banned = flags.bannedUsers?.includes(u.user_id);
            const pushEnabled = pushSubscriberIds.has(u.user_id);
            const courseCount = userCourseCount(u);
            const seenAge = u.last_seen_at ? LOAD_NOW - new Date(u.last_seen_at).getTime() : Infinity;
            const activityTone = !u.last_seen_at ? "never" : seenAge <= 86400000 ? "today" : seenAge <= 7 * 86400000 ? "week" : "inactive";
            return (
            <div key={u.user_id} className={`admin-users-table-row${selectedUserIds.has(u.user_id) ? " is-selected" : ""}`} role="row">
              <div className="admin-users-person" role="cell">
                <input
                   type="checkbox" 
                   aria-label={`Select ${u.name || "user"}`}
                   checked={selectedUserIds.has(u.user_id)}
                   onChange={e => {
                      const next = new Set(selectedUserIds);
                      if(e.target.checked) next.add(u.user_id);
                      else next.delete(u.user_id);
                      setSelectedUserIds(next);
                   }}
                />
                <Avatar name={u.name} email={u.user_id} />
                <button type="button" className="admin-users-person-copy" onClick={() => setSelectedUser(u)} title="Open user details">
                  <strong>{u.name || "Student"}{banned && <span className="admin-users-banned">Banned</span>}</strong>
                  <span>{u.email || u.user_id}</span>
                </button>
              </div>
              <div className="admin-users-activity" role="cell"><span className={`is-${activityTone}`} /> <div><strong>{relativeUserActivity(u.last_seen_at)}</strong><small>{u.last_seen_at ? `${new Date(u.last_seen_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST` : "No heartbeat recorded"}</small></div></div>
              <div className="admin-users-enrollment-cell" role="cell"><strong>{userSection(u) === "—" ? "No section" : `Section ${userSection(u)}`}</strong><span>{courseCount} course{courseCount === 1 ? "" : "s"}</span></div>
              <div className="admin-users-push-cell" role="cell"><span className={pushEnabled ? "is-on" : ""}><BellRing size={12} /> {pushEnabled ? "Enabled" : "Off"}</span></div>
              <div className="admin-users-row-actions" role="cell">
                <button onClick={() => setSelectedUser(u)} className="admin-btn-icon" title="Open user details" aria-label={`Open ${u.name || "user"} details`}><ChevronRight size={18} /></button>
                <button onClick={() => startImpersonation(u)} className="admin-btn-icon" title="Impersonate user" aria-label={`Impersonate ${u.name || "user"}`}>
                  <VenetianMask size={18} />
                </button>
                <button disabled={isReadOnlyAdmin} onClick={() => {
                   const prevBanned = flags.bannedUsers || [];
                   const isBanned = prevBanned.includes(u.user_id);
                   const next = isBanned ? prevBanned.filter(id => id !== u.user_id) : [...prevBanned, u.user_id];
                   setFlags({...flags, bannedUsers: next});
                   logAdminAction(admin_id, isBanned ? "unban_user" : "ban_user", { target_user: u.user_id });
                   removeWithUndo(`${isBanned ? "Unbanned" : "Banned"} ${u.name || "user"} (Deploy to apply)`, () => setFlags(f => ({ ...f, bannedUsers: prevBanned })));
                }} className={`admin-btn-icon${banned ? " is-danger" : ""}`} title={banned ? "Unban user" : "Ban user"} aria-label={`${banned ? "Unban" : "Ban"} ${u.name || "user"}`}>
                  <Ban size={18} />
                </button>
              </div>
            </div>
          )})
        )}
      </div>
      {!loadingUsers && filteredUsers.length > USERS_PER_PAGE && (
        <div className="admin-users-more">
          <span role="status">Showing {listedUsers.length} of {filteredUsers.length}</span>
          {listedUsers.length < filteredUsers.length && <div>
            <button type="button" className="admin-btn outline" onClick={() => setUserPage({ key: userPageKey, limit: userLimit + USERS_PER_PAGE })}>Show {Math.min(USERS_PER_PAGE, filteredUsers.length - listedUsers.length)} more</button>
            <button type="button" className="admin-btn outline" onClick={() => setUserPage({ key: userPageKey, limit: filteredUsers.length })}>Show all</button>
          </div>}
        </div>
      )}
    </section>
  );
}

export function InactiveStudents({ admin }) {
  const {
    allUsers, inactiveDays, inactiveUsers, reEngageMsg, reEngaging, sendReEngagement, setInactiveDays,
    setSelectedUser,
  } = admin;
  return (
    <section className="admin-card admin-g-users admin-users-inactive">
      <h2><Users size={20} color="var(--muted)" /> Inactive Users</h2>
      <p className="admin-subtext">Students not seen recently. Click a name for details, or send a gentle re-engagement push to the whole list.</p>
      <div className="admin-field-row admin-inline-form inactive-form">
        <div className="admin-field">
          <label>Inactive for at least (days)</label>
          <input aria-label="Inactive for at least (days)" type="number" min={1} max={120} className="admin-input" value={inactiveDays} onChange={e => setInactiveDays(Math.max(1, Number(e.target.value) || 1))} />
        </div>
        <button className="admin-btn primary admin-inline-form-btn" onClick={sendReEngagement} disabled={reEngaging}>
          <BellRing size={14} /> {reEngaging ? "Sending…" : `Nudge ${inactiveUsers.length}`}
        </button>
      </div>
      {reEngageMsg && <div className="inactive-msg" style={{ color: reEngageMsg.startsWith("Queued") ? "var(--live)" : "var(--danger)" }}>{reEngageMsg}</div>}
    
      <div className="nudge-preview-panel">
        <div className="system-subhead">
          <span className="system-kicker">Preview recipients</span>
          <small>{inactiveUsers.length} of {allUsers.length} users</small>
        </div>
        <div className="nudge-preview-list">
          {inactiveUsers.slice(0, 8).map(u => (
            <div key={u.user_id} className="nudge-preview-row">
              <Avatar name={u.name || u.user_id} email={u.email} size={24} />
              <span className="nudge-user-name">{u.name || u.email || u.user_id}</span>
              <small className="nudge-user-seen">{u.last_seen_at ? `Last seen ${new Date(u.last_seen_at).toLocaleDateString("en-IN")}` : "Never"}</small>
            </div>
          ))}
          {inactiveUsers.length > 8 && <small className="admin-subtext">+{inactiveUsers.length - 8} more students</small>}
        </div>
      </div>
      <div className="inactive-count"><b>{inactiveUsers.length}</b> of {allUsers.length} users inactive {inactiveDays}+ days</div>
      <div className="inactive-list">
        {inactiveUsers.slice(0, 50).map(u => (
          <button type="button" key={u.user_id} onClick={() => setSelectedUser(u)} className="inactive-row">
            <span className="inactive-name">{u.name || "Student"}</span>
            <span className="inactive-seen">{u.last_seen_at ? new Date(u.last_seen_at).toLocaleDateString() : "never seen"}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function ShareCodes({ admin }) {
  const { allUsers, friendPingsCount, shareCodes } = admin;
  return (
    <section className="admin-card admin-g-users admin-users-social">
      <h2><Users size={20} color="var(--green)" /> Social Hygiene</h2>
      <div className="social-stat">
         <span className="social-stat-label">Pending Friend Pings</span>
         <span className="social-stat-value">{friendPingsCount}</span>
      </div>
    
      <h3 className="social-subhead">Active Share Codes</h3>
      <div className="social-code-list">
         {shareCodes.length === 0 ? <div className="admin-empty">No active share codes.</div> : 
            [...shareCodes].sort((a, b) => {
               const nameA = allUsers.find(u => u.user_id === a.user_id)?.name;
               const nameB = allUsers.find(u => u.user_id === b.user_id)?.name;
               if (nameA && !nameB) return -1;
               if (!nameA && nameB) return 1;
               return 0;
            }).map(sc => {
               const owner = allUsers.find(u => u.user_id === sc.user_id);
               return (
                  <div key={sc.code} className="social-code-row">
                     <span className="social-code">{sc.code}</span>
                     <span className="social-code-owner">{owner?.name ? owner.name : sc.user_id}</span>
                  </div>
               )
            })
         }
      </div>
    </section>
  );
}

export function StudentWindow({ admin }) {
  const {
    adminRoster, admin_id, auditLogs, bulkAssigning, canManageRoles, editStudentProfiles, flags, isReadOnlyAdmin,
    liveSchedule, myRole, noteDirtyRef, openNotificationDiagnostics, petLevelBusy, petLevelDraft,
    petLevelMessage, petState, petUnlockDraft, petXpDraft, pushSubscriberIds, pushToUserIds, refreshAdminRoles,
    resetRegistroForUsers, scheduleToday, selectedUser, setActiveTab, setPetLevelBusy, setPetLevelDraft,
    setPetLevelMessage, setPetStateNonce, setPetUnlockDraft, setPetXpDraft, setSelectedUser, setViewAsUser,
    typedConfirm,
  } = admin;
  return (
    selectedUser && (
      <AdminModal title="User profile" subtitle="Account context, access, and recent admin activity." onClose={() => setSelectedUser(null)} width={720}>
        <div className="admin-user-xray">
          <section className="admin-user-xray-hero">
            <Avatar name={selectedUser.name} email={selectedUser.email || selectedUser.user_id} />
            <div>
              <div className="admin-user-xray-name"><h2>{selectedUser.name || "Student"}</h2>{flags.bannedUsers?.includes(selectedUser.user_id) && <span>Banned</span>}</div>
              <p>{selectedUser.email || "No email stored"}</p>
              <div className="admin-user-xray-id"><code>{selectedUser.user_id}</code><button type="button" onClick={() => navigator.clipboard?.writeText(selectedUser.user_id)} title="Copy user ID"><Copy size={13} /></button></div>
            </div>
          </section>
    
          <section className="admin-user-xray-metrics">
            <div><span>Last seen</span><strong>{relativeUserActivity(selectedUser.last_seen_at)}</strong><small>{selectedUser.last_seen_at ? `${new Date(selectedUser.last_seen_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata" })} IST` : "No heartbeat"}</small></div>
            <div><span>Enrollment</span><strong>{userSection(selectedUser) === "—" ? "No section" : `Section ${userSection(selectedUser)}`}</strong><small>{userCourseCount(selectedUser)} courses selected</small></div>
            <div><span>Push</span><strong className={pushSubscriberIds.has(selectedUser.user_id) ? "is-live" : ""}>{pushSubscriberIds.has(selectedUser.user_id) ? "Enabled" : "Off"}</strong><small>Notification access</small></div>
            <div><span>Profile updated</span><strong>{selectedUser.updated_at ? new Date(selectedUser.updated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "Unknown"}</strong><small>Latest profile save</small></div>
          </section>
    
          <div className="admin-user-xray-grid">
            <section className="admin-user-xray-section">
              <h3>Access role</h3>
              <p>Applies immediately — role changes no longer wait for a config deploy.</p>
              <select className="admin-input" disabled={!canManageRoles} aria-label="Access role" value={adminRoster.find(r => r.user_id === selectedUser.user_id)?.role || "user"} onChange={async e => {
                  const role = e.target.value;
                  try {
                    if (role === "user") await removeAdminRole(selectedUser.user_id);
                    else await setAdminRole(selectedUser.user_id, role);
                    await refreshAdminRoles();
                  } catch (err) {
                    alert(`Could not change role: ${err.message}`);
                  }
               }}>
                  <option value="user">Standard User</option>
                  <option value="monitor">Monitor (Read-only Admin)</option>
                  <option value="superadmin">Superadmin</option>
                  <option value="schedule_editor">Schedule Editor</option>
                  <option value="communications_editor">Communications Editor</option>
                  <option value="moderator">Moderator</option>
              </select>
            </section>
            <section className="admin-user-xray-section">
              <h3>Enrolled courses</h3>
              <p>The saved course keys currently shaping this user&apos;s schedule.</p>
              <div className="admin-user-xray-courses">
                {userCourseCount(selectedUser) ? Object.keys(selectedUser.courses || {}).filter(c => !c.startsWith("_")).map(c => <span key={c}>{c}</span>) : <em>No courses selected.</em>}
              </div>
              {(() => {
                const userCourses = selectedUser.courses || {};
                const baseCodes = new Set(Object.keys(userCourses).filter(k => !k.startsWith("_")));
                const todayClasses = liveSchedule
                  .filter(c => c.date === scheduleToday && c.type !== "break")
                  .filter(c => !c.code || baseCodes.has(c.code))
                  .filter(c => {
                    const sec = userCourses[c.code];
                    return !sec || !c.section || c.section === "All" || c.section === "Single" || c.section === sec;
                  })
                  .slice(0, 6);
                return (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                    <strong style={{ fontSize: 11, textTransform: "uppercase", color: "var(--muted)", display: "block", marginBottom: 6 }}>
                      Today ({scheduleToday}) · {todayClasses.length} class{todayClasses.length === 1 ? "" : "es"}
                    </strong>
                    {todayClasses.length === 0 ? (
                      <small className="admin-subtext">No classes scheduled today for this student.</small>
                    ) : (
                      <div style={{ display: "grid", gap: 4 }}>
                        {todayClasses.map((c, idx) => (
                          <div key={idx} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "4px 8px", borderRadius: 6, background: "var(--bg)", border: "1px solid var(--border)" }}>
                            <span><b>{c.code}</b>{c.section ? ` (${c.section})` : ""}{c.room ? ` · ${c.room}` : ""}</span>
                            <span style={{ color: "var(--muted)" }}>{classStart(c)}–{classEnd(c)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          </div>
    
          {hasAdminCapability(myRole,'support.read') && <AdminStudentSupport key={`support:${selectedUser.user_id}`} userId={selectedUser.user_id} role={myRole} onNavigate={(area,id) => { setSelectedUser(null); if(area==='diagnostics') { openNotificationDiagnostics(id); } else { setActiveTab('users', 'feedback'); requestAnimationFrame(()=>document.querySelector('[aria-label="Feedback triage"]')?.scrollIntoView({behavior:'smooth'})); } }} />}
          {hasAdminCapability(myRole, 'notes.read') && <AdminStudentNotes key={`notes:${selectedUser.user_id}`} userId={selectedUser.user_id} readOnly={!hasAdminCapability(myRole, 'notes.write')} onDirtyChange={dirty=>{noteDirtyRef.current=dirty;}} />}
    
          <fieldset className="admin-readonly-group" disabled={!hasAdminCapability(myRole, 'system.publish')}>
          <section className="admin-user-xray-section">
            <h3><PawPrint size={15} /> Companion XP &amp; level</h3>
            <p>
              Adjustments are stored separately from earned XP, so a student&rsquo;s
              classes, deadlines and streaks are never deleted &mdash; a reduction can be
              undone by adding the same amount back. Total XP floors at zero.
            </p>
    
            {/* Live state. Without this the buttons below were fire-and-forget:
                no way to see whether a grant landed, or that a reduction is
                already in place. */}
            {!petState ? (
              <p className="admin-subtext" style={{ margin: "0 0 12px" }}>No companion record for this student yet.</p>
            ) : (
              <div className="admin-field" style={{ margin: "0 0 14px", padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 10 }}>
                {petState.pet_key ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span className="dg-pet" data-pet={petState.pet_key} data-motion="off" aria-hidden="true" style={{ width: 34, height: 34, flex: "none" }}>
                      {(() => { const P = getPetByKey(petState.pet_key).Svg; return <P />; })()}
                    </span>
                    <div>
                      <strong>{petState.name || getPetByKey(petState.pet_key).label}</strong>
                      <span className="admin-subtext"> &middot; Level {petState.level}</span>
                      <div className="admin-subtext">
                        {petState.earned_xp} earned
                        {petState.granted_xp !== 0 && (
                          <> {petState.granted_xp > 0 ? "+" : "−"}{Math.abs(petState.granted_xp)} adjustment</>
                        )}
                        {" = "}<strong>{petState.total_xp} XP</strong>
                      </div>
                      <div className="admin-subtext">
                        Adopted {petState.adopted_at || "—"}
                        {petState.companion_enabled === false && <> &middot; <strong style={{ color: "var(--danger)" }}>companion switched off</strong></>}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="admin-subtext" style={{ margin: 0 }}>
                    Not adopted{petState.earned_xp > 0 ? ` — but ${petState.earned_xp} XP is banked and will apply the moment they adopt.` : "."}
                  </p>
                )}
              </div>
            )}
    
            <div className="admin-field-row" style={{ alignItems: "flex-end", maxWidth: 420 }}>
              <label className="admin-field" style={{ flex: "1 1 110px", margin: 0 }}>
                <span>XP amount</span>
                <input
                  className="admin-input"
                  type="number"
                  min="1"
                  step="10"
                  value={petXpDraft}
                  disabled={petLevelBusy}
                  onChange={e => setPetXpDraft(Math.max(1, Number(e.target.value) || 0))}
                />
              </label>
              {[["Add XP", 1], ["Remove XP", -1]].map(([label, sign]) => (
                <button
                  key={label}
                  type="button"
                  className="admin-btn outline"
                  disabled={petLevelBusy || petXpDraft < 1}
                  onClick={async () => {
                    const delta = sign * petXpDraft;
                    const who = selectedUser.name || "this student";
                    if (!confirm(`${sign > 0 ? "Add" : "Remove"} ${petXpDraft} XP ${sign > 0 ? "to" : "from"} ${who}? Earned history is kept either way.`)) return;
                    setPetLevelBusy(true); setPetLevelMessage("");
                    const { data, error } = await supabase.rpc("admin_adjust_pet_xp", {
                      p_user_id: selectedUser.user_id,
                      p_delta: delta,
                    });
                    setPetLevelBusy(false);
                    if (error) { setPetLevelMessage(`Could not update companion: ${error.message}`); return; }
                    const result = Array.isArray(data) ? data[0] : data;
                    setPetLevelMessage(`Companion is now Level ${result?.level} (${result?.total_xp} XP).`);
                    await logAdminAction(admin_id, "adjust_pet_xp", {
                      target_user: selectedUser.user_id,
                      delta,
                      resulting_level: result?.level,
                      resulting_xp: result?.total_xp,
                    });
                  }}
                >
                  {petLevelBusy ? "Working…" : label}
                </button>
              ))}
            </div>
    
            <div className="admin-field-row" style={{ alignItems: "flex-end", maxWidth: 420, marginTop: 10 }}>
              <label className="admin-field" style={{ flex: "1 1 110px", margin: 0 }}>
                <span>Target level</span>
                <select
                  className="admin-input"
                  value={petLevelDraft}
                  disabled={petLevelBusy}
                  onChange={e => setPetLevelDraft(Number(e.target.value))}
                >
                  {/* SERVER_LEVEL_CAP: the highest level the grant RPCs and pet_state check accept. */}
                  {Array.from({ length: SERVER_LEVEL_CAP }, (_, index) => index + 1).map(level => <option key={level} value={level}>Level {level}</option>)}
                </select>
              </label>
              <button
                type="button"
                className="admin-btn outline"
                disabled={petLevelBusy}
                onClick={async () => {
                  if (!confirm(`Grant ${selectedUser.name || "this student"} at least Level ${petLevelDraft}? Earned progress will not be removed.`)) return;
                  setPetLevelBusy(true); setPetLevelMessage("");
                  const { data, error } = await supabase.rpc("admin_set_pet_level", {
                    p_user_id: selectedUser.user_id,
                    p_level: petLevelDraft,
                  });
                  setPetLevelBusy(false);
                  if (error) {
                    setPetLevelMessage(`Could not update companion: ${error.message}`);
                    return;
                  }
                  const result = Array.isArray(data) ? data[0] : data;
                  const actualLevel = result?.level ?? petLevelDraft;
                  setPetLevelMessage(`Companion is now at least Level ${actualLevel}.`);
                  await logAdminAction(admin_id, "grant_pet_level", {
                    target_user: selectedUser.user_id,
                    requested_level: petLevelDraft,
                    resulting_level: actualLevel,
                  });
                }}
              >
                <PawPrint size={14} /> {petLevelBusy ? "Granting…" : "Grant level"}
              </button>
              {/* The destructive sibling: unlike "Grant", this pins the student
                  to exactly the chosen level, so someone who earned beyond it
                  loses that lead. Worded and confirmed accordingly. */}
              <button
                type="button"
                className="admin-btn outline"
                disabled={petLevelBusy}
                onClick={async () => {
                  const who = selectedUser.name || "this student";
                  if (!confirm(`Set ${who} to exactly Level ${petLevelDraft}?\n\nIf they earned more than this, their progress will be reduced to match. Earned history is kept and this can be undone.`)) return;
                  setPetLevelBusy(true); setPetLevelMessage("");
                  const { data, error } = await supabase.rpc("admin_set_pet_level_exact", {
                    p_user_id: selectedUser.user_id,
                    p_level: petLevelDraft,
                  });
                  setPetLevelBusy(false);
                  if (error) { setPetLevelMessage(`Could not update companion: ${error.message}`); return; }
                  const result = Array.isArray(data) ? data[0] : data;
                  setPetLevelMessage(`Companion set to Level ${result?.level} (${result?.total_xp} XP).`);
                  await logAdminAction(admin_id, "set_pet_level_exact", {
                    target_user: selectedUser.user_id,
                    requested_level: petLevelDraft,
                    resulting_level: result?.level,
                    resulting_xp: result?.total_xp,
                  });
                }}
              >
                Set exactly
              </button>
            </div>
    
            {/* Moderation and recovery. `name` is student-controlled free text
                that get_friend_pets shows to peers, and nothing filters it —
                clearing is the only remedy for an abusive one. */}
            <div className="admin-field-row" style={{ alignItems: "flex-end", maxWidth: 560, marginTop: 14, flexWrap: "wrap" }}>
              <button
                type="button"
                className="admin-btn outline"
                disabled={petLevelBusy || !petState?.granted_xp}
                onClick={async () => {
                  if (!confirm("Clear this student's admin adjustment? Their companion returns to purely earned XP.")) return;
                  setPetLevelBusy(true); setPetLevelMessage("");
                  const { data, error } = await supabase.rpc("admin_reset_pet_adjustment", { p_user_id: selectedUser.user_id });
                  setPetLevelBusy(false); setPetStateNonce(n => n + 1);
                  if (error) { setPetLevelMessage(`Could not reset: ${error.message}`); return; }
                  const r = Array.isArray(data) ? data[0] : data;
                  setPetLevelMessage(`Adjustment cleared — back to Level ${r?.level} (${r?.total_xp} XP).`);
                  await logAdminAction(admin_id, "reset_pet_adjustment", { target_user: selectedUser.user_id, resulting_level: r?.level });
                }}
              >
                Reset adjustment
              </button>
              <button
                type="button"
                className="admin-btn outline"
                disabled={petLevelBusy || !petState?.name}
                onClick={async () => {
                  if (!confirm(`Clear the name "${petState?.name}"? Their companion falls back to its species name and they can rename it themselves.`)) return;
                  setPetLevelBusy(true); setPetLevelMessage("");
                  const { data, error } = await supabase.rpc("admin_clear_pet_name", { p_user_id: selectedUser.user_id });
                  setPetLevelBusy(false); setPetStateNonce(n => n + 1);
                  if (error) { setPetLevelMessage(`Could not clear name: ${error.message}`); return; }
                  setPetLevelMessage(`Cleared the name "${data}".`);
                  await logAdminAction(admin_id, "clear_pet_name", { target_user: selectedUser.user_id, cleared_name: data });
                }}
              >
                Clear name
              </button>
              <button
                type="button"
                className="admin-btn outline"
                disabled={petLevelBusy || !petState}
                onClick={async () => {
                  setPetLevelBusy(true); setPetLevelMessage("");
                  const { error } = await supabase.rpc("admin_reset_pet_care", { p_user_id: selectedUser.user_id });
                  setPetLevelBusy(false); setPetStateNonce(n => n + 1);
                  setPetLevelMessage(error ? `Could not reset care: ${error.message}` : "Today's care budget reset.");
                  if (!error) await logAdminAction(admin_id, "reset_pet_care", { target_user: selectedUser.user_id });
                }}
              >
                Reset care budget
              </button>
              <button
                type="button"
                className="admin-btn outline"
                disabled={petLevelBusy || !petState}
                onClick={async () => {
                  const on = petState?.companion_enabled === false;
                  if (!confirm(on
                    ? "Switch the companion back on for this student?"
                    : "Switch the companion OFF for this student? The greeting pet, the Companion page and their XP all stop showing. Earned XP is kept and this is reversible.")) return;
                  setPetLevelBusy(true); setPetLevelMessage("");
                  const { error } = await supabase.rpc("admin_set_pet_companion", { p_user_id: selectedUser.user_id, p_enabled: on });
                  setPetLevelBusy(false); setPetStateNonce(n => n + 1);
                  setPetLevelMessage(error ? `Could not update: ${error.message}` : `Companion switched ${on ? "on" : "off"} for this student.`);
                  if (!error) await logAdminAction(admin_id, "set_pet_companion", { target_user: selectedUser.user_id, enabled: on });
                }}
              >
                {petState?.companion_enabled === false ? "Switch companion on" : "Switch companion off"}
              </button>
            </div>
    
            <div className="admin-field-row" style={{ alignItems: "flex-end", maxWidth: 560, marginTop: 10, flexWrap: "wrap" }}>
              <label className="admin-field" style={{ flex: "1 1 140px", margin: 0 }}>
                <span>Unlock companion</span>
                <select className="admin-input" value={petUnlockDraft} disabled={petLevelBusy} onChange={e => setPetUnlockDraft(e.target.value)}>
                  {PETS.map(pet => <option key={pet.key} value={pet.key}>{pet.label}</option>)}
                </select>
              </label>
              <button
                type="button"
                className="admin-btn outline"
                disabled={petLevelBusy || !petState}
                onClick={async () => {
                  setPetLevelBusy(true); setPetLevelMessage("");
                  const { error } = await supabase.rpc("admin_grant_pet_unlock", { p_user_id: selectedUser.user_id, p_pet_key: petUnlockDraft });
                  setPetLevelBusy(false); setPetStateNonce(n => n + 1);
                  setPetLevelMessage(error ? `Could not unlock: ${error.message}` : `Unlocked ${getPetByKey(petUnlockDraft).label}.`);
                  if (!error) await logAdminAction(admin_id, "grant_pet_unlock", { target_user: selectedUser.user_id, pet_key: petUnlockDraft });
                }}
              >
                Unlock
              </button>
              {/* Destructive: sends them back to the adoption prompt. Earned XP
                  survives (it lives on the account, not the animal), so this is
                  a fresh start rather than a wipe. */}
              <button
                type="button"
                className="admin-btn outline"
                disabled={petLevelBusy || !petState?.pet_key}
                onClick={async () => {
                  if (!confirm("Un-adopt this student's companion?\n\nThey go back to the adoption prompt. Earned XP is kept — it lives on the account, not the animal — so re-adopting restores their level.")) return;
                  setPetLevelBusy(true); setPetLevelMessage("");
                  const { data, error } = await supabase.rpc("admin_reset_pet", { p_user_id: selectedUser.user_id });
                  setPetLevelBusy(false); setPetStateNonce(n => n + 1);
                  if (error) { setPetLevelMessage(`Could not un-adopt: ${error.message}`); return; }
                  setPetLevelMessage(`Un-adopted (was ${getPetByKey(data).label}). Earned XP kept.`);
                  await logAdminAction(admin_id, "reset_pet", { target_user: selectedUser.user_id, previous_pet: data });
                }}
              >
                Un-adopt
              </button>
            </div>
            {petLevelMessage && <p className="admin-subtext" style={{ margin: "9px 0 0", color: petLevelMessage.startsWith("Could not") ? "var(--danger)" : "var(--live)" }}>{petLevelMessage}</p>}
          </section>
          </fieldset>
    
          <section className="admin-user-xray-section">
               <h3>Recent admin activity</h3>
               <div className="admin-user-xray-activity">
                  {auditLogs.filter(l => l.details?.target_user === selectedUser.user_id).length > 0 ? (
                     auditLogs.filter(l => l.details?.target_user === selectedUser.user_id).map(l => (
                        <div key={l.id}>
                           <span>{new Date(l.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span><strong>{l.action.replaceAll("_", " ")}</strong>
                        </div>
                     ))
                  ) : (
                     <p>No recent admin actions recorded.</p>
                  )}
               </div>
          </section>
    
          <section className="admin-user-xray-actions">
            <div>
              <h3>Account actions</h3><p>Inspect or contact the user without changing their setup.</p>
            </div>
            <div>
              <button onClick={() => { setViewAsUser(selectedUser); setSelectedUser(null); }} className="admin-btn outline">
                <VenetianMask size={16} /> View as
              </button>
              <button onClick={async () => {
                 const res = await pushToUserIds([selectedUser.user_id], { title: "TermFlow Push Check", body: "Your device push token is active and healthy." });
                 if (res?.ok) { await logAdminAction(admin_id, "test_push_user", { target_user: selectedUser.user_id }); alert("Test push queued. Check Notification Diagnostics to verify delivery."); }
                 else alert("Test push failed.");
              }} className="admin-btn outline">
                <Zap size={16} /> Send Test Push
              </button>
              <button onClick={() => resetRegistroForUsers([selectedUser.user_id])} disabled={bulkAssigning || isReadOnlyAdmin} className="admin-btn outline">
                <RefreshCw size={16} /> Reset Registro
              </button>
              <button onClick={async () => {
                 const msg = prompt(`Send a direct push notification to ${selectedUser.name}:`);
                 if (!msg) return;
                 const res = await pushToUserIds([selectedUser.user_id], { title: "Message from Admin", body: msg.trim() });
                 if (res?.ok) { await logAdminAction(admin_id, "direct_push", { target_user: selectedUser.user_id }); alert("Push queued. Check diagnostics for delivery."); }
                 else alert("Failed to send push.");
              }} className="admin-btn outline">
                <BellRing size={16} /> Direct Push
              </button>
              {selectedUser.courses?._status && new Date(selectedUser.courses._status.until).getTime() > LOAD_NOW && (
                <button onClick={async () => {
                   if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
                   if (confirm(`Clear active status for ${selectedUser.name}?`)) {
                      const { failed, firstError } = await editStudentProfiles([selectedUser.user_id], withoutCourseKey("_status"));
                      if (failed.length) return alert(`Could not clear status: ${firstError}`);
                      await logAdminAction(admin_id, "clear_user_status", { target_user: selectedUser.user_id });
                   }
                }} className="admin-btn outline admin-user-xray-clear-status">
                  <Shield size={16} /> Clear Status
                </button>
              )}
            </div>
          </section>
    
          <section className="admin-user-xray-danger">
            <div><h3>Reset onboarding</h3><p>Clears the saved course setup. The user must configure TermFlow again.</p></div>
              <button onClick={async () => {
                if (isReadOnlyAdmin) return alert(READ_ONLY_MESSAGE);
                if (typedConfirm("RESET", `Reset ${selectedUser.name || "this user"}'s setup? They will have to onboard again.`)) {
                  const { failed, firstError } = await editStudentProfiles([selectedUser.user_id], resetSetup);
                  if (failed.length) return alert(`Could not reset setup: ${firstError}`);
                  await logAdminAction(admin_id, "reset_user_setup", { target_user: selectedUser.user_id });
                  setSelectedUser(null);
                  alert("User setup cleared.");
                }
              }} className="admin-btn outline">
                <Trash2 size={16} /> Reset Setup
              </button>
          </section>
        </div>
      </AdminModal>
    )
  );
}

export function ViewAsWindow({ admin }) {
  const {
    flags, liveSchedule, pushSubscribersList, setViewAsDate, setViewAsUser, viewAsDate, viewAsDialogRef,
    viewAsUser,
  } = admin;
  return (
    viewAsUser && (() => {
      const courseKeys = Object.keys(viewAsUser.courses || {}).filter(c => !c.startsWith("_"));
      // Build per-course section map: { SCM: "A", MPB: "B", WAI: "All" }
      const courseSectionMap = {};
      courseKeys.forEach(k => {
        const base = k.replace(/_[AB]$/, "");
        const rawVal = viewAsUser.courses[k];
        const sec = k.endsWith("_A") ? "A" : k.endsWith("_B") ? "B" : (rawVal === "A" || rawVal === "B" ? rawVal : "All");
        courseSectionMap[base] = sec;
      });
      const baseCodes = new Set(Object.keys(courseSectionMap));
    
      // Schedule for selected date
      const overridesForDate = flags.classOverrides?.[viewAsDate] || {};
      const userClasses = liveSchedule
        .filter(c => c.date === viewAsDate && c.type !== "break")
        .filter(c => baseCodes.has(c.code))
        .filter(c => {
          const userSec = courseSectionMap[c.code];
          return !c.section || c.section === "All" || c.section === "Single" || !userSec || userSec === "All" || c.section === userSec;
        })
        .filter(c => {
          const override = lookupOverride(overridesForDate, c);
          return override?.type !== "cancelled" || cancellationVisibility(override) !== "hide";
        })
        .map(c => {
          const ov = lookupOverride(overridesForDate, c);
          return { ...c, cancelled: ov?.type === "cancelled", room: ov?.room || c.room, start: ov?.start || c.start, end: ov?.end || c.end };
        })
        .sort((a, b) => (a.start || "").localeCompare(b.start || ""));
    
      // Clash detector: find pairs with overlapping times
      const toMin = t => { if (!t) return 0; const [h, m] = t.split(":").map(Number); return h * 60 + m; };
      const clashingIndices = new Set();
      for (let i = 0; i < userClasses.length; i++) {
        for (let j = i + 1; j < userClasses.length; j++) {
          const a = userClasses[i], b = userClasses[j];
          if (!a.cancelled && !b.cancelled && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end)) {
            clashingIndices.add(i); clashingIndices.add(j);
          }
        }
      }
    
      // Upcoming exams (next 30 days from today)
      const todayISO = new Date().toISOString().split("T")[0];
      const cutoff = new Date(); cutoff.setDate(cutoff.getDate() + 30);
      const cutoffISO = cutoff.toISOString().split("T")[0];
      const upcomingExams = liveSchedule
        .filter(c => c.type === "exam" && c.date >= todayISO && c.date <= cutoffISO)
        .filter(c => !c.code || baseCodes.has(c.code))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 6);
    
      // Dropped courses
      const droppedCodes = viewAsUser.courses?._droppedCodes || [];
    
      // Profile completeness
      const hasPush = (pushSubscribersList || []).includes(viewAsUser.user_id);
      const hasName = !!(viewAsUser.name && viewAsUser.name !== "Student");
      const hasAvatar = !!viewAsUser.courses?._imageUrl;
      const hasSetup = courseKeys.length > 0;
      const completenessItems = [
        { label: "Setup done", ok: hasSetup },
        { label: "Name set", ok: hasName },
        { label: "Avatar", ok: hasAvatar },
        { label: "Push on", ok: hasPush },
      ];
      const completenessScore = completenessItems.filter(x => x.ok).length;
    
      // Last setup change
      const lastChange = viewAsUser.updated_at
        ? new Date(viewAsUser.updated_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
        : null;
    
      const featureState = FEATURE_FLAGS.map(f => ({ label: f.label, on: flags[f.key] !== false }));
      const SEC_COLOR = { A: "var(--blue)", B: "var(--violet)", All: "var(--muted)", Single: "var(--muted)" };
      const todayStr = new Date().toISOString().split("T")[0];
    
      return (
        <>
          <div className="notif-backdrop" onClick={() => setViewAsUser(null)} style={{ zIndex: 10000 }} />
        <div ref={viewAsDialogRef} {...dialogProps(null, { labelledBy: "admin-viewas-title" })} className="admin-mobile-dialog" style={{ position: "fixed", top: "50%", left: "50%", transform: "translate(-50%, -50%)", background: "var(--card)", padding: 24, borderRadius: 16, width: "90%", maxWidth: 480, maxHeight: "88vh", overflowY: "auto", zIndex: 10001, border: "1px solid var(--border)", boxShadow: "0 10px 40px rgba(0,0,0,0.25)" }}>
    
            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <h2 id="admin-viewas-title" style={{ margin: 0, fontSize: 18, display: "flex", gap: 8, alignItems: "center" }}><VenetianMask size={18} color="var(--violet)" /> Viewing as {viewAsUser.name || "user"}</h2>
              <button type="button" aria-label="Close" onClick={() => setViewAsUser(null)} style={{ background: "transparent", border: "none", color: "var(--muted)", cursor: "pointer" }}><XCircle size={18} /></button>
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <span>Read-only preview</span>
              <span>·</span>
              <span>{baseCodes.size} subject(s)</span>
              {lastChange && <><span>·</span><span title="Last setup change">Updated {lastChange}</span></>}
            </div>
    
            {/* Profile completeness */}
            <div style={{ marginBottom: 16, padding: "10px 14px", background: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>Profile completeness</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: completenessScore === completenessItems.length ? "var(--live)" : "var(--orange)" }}>{completenessScore}/{completenessItems.length}</span>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {completenessItems.map(item => (
                  <span key={item.label} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 20, border: "1px solid var(--border)", background: item.ok ? "rgba(31,169,113,0.1)" : "rgba(220,53,69,0.08)", color: item.ok ? "var(--live)" : "var(--danger)" }}>
                    {item.ok ? "✓" : "✕"} {item.label}
                  </span>
                ))}
              </div>
            </div>
    
            {/* Enrolled subjects with section badges */}
            <strong style={{ color: "var(--muted)", fontSize: 12, display: "block", textTransform: "uppercase", marginBottom: 8 }}>Enrolled subjects</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
              {Object.entries(courseSectionMap).map(([code, sec]) => (
                <span key={code} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, padding: "3px 8px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--bg)" }}>
                  {code}
                  <span style={{ fontSize: 10, fontWeight: 700, color: SEC_COLOR[sec] || "var(--muted)", background: "var(--card)", borderRadius: 4, padding: "1px 5px", border: `1px solid ${SEC_COLOR[sec] || "var(--border)"}` }}>{sec}</span>
                </span>
              ))}
              {baseCodes.size === 0 && <span style={{ fontSize: 12, color: "var(--muted)" }}>No subjects enrolled.</span>}
            </div>
    
            {/* Dropped courses */}
            {droppedCodes.length > 0 && (
              <>
                <strong style={{ color: "var(--muted)", fontSize: 12, display: "block", textTransform: "uppercase", marginBottom: 6 }}>Dropped courses</strong>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
                  {droppedCodes.map(code => (
                    <span key={code} style={{ fontSize: 12, padding: "3px 8px", borderRadius: 6, border: "1px solid var(--danger)", background: "rgba(220,53,69,0.07)", color: "var(--danger)", textDecoration: "line-through" }}>{code}</span>
                  ))}
                </div>
              </>
            )}
    
            {/* Schedule with date picker */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
              <strong style={{ color: "var(--muted)", fontSize: 12, textTransform: "uppercase", display: "flex", alignItems: "center", gap: 8 }}>
                Schedule
                {clashingIndices.size > 0 && (
                  <span style={{ fontSize: 10, background: "rgba(220,53,69,0.12)", color: "var(--danger)", padding: "2px 7px", borderRadius: 10, fontWeight: 700 }}>
                    ⚠ {Math.floor(clashingIndices.size / 2)} clash{Math.floor(clashingIndices.size / 2) > 1 ? "es" : ""}
                  </span>
                )}
              </strong>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button onClick={() => { const d = new Date(viewAsDate); d.setDate(d.getDate() - 1); setViewAsDate(d.toISOString().split("T")[0]); }} style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 6, padding: "3px 9px", cursor: "pointer", color: "var(--text)", fontSize: 15, lineHeight: 1 }}>‹</button>
                <input type="date" value={viewAsDate} onChange={e => setViewAsDate(e.target.value)} style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text)", fontSize: 12, cursor: "pointer" }} />
                <button onClick={() => { const d = new Date(viewAsDate); d.setDate(d.getDate() + 1); setViewAsDate(d.toISOString().split("T")[0]); }} style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 6, padding: "3px 9px", cursor: "pointer", color: "var(--text)", fontSize: 15, lineHeight: 1 }}>›</button>
                {viewAsDate !== todayStr && (
                  <button onClick={() => setViewAsDate(todayStr)} style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 6, padding: "3px 8px", cursor: "pointer", color: "var(--muted)", fontSize: 11 }}>Today</button>
                )}
              </div>
            </div>
            {userClasses.length === 0 ? (
              <div className="admin-empty" style={{ marginBottom: 16 }}>No classes on {viewAsDate} for this student.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
                {userClasses.map((c, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 12px", background: clashingIndices.has(i) ? "rgba(220,53,69,0.06)" : "var(--bg)", borderRadius: 8, border: `1px solid ${clashingIndices.has(i) ? "var(--danger)" : "var(--border)"}`, opacity: c.cancelled ? 0.55 : 1 }}>
                    <span style={{ fontWeight: 600, fontSize: 13, textDecoration: c.cancelled ? "line-through" : "none", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                      {c.code}
                      {c.section && c.section !== "All" && c.section !== "Single" && (
                        <span style={{ fontSize: 10, fontWeight: 700, color: SEC_COLOR[c.section] || "var(--muted)", background: "var(--card)", borderRadius: 4, padding: "1px 4px", border: `1px solid ${SEC_COLOR[c.section] || "var(--border)"}` }}>{c.section}</span>
                      )}
                      {c.room && <span style={{ fontWeight: 400, color: "var(--muted)", fontSize: 12 }}>· {c.room}</span>}
                      {clashingIndices.has(i) && <span style={{ fontSize: 10, color: "var(--danger)", fontWeight: 700 }}>⚠ clash</span>}
                    </span>
                    <span style={{ fontSize: 12, color: c.cancelled ? "var(--danger)" : "var(--muted)", whiteSpace: "nowrap" }}>{c.cancelled ? "Cancelled" : `${c.start || "?"}–${c.end || "?"}`}</span>
                  </div>
                ))}
              </div>
            )}
    
            {/* Upcoming exams */}
            {upcomingExams.length > 0 && (
              <>
                <strong style={{ color: "var(--muted)", fontSize: 12, display: "block", textTransform: "uppercase", marginBottom: 6 }}>Upcoming exams (next 30 days)</strong>
                <div style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: 16 }}>
                  {upcomingExams.map((c, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 12px", background: "var(--bg)", borderRadius: 8, border: "1px solid var(--border)" }}>
                      <span style={{ fontWeight: 600, fontSize: 12 }}>{c.name || c.code || "Exam"}</span>
                      <span style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>{c.date}{c.start ? ` · ${c.start}` : ""}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
    
            {/* Features */}
            <strong style={{ color: "var(--muted)", fontSize: 12, display: "block", textTransform: "uppercase", marginBottom: 8 }}>Features they can see</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {featureState.map(f => (
                <span key={f.label} style={{ fontSize: 12, padding: "3px 10px", borderRadius: 20, border: "1px solid var(--border)", background: f.on ? "rgba(31,169,113,0.12)" : "var(--bg)", color: f.on ? "var(--live)" : "var(--muted)" }}>
                  {f.on ? "✓" : "✕"} {f.label}
                </span>
              ))}
            </div>
          </div>
        </>
      );
    })()
  );
}
