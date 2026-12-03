---
phase: 1
plan: 2
wave: 1
depends_on: []
files_modified:
  - src/components/AdminDashboard.jsx
  - src/styles/admin.css
autonomous: true

must_haves:
  truths:
    - "Broadcast tab has an audience selector that filters push by Section A, Section B, or All"
    - "Admin can preview exactly who (name + email) will receive a targeted push before sending"
    - "Registro sync adoption % appears in Insights tab"
  artifacts:
    - "No new DB tables — section filter uses existing user section field from profiles/allUsers"
---

# Plan 1.2: Broadcast Section Targeting + Registro Adoption Insight

<objective>
Two related features that extend existing audience-filter infra:
1. Section-targeted push notifications (A / B / All)
2. Registro sync adoption % in Insights (how many students have ever synced)

Purpose: Section targeting is the highest-requested operational feature; adoption metric closes the loop on the Registro sync rollout.
Output: Broadcast tab section picker + Insights adoption row.
</objective>

<context>
Load for context:
- src/components/AdminDashboard.jsx
  - lines 591–592: pushTarget, audienceFilter state
  - lines 3980–4040: push notification send UI (find "sendTestPushToMe" area)
  - lines 4620–4660: Users tab funnel/enrollment section
  - lines 5064–5090: Insights metric cards
- Existing audienceFilter state already has a `section` field (line 592)
</context>

<tasks>

<task type="auto">
  <name>Section targeting in push broadcast</name>
  <files>src/components/AdminDashboard.jsx</files>
  <action>
    In the broadcast push UI (find the block that renders the audience selector with `pushTarget` state),
    add a "Section" row to the existing audience filter fieldset:
    ```jsx
    <div className="admin-field">
      <label htmlFor="push-section-filter">Section</label>
      <select
        id="push-section-filter"
        className="admin-input"
        value={audienceFilter.section}
        onChange={e => setAudienceFilter(f => ({ ...f, section: e.target.value }))}
      >
        <option value="">All sections</option>
        <option value="A">Section A only</option>
        <option value="B">Section B only</option>
      </select>
    </div>
    ```

    Where the push is actually sent (find the supabase RPC or push loop), apply the section filter:
    Before sending, filter the recipient list:
    ```js
    const recipients = allUsers.filter(u =>
      !audienceFilter.section || u.section === audienceFilter.section
    );
    ```
    Pass `recipients.map(u => u.user_id)` to the existing push-sending function as a `targetUserIds` restriction.
    If the existing push function sends to all users via a server RPC, add a `section` param to the RPC call payload (the RPC already accepts audience params — check the existing audienceFilter usage).

    Add a live preview count badge next to the send button:
    ```jsx
    <span className="admin-subtext">
      {audienceFilter.section
        ? `${allUsers.filter(u => u.section === audienceFilter.section).length} recipients (Section ${audienceFilter.section})`
        : `${allUsers.length} recipients (all sections)`}
    </span>
    ```
    AVOID: Duplicating the audience filter — slot into the existing audienceFilter state, do not create a new parallel state.
    AVOID: Hardcoding "A"/"B" — read the unique section values from allUsers if possible, fall back to ["A","B"].
  </action>
  <verify>npx vite build — 0 errors. Broadcast tab shows Section A/B/All selector. Count badge updates reactively.</verify>
  <done>Admin can select Section A, B, or All before sending a push. The recipient count badge reflects the selection live.</done>
</task>

<task type="auto">
  <name>Registro sync adoption metric in Insights</name>
  <files>src/components/AdminDashboard.jsx</files>
  <action>
    In fetchExtraAdminStats (or fetchInsightsRpcs around line 1092), add:
    ```js
    // Count profiles that have a non-null registroSync field synced at least once
    const { count: registroAdopters } = await supabase
      .from("user_profiles")
      .select("user_id", { count: "exact", head: true })
      .not("registro_sync", "is", null);
    ```
    Store in `registroAdopterCount` state (useState(null)).

    In Insights tab metric cards (after the push token card added in Plan 1.1), add:
    ```jsx
    <section className="admin-card admin-g-insights insights-metric-card">
      <h3><RefreshCw size={16} color="var(--violet)" /> Registro sync</h3>
      <strong className="insights-big-num">
        {registroAdopterCount != null && allUsers.length
          ? `${Math.round(registroAdopterCount / allUsers.length * 100)}%`
          : "—"}
      </strong>
      <span>of students synced at least once</span>
      <small>{registroAdopterCount ?? "—"} of {allUsers.length} users</small>
    </section>
    ```
    AVOID: Fetching the full profile rows — use `{ count: "exact", head: true }` to get only the count.
    AVOID: Crashing when allUsers is empty — guard with `allUsers.length` before dividing.

    If the `user_profiles` table uses a different column name for registro_sync, check
    `src/lib/registroSync.js` for the actual column name used in pushRegistroSync and use that.
  </action>
  <verify>npx vite build — 0 errors. Insights tab shows Registro sync adoption % card.</verify>
  <done>Insights tab shows "Registro sync X% — N of M users synced at least once".</done>
</task>

</tasks>

<verification>
After all tasks:
- [ ] `npx vite build` exits 0
- [ ] `npx vitest run` — all 1048 tests still pass
- [ ] Broadcast tab: Section selector present, count badge updates on change
- [ ] Insights tab: Registro sync adoption card renders with % or "—"
</verification>

<success_criteria>
- [ ] All 2 tasks verified
- [ ] No regressions
- [ ] Build clean
</success_criteria>
