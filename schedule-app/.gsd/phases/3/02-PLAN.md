---
phase: 3
plan: 2
wave: 2
depends_on: [3.1]
files_modified:
  - src/components/AdminDashboard.jsx
  - src/styles/admin.css
autonomous: true

must_haves:
  truths:
    - "System tab shows a login audit log — table of recent admin sign-ins with timestamp and browser/device"
    - "Broadcast tab shows a 'Scheduled broadcast' panel where admin picks a future send time"
    - "Users tab has a bulk section assignment tool — move selected students from one section to another"
  artifacts:
    - "Login audit reads from existing audit_logs table (action='admin_sign_in' or similar)"
    - "Scheduled broadcast stores send time in flags.scheduledBroadcasts array (existing infra)"
    - "Bulk section assignment calls existing admin_set_section RPC or updates profiles table"
---

# Plan 3.2: Login Audit Log + Scheduled Broadcast + Bulk Section Assignment

<objective>
Three high-value operational tools that improve security visibility, communication timing,
and cohort management:
1. Login audit log — recent admin sign-ins in System › Access & Safety
2. Scheduled broadcast — queue a push to send at a specific future time
3. Bulk section assignment — move multiple students between A/B sections at once

Purpose: These address the three remaining gaps in admin operational coverage after Phases 1–2.
Output: Three new panels, each in their natural existing tab.
</objective>

<context>
Load for context:
- src/components/AdminDashboard.jsx
  - lines 5562–5640: Access & Safety section (admin roles)
  - lines 3492–3510: Broadcast command deck
  - lines 4680–4815: Users tab enrollment + directory
  - lines 600–605: scheduleDeployAt, viewAsUser state (for scheduled deploy pattern to mirror)
  - lines 448: syncLogs / displayedLogs pattern (for audit log display)
- src/styles/admin.css — existing audit / log display patterns
</context>

<tasks>

<task type="auto">
  <name>Admin login audit log in Access & Safety</name>
  <files>src/components/AdminDashboard.jsx, src/styles/admin.css</files>
  <action>
    In loadDashboardData, add a fetch for recent admin sign-in events:
    ```js
    const { data: loginAudit } = await supabase
      .from("audit_logs")
      .select("user_id, metadata, created_at")
      .eq("action", "admin_sign_in")       // use actual action name from logAdminAction calls
      .order("created_at", { ascending: false })
      .limit(20);
    ```
    If the action name differs, grep for `logAdminAction(` in AdminDashboard.jsx to find the
    exact string used for sign-in events, or use `action.ilike('%sign_in%')`.
    Store in `loginAuditLog` state (useState([])).

    In Access & Safety section (after the admin roster, around line 5620), add:
    ```jsx
    <section className="admin-card admin-g-system system-control-card system-audit-card">
      <h2><Shield size={20} color="var(--blue-text)" /> Admin sign-in log</h2>
      <p className="admin-subtext">Last 20 admin logins. Spot unexpected access.</p>
      <div className="audit-log-list">
        {loginAuditLog.length === 0
          ? <div className="admin-empty">No sign-in events recorded yet.</div>
          : loginAuditLog.map((entry, i) => {
              const u = allUsers.find(x => x.user_id === entry.user_id);
              return (
                <div key={i} className="audit-log-row">
                  <Avatar name={u?.name || entry.user_id} email={u?.email} size={28} />
                  <div>
                    <strong>{u?.name || entry.user_id}</strong>
                    <small>{new Date(entry.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</small>
                  </div>
                  {entry.metadata?.userAgent && (
                    <code className="audit-log-agent">{entry.metadata.userAgent.slice(0, 60)}</code>
                  )}
                </div>
              );
            })}
      </div>
    </section>
    ```

    In logAdminAction calls for admin sign-in, include userAgent in metadata:
    `metadata: { ..., userAgent: navigator.userAgent }` — find where admin sign-in is logged and add this.

    CSS: `.audit-log-list`: `display: grid; gap: 4px; max-height: 320px; overflow-y: auto;`
    `.audit-log-row`: `display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 8px; background: var(--surface); font-size: 12px;`
    `.audit-log-agent`: `font-size: 10px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 200px;`
  </action>
  <verify>npx vite build — 0 errors. Access & Safety section shows audit log table with timestamps.</verify>
  <done>Admin login audit log renders with up to 20 recent entries showing name, timestamp, and browser UA.</done>
