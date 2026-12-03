---
phase: 3
plan: 3
wave: 2
depends_on: [3.1]
files_modified:
  - src/components/AdminDashboard.jsx
  - src/styles/admin.css
autonomous: true

must_haves:
  truths:
    - "Users tab has an 'Inactive user nudge preview' — shows exactly who will receive the re-engagement push before sending"
    - "System tab has a maintenance window scheduler — set a future ON time and optional OFF time for maintenance mode"
    - "Service Worker version inspector shows which SW version each active client is running in System tab"
  artifacts:
    - "Maintenance schedule stored in flags.maintenanceSchedule (start, end ISO strings)"
    - "SW version data comes from push_subscriptions or a lightweight presence ping — no new DB table"
---

# Plan 3.3: Nudge Preview + Maintenance Scheduler + SW Version Inspector

<objective>
Three operational safety features:
1. Re-engagement nudge preview — see who gets the push before sending it
2. Maintenance window scheduler — plan maintenance mode without manual toggling at odd hours
3. Service Worker version inspector — spot clients stuck on stale bundles

Purpose: These prevent accidents (sending nudges to wrong people, maintenance during peak hours)
and give visibility into client health beyond the cache bust.
Output: Three panels, all in existing tabs.
</objective>

<context>
Load for context:
- src/components/AdminDashboard.jsx
  - lines 585–586: reEngaging, reEngageMsg state
  - lines 4812–4840: admin-users-inactive section (re-engage button lives here)
  - lines 587: inactiveDays state
  - lines 5213–5220: system-ops-console (for maintenance mode display)
  - lines 5700–5760: admin-danger-row for Force Global Refresh + Cache Bust (maintenance toggle near here)
- src/styles/admin.css
</context>

<tasks>

<task type="auto">
  <name>Inactive nudge preview + Maintenance window scheduler</name>
  <files>src/components/AdminDashboard.jsx, src/styles/admin.css</files>
  <action>
    **Inactive nudge preview:**
    In the admin-users-inactive section (around line 4812), before the "Send nudge" button,
    add a preview panel that computes the recipient list reactively:

    ```jsx
    {/* Compute inactive users client-side from allUsers using last_seen */}
    {(() => {
      const cutoff = new Date(Date.now() - inactiveDays * 24 * 60 * 60 * 1000);
      const inactiveUsers = allUsers.filter(u =>
        u.last_seen ? new Date(u.last_seen) < cutoff : true
      );
      return (
        <div className="nudge-preview-panel">
          <div className="system-subhead">
            <span className="system-kicker">Preview recipients</span>
            <small>{inactiveUsers.length} of {allUsers.length} users</small>
          </div>
          <div className="nudge-preview-list">
            {inactiveUsers.slice(0, 8).map(u => (
              <div key={u.user_id} className="nudge-preview-row">
                <Avatar name={u.name || u.user_id} email={u.email} size={24} />
                <span>{u.name || u.email || u.user_id}</span>
                <small>{u.last_seen ? `Last seen ${new Date(u.last_seen).toLocaleDateString("en-IN")}` : "Never"}</small>
              </div>
            ))}
            {inactiveUsers.length > 8 && <small className="admin-subtext">+{inactiveUsers.length - 8} more</small>}
          </div>
        </div>
      );
    })()}
    ```

    CSS: `.nudge-preview-panel`: `border: 1px solid var(--border); border-radius: 10px; padding: 10px; margin: 8px 0;`
    `.nudge-preview-list`: `display: grid; gap: 4px; max-height: 180px; overflow-y: auto;`
    `.nudge-preview-row`: `display: flex; align-items: center; gap: 8px; font-size: 12px; padding: 3px 6px; border-radius: 6px; background: var(--surface);`

    **Maintenance window scheduler:**
    Add state: `const [maintScheduleStart, setMaintScheduleStart] = useState(""); const [maintScheduleEnd, setMaintScheduleEnd] = useState("");`
    In the System tab, in the section near the maintenance mode toggle (find `maintenanceMode` flag),
    add below the existing toggle:
    ```jsx
    <div className="system-subsection">
      <div className="system-subhead"><span className="system-kicker">Schedule maintenance window</span></div>
      <div className="admin-field-row">
        <div className="admin-field">
          <label>ON at</label>
          <input type="datetime-local" className="admin-input" value={maintScheduleStart}
            onChange={e => setMaintScheduleStart(e.target.value)} min={new Date().toISOString().slice(0,16)} />
        </div>
        <div className="admin-field">
          <label>OFF at (optional)</label>
          <input type="datetime-local" className="admin-input" value={maintScheduleEnd}
            onChange={e => setMaintScheduleEnd(e.target.value)} min={maintScheduleStart || new Date().toISOString().slice(0,16)} />
        </div>
        <button className="admin-btn primary" disabled={!maintScheduleStart || isReadOnlyAdmin}
          onClick={() => {
            setFlags(f => ({ ...f, maintenanceSchedule: {
              start: new Date(maintScheduleStart).toISOString(),
              end: maintScheduleEnd ? new Date(maintScheduleEnd).toISOString() : null,
            }}));
            setMaintScheduleStart(""); setMaintScheduleEnd("");
          }}>
          Schedule
        </button>
      </div>
      {flags.maintenanceSchedule?.start && (
        <small className="admin-subtext">
          Scheduled: ON {new Date(flags.maintenanceSchedule.start).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"})}
          {flags.maintenanceSchedule.end ? ` → OFF ${new Date(flags.maintenanceSchedule.end).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}` : " (no auto-off)"}
          <button type="button" className="admin-btn outline" style={{marginLeft:8,padding:"2px 8px",fontSize:11}}
            onClick={() => setFlags(f => { const n={...f}; delete n.maintenanceSchedule; return n; })}>
            Cancel
          </button>
        </small>
      )}
    </div>
    ```
    AVOID: Implementing the actual cron enforcement — the schedule is stored in flags and a future edge function reads it.
  </action>
  <verify>npx vite build — 0 errors. Inactive users section shows preview list reacting to inactiveDays slider. Maintenance scheduler shows current scheduled window.</verify>
  <done>Nudge preview shows up to 8 users (+ count) who would receive the re-engagement push. Maintenance scheduler saves start/end to flags.maintenanceSchedule.</done>
