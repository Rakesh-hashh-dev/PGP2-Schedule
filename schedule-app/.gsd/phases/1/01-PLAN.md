---
phase: 1
plan: 1
wave: 1
depends_on: []
files_modified:
  - src/components/AdminDashboard.jsx
  - src/styles/admin.css
autonomous: true

must_haves:
  truths:
    - "Insights tab shows a push token count row (fetched live from Supabase)"
    - "Users tab has an Export CSV button that downloads all users instantly"
    - "Cache bust button accepts an optional reason string shown as a toast on student devices"
  artifacts:
    - "No new files — all changes in AdminDashboard.jsx + admin.css"
---

# Plan 1.1: Low-Effort Admin Quick Wins

<objective>
Implement three zero-dependency admin improvements that need only
AdminDashboard.jsx edits and no new tables:
1. Push token count in Insights tab
2. Export user list as CSV from Users tab
3. Cache-bust with optional reason field (shown to students as a toast)

Purpose: Highest value for least risk — no new DB tables, no new components.
Output: Three working controls visible immediately on next deploy.
</objective>

<context>
Load for context:
- src/components/AdminDashboard.jsx (lines 917–960 for fetchSysMetrics, lines 1104–1160 for fetchExtraAdminStats, lines 2052–2111 for triggerEmergencyCacheBust, lines 4620–4700 for Users tab toolbar, lines 5064–5090 for Insights metric cards)
- src/styles/admin.css (for existing metric card patterns)
</context>

<tasks>

<task type="auto">
  <name>Push token count metric in Insights</name>
  <files>src/components/AdminDashboard.jsx</files>
  <action>
    In fetchExtraAdminStats (around line 1104), add a Supabase query:
    ```js
    const { count: pushTokenCount } = await supabase
      .from("push_subscriptions")
      .select("user_id", { count: "exact", head: true });
    ```
    Store result in a new state variable `pushTokenCount` (useState(null)).
    In the Insights tab, inside the existing insights-metric-card grid (around line 5064),
    add a new card after the existing engagement/adoption cards:
    - Title: "Push subscriptions"
    - Metric: `pushTokenCount ?? "—"`
    - Sub-label: `of ${totalUsers} users` (use existing allUsers.length)
    - Icon: BellRing (already imported from lucide-react, check first; if not, add to import list)
    AVOID: Adding a new Supabase table — use existing push_subscriptions table.
    AVOID: Blocking the main loadDashboardData path — this fetch should run inside fetchExtraAdminStats alongside other parallel fetches.
  </action>
  <verify>npx vite build — 0 errors. Push token card renders in Insights tab.</verify>
  <done>Insights tab shows a "Push subscriptions" count card next to Engagement and Adoption cards.</done>
</task>

<task type="auto">
  <name>Export all users as CSV</name>
  <files>src/components/AdminDashboard.jsx</files>
  <action>
    Add a pure-JS helper function `exportUsersCSV(users)` near the other export helpers (around line 1236 where _exportConfigJSON lives):
    ```js
    function exportUsersCSV(users) {
      const headers = ["Name", "Email", "Section", "User ID", "Role", "Last Seen"];
      const rows = users.map(u => [
        u.name || "",
        u.email || "",
        u.section || "",
        u.user_id || "",
        adminRoster.find(r => r.user_id === u.user_id)?.role || "student",
        u.last_seen ? new Date(u.last_seen).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "",
      ]);
      const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `termflow-users-${new Date().toISOString().slice(0,10)}.csv`;
      a.click(); URL.revokeObjectURL(url);
    }
    ```
    In the Users tab toolbar (admin-users-toolbar, around line 4686), add a button:
    ```jsx
    <button type="button" className="admin-btn outline" onClick={() => exportUsersCSV(allUsers)} disabled={!allUsers.length}>
      <Download size={14} /> Export CSV
    </button>
    ```
    AVOID: Fetching users again — `allUsers` state is already loaded.
    AVOID: Using a library — native Blob + URL.createObjectURL is sufficient and already pattern-matched in the codebase.
  </action>
  <verify>npx vite build — 0 errors. Clicking Export CSV in Users tab downloads a .csv file.</verify>
  <done>Users tab toolbar shows "Export CSV" button. Download produces a valid CSV with Name, Email, Section, User ID, Role, Last Seen columns.</done>
</task>

<task type="auto">
  <name>Cache-bust with reason field</name>
  <files>src/components/AdminDashboard.jsx, src/App.jsx</files>
  <action>
    In AdminDashboard.jsx:
    1. Add state: `const [cacheBustReason, setCacheBustReason] = useState("");`
    2. In triggerEmergencyCacheBust, include reason in the broadcast payload:
       `payload: { epoch: now, timestamp: nowIso, reason: cacheBustReason.trim() || null }`
    3. In the cache-bust UI section (around line 5730), add a small text input above the button:
       ```jsx
       <input
         type="text"
         className="admin-input"
         style={{ fontSize: 12, padding: "5px 9px", marginBottom: 8 }}
         placeholder="Reason shown to students (optional)"
         value={cacheBustReason}
         onChange={e => setCacheBustReason(e.target.value)}
         maxLength={80}
         disabled={isReadOnlyAdmin || cacheBusting}
       />
       ```

    In App.jsx, in the cache-bust broadcast handler (around line 1492) and the on-load handler (around line 1142):
    After `localStorage.setItem(BUST_KEY, ...)` and before `window.location.reload()`, if `payload?.payload?.reason` (broadcast) or `sysConfigRes.data?.flags?.cacheBustReason` (on-load) is set, store it in sessionStorage key `pgp2.cache-bust-reason`. Then in the app's existing toast/notification system, check sessionStorage on mount and show a one-time toast: "Refreshed: {reason}" — then clear the key.
    AVOID: Touching the Supabase schema — reason is ephemeral, passed only through broadcast payload and sessionStorage.
    AVOID: Also store cacheBustReason in the flags object written to system_config (privacy). Only pass in the realtime broadcast payload.
  </action>
  <verify>npx vite build — 0 errors. Enter a reason, click bust — student clients show toast "Refreshed: {reason}" after reload.</verify>
  <done>Admin can enter an optional reason. Active student clients receive it in the broadcast and display it as a toast after the reload.</done>
</task>

</tasks>

<verification>
After all tasks:
- [ ] `npx vite build` exits 0
- [ ] `npx vitest run` — all 1048 tests still pass
- [ ] Insights tab: push token card renders with count or "—" if unavailable
- [ ] Users tab: "Export CSV" downloads valid CSV with correct columns
- [ ] System tab cache-bust: reason input visible; reason shows in student toast after reload
</verification>

<success_criteria>
- [ ] All 3 tasks verified independently
- [ ] No regressions in existing admin functionality
- [ ] Build clean
</success_criteria>