</task>

<task type="auto">
  <name>Scheduled broadcast + Bulk section assignment</name>
  <files>src/components/AdminDashboard.jsx, src/styles/admin.css</files>
  <action>
    **Scheduled broadcast:**
    Add state: `const [broadcastScheduledAt, setBroadcastScheduledAt] = useState("");`
    In the Broadcast command deck (around line 3492), add a "Schedule for later" row:
    ```jsx
    <div className="admin-field-row">
      <label style={{fontSize:12,color:"var(--muted)"}}>Send at</label>
      <input type="datetime-local" className="admin-input"
        value={broadcastScheduledAt} onChange={e => setBroadcastScheduledAt(e.target.value)}
        min={new Date().toISOString().slice(0,16)} />
      {broadcastScheduledAt && <button className="admin-btn outline" onClick={() => setBroadcastScheduledAt("")}>Send now instead</button>}
    </div>
    ```
    When `broadcastScheduledAt` is set and admin clicks Send, instead of sending immediately,
    write to `flags.scheduledBroadcasts` array (following the existing `scheduledConfigDeploys` pattern):
    ```js
    const scheduled = {
      id: crypto.randomUUID(),
      sendAt: new Date(broadcastScheduledAt).toISOString(),
      title: pushTitle, message: pushMessage, target: pushTarget,
      section: audienceFilter.section || null,
      createdBy: admin_id, createdAt: new Date().toISOString(),
    };
    setFlags(f => ({ ...f, scheduledBroadcasts: [...(f.scheduledBroadcasts || []), scheduled] }));
    ```
    Show the scheduled queue below the send button — list pending broadcasts with a cancel (delete) button.
    AVOID: Implementing the actual cron execution here — that's a separate edge function concern.
    This plan only covers the UI queue management.

    **Bulk section assignment:**
    In Users tab (after the enrollment section around line 4656), add:
    ```jsx
    <section className="admin-card admin-g-users admin-users-section-assign">
      <h3>Bulk section assignment</h3>
      <p className="admin-subtext">Move multiple students between sections. Select users from the directory below, then apply.</p>
      <div className="admin-field-row">
        <span className="admin-subtext">{selectedUserIds.size} selected</span>
        <select className="admin-input" value={bulkSectionTarget} onChange={e => setBulkSectionTarget(e.target.value)}>
          <option value="">Move to section…</option>
          <option value="A">Section A</option>
          <option value="B">Section B</option>
        </select>
        <button className="admin-btn primary" disabled={!selectedUserIds.size || !bulkSectionTarget}
          onClick={applyBulkSectionAssign}>
          Apply to {selectedUserIds.size} student{selectedUserIds.size !== 1 ? "s" : ""}
        </button>
      </div>
    </section>
    ```
    Add state: `const [bulkSectionTarget, setBulkSectionTarget] = useState("");`
    `selectedUserIds` already exists (line 560). `applyBulkSectionAssign` calls:
    ```js
    for (const uid of selectedUserIds) {
      await supabase.from("user_profiles").update({ section: bulkSectionTarget }).eq("user_id", uid);
    }
    ```
    Show progress (N/total) during the loop using a local counter state.
    After completion, clear selection and show success toast via setSaveMsg.
    AVOID: Doing all updates in a single .in() query if the RPC doesn't support bulk — loop is safer.
    AVOID: Skipping the confirmation dialog — use requestAdminConfirmation with count.
  </action>
  <verify>npx vite build — 0 errors. Scheduled broadcast queue renders. Bulk section assign button activates when users are selected.</verify>
  <done>Admin can queue a broadcast for a future time (stored in flags, visible in queue). Admin can select N users and move them to Section A or B in bulk.</done>
</task>

</tasks>

<verification>
After all tasks:
- [ ] `npx vite build` exits 0
- [ ] `npx vitest run` — all tests pass
- [ ] Login audit log visible in Access & Safety section
- [ ] Broadcast tab shows "Send at" datetime picker; scheduled entries appear in queue
- [ ] Users tab: selecting users + choosing section + clicking Apply triggers confirmation then update
</verification>

<success_criteria>
- [ ] All 2 tasks verified
- [ ] No regressions
- [ ] Build clean
</success_criteria>