</task>

<task type="auto">
  <name>Service Worker version inspector</name>
  <files>src/components/AdminDashboard.jsx, src/styles/admin.css</files>
  <action>
    Add state: `const [swVersions, setSwVersions] = useState(null);`

    In fetchSysMetrics or fetchExtraAdminStats, query a lightweight presence/version table:
    ```js
    // If a client_versions or sw_checkins table exists:
    const { data: swData } = await supabase
      .from("sw_checkins")
      .select("sw_version, count")
      .order("count", { ascending: false })
      .limit(10);
    // If not, fall back to audit_logs with action="sw_activated":
    // const { data: swData } = await supabase
    //   .from("audit_logs")
    //   .select("metadata->sw_version, count")
    //   .eq("action", "sw_activated")
    //   .gte("created_at", new Date(Date.now()-7*86400000).toISOString());
    setSwVersions(swData ?? []);
    ```

    Also, in App.jsx (in the cache bust handler and/or service worker registration), add a check-in:
    ```js
    // After SW registration, log the SW version to audit_logs:
    const swReg = await navigator.serviceWorker.getRegistration();
    if (swReg?.active) {
      const swVersion = swReg.active.scriptURL.split("?v=")[1] || "unknown";
      await supabase.from("audit_logs").insert({ action: "sw_activated", metadata: { sw_version: swVersion }, user_id: userId });
    }
    ```
    AVOID: Logging on every page load — only log when the SW changes (use a localStorage key to track the last-logged version).

    In the System tab, after the cache bust section, add:
    ```jsx
    <div className="admin-danger-row">
      <div>
        <strong className="system-row-title">Client SW versions</strong>
        <span className="admin-subtext">Distribution of active Service Worker versions across the cohort (last 7 days).</span>
        {swVersions === null
          ? <small className="admin-subtext">Loading…</small>
          : swVersions.length === 0
            ? <small className="admin-subtext">No version data yet — clients will check in after next reload.</small>
            : swVersions.map((row, i) => (
                <div key={i} className="sw-version-row">
                  <code>{row.sw_version || "unknown"}</code>
                  <span>{row.count} client{row.count !== 1 ? "s" : ""}</span>
                  {i === 0 && <span className="system-role-pill is-superadmin">latest</span>}
                  {i > 0 && <span className="system-role-pill is-monitor">stale</span>}
                </div>
              ))
        }
      </div>
    </div>
    ```
    CSS: `.sw-version-row`: `display: flex; gap: 10px; align-items: center; font-size: 12px; padding: 4px 0;`
  </action>
  <verify>npx vite build — 0 errors. System tab shows SW versions panel (empty or with data).</verify>
  <done>SW version inspector panel renders in System tab. After clients reload post-deploy, their SW versions appear in the distribution.</done>
</task>

</tasks>

<verification>
After all tasks:
- [ ] `npx vite build` exits 0
- [ ] `npx vitest run` — all tests pass
- [ ] Nudge preview list updates reactively with inactiveDays slider
- [ ] Maintenance scheduler saves/clears window; shows current schedule
- [ ] SW version panel renders (gracefully empty when no data)
</verification>

<success_criteria>
- [ ] All 2 tasks verified
- [ ] No regressions
- [ ] Build clean
</success_criteria>
