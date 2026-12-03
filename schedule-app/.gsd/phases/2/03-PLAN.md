---
phase: 2
plan: 3
wave: 1
depends_on: []
files_modified:
  - src/components/AdminDashboard.jsx
  - src/styles/admin.css
autonomous: true

must_haves:
  truths:
    - "Insights tab shows a peak usage heatmap (hourly × daily grid) of active user counts"
    - "System tab shows the count of registered push tokens vs total users"
    - "Feature flag adoption table shows each flag's on/off state alongside its usage event count"
  artifacts:
    - "Heatmap is pure CSS grid — no charting library needed"
    - "Flag adoption data comes from existing feature_usage RPC already called in fetchInsightsRpcs"
---

# Plan 2.3: Insights Depth — Peak Hours Heatmap + Flag Adoption Table

<objective>
Two Insights tab additions that turn raw metrics into actionable intelligence:
1. Peak usage heatmap — a 7×24 (day × hour) grid showing when students are most active
2. Feature flag adoption table — correlate feature flags with actual usage event counts

Purpose: Heatmap helps time deploys/broadcasts; flag adoption surfaces dead flags that waste toggle overhead.
Output: Two new sections in the Insights tab, using data already fetched or fetchable with 1 new query.
</objective>

<context>
Load for context:
- src/components/AdminDashboard.jsx
  - lines 1092–1105: fetchInsightsRpcs (existing RPC calls)
  - lines 4868–4950: weekly-presence-workspace section (existing weekly heatmap area, if any)
  - lines 5064–5090: insights metric cards
  - lines 5327–5410: Feature switches section (FEATURE_FLAGS + REGISTRO_FLAGS arrays, flags state)
- src/styles/admin.css — existing insights card patterns
</context>

<tasks>

<task type="auto">
  <name>Peak usage heatmap</name>
  <files>src/components/AdminDashboard.jsx, src/styles/admin.css</files>
  <action>
    In fetchInsightsRpcs (or fetchExtraAdminStats), add a Supabase query for hourly activity:
    ```js
    // Aggregate user_sessions or audit_logs by day-of-week + hour
    const { data: hourlyData } = await supabase.rpc("get_hourly_activity_heatmap");
    // If RPC doesn't exist, fall back to querying audit_logs with date_trunc:
    // const { data: hourlyData } = await supabase
    //   .from("audit_logs")
    //   .select("created_at")
    //   .gte("created_at", new Date(Date.now() - 30*24*60*60*1000).toISOString());
    // Then aggregate client-side: group by [dayOfWeek, hour], count rows
    ```
    Store as `peakHeatmap` state: a 7×24 matrix (days 0–6, hours 0–23).

    Build the heatmap in JSX inside a new Insights section:
    ```jsx
    <section className="admin-card admin-span-all admin-g-insights insights-heatmap-card">
      <h3>Peak usage hours <small className="admin-subtext">Last 30 days · IST</small></h3>
      <div className="insights-heatmap-grid">
        {/* Hour labels */}
        {/* Day rows × Hour cells */}
        {["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((day, di) => (
          <div key={day} className="heatmap-row">
            <span className="heatmap-label">{day}</span>
            {Array.from({length: 24}, (_, hi) => {
              const val = peakHeatmap?.[di]?.[hi] ?? 0;
              const max = Math.max(1, ...peakHeatmap?.flat() ?? [1]);
              const intensity = Math.round(val / max * 5); // 0–5
              return <div key={hi} className={`heatmap-cell intensity-${intensity}`} title={`${day} ${hi}:00 — ${val} actions`} />;
            })}
          </div>
        ))}
      </div>
    </section>
    ```

    CSS for heatmap in admin.css:
    - `.insights-heatmap-grid`: `display: grid; gap: 3px;`
    - `.heatmap-row`: `display: flex; gap: 2px; align-items: center;`
    - `.heatmap-label`: `width: 32px; font-size: 10px; color: var(--muted); flex-shrink: 0;`
    - `.heatmap-cell`: `width: 14px; height: 14px; border-radius: 3px; background: var(--border);`
    - `.heatmap-cell.intensity-1` through `intensity-5`: progressively darker `var(--violet)` at 20%/40%/60%/80%/100% opacity

    AVOID: Fetching individual session rows — aggregate on the server via RPC or aggregate client-side from existing audit_logs data already in memory.
    AVOID: Crashing when peakHeatmap is null — render "Collecting data…" placeholder.
  </action>
  <verify>npx vite build — 0 errors. Insights tab shows a 7×24 colored heatmap grid.</verify>
  <done>Heatmap renders with day × hour cells colored by activity intensity. Hover tooltip shows exact count.</done>
</task>

<task type="auto">
  <name>Feature flag adoption table</name>
  <files>src/components/AdminDashboard.jsx, src/styles/admin.css</files>
  <action>
    The existing `featureUsageTrend` state (line 597) and fetchInsightsRpcs already fetch feature usage counts.
    Join this data with the FEATURE_FLAGS + REGISTRO_FLAGS + CORE_MODULES arrays:

    ```js
    // In the render, compute:
    const flagAdoptionRows = [
      ...FEATURE_FLAGS,
      ...REGISTRO_FLAGS,
      ...CORE_MODULES,
    ].map(f => ({
      key: f.key,
      label: f.label,
      enabled: flags[f.key] !== false,
      usageCount: featureUsageTrend.find(u => u.feature === f.key)?.count ?? null,
    })).sort((a, b) => (b.usageCount ?? -1) - (a.usageCount ?? -1));
    ```

    Render as a compact table inside a new Insights section:
    ```jsx
    <section className="admin-card admin-span-all admin-g-insights insights-flag-adoption">
      <h3><Flag size={16} color="var(--violet)" /> Feature flag adoption</h3>
      <p className="admin-subtext">Usage events in the last 30 days per feature. Zero events on an enabled flag may mean it's unused.</p>
      <div className="flag-adoption-table">
        {flagAdoptionRows.map(row => (
          <div key={row.key} className={`flag-adoption-row ${!row.enabled ? "is-off" : ""} ${row.enabled && row.usageCount === 0 ? "is-zero" : ""}`}>
            <span className="flag-adoption-label">{row.label}</span>
            <code className="flag-adoption-key">{row.key}</code>
            <span className={`flag-adoption-toggle ${row.enabled ? "is-on" : "is-off"}`}>{row.enabled ? "ON" : "OFF"}</span>
            <span className="flag-adoption-count">{row.usageCount ?? "—"} events</span>
          </div>
        ))}
      </div>
    </section>
    ```

    CSS:
    - `.flag-adoption-table`: `display: grid; gap: 2px;`
    - `.flag-adoption-row`: `display: grid; grid-template-columns: 1fr 160px 48px 80px; gap: 8px; padding: 6px 10px; border-radius: 6px; font-size: 12px; align-items: center;`
    - `.flag-adoption-row.is-off`: `opacity: 0.5;`
    - `.flag-adoption-row.is-zero`: `background: var(--amber-dim);` (enabled but zero usage)
    - `.flag-adoption-toggle.is-on`: `color: var(--live-text); font-weight: 700;`
    - `.flag-adoption-toggle.is-off`: `color: var(--muted);`
    - `.flag-adoption-count`: `text-align: right; color: var(--muted); font-family: var(--mono);`

    AVOID: Making a new DB fetch — reuse featureUsageTrend already fetched in fetchInsightsRpcs.
    AVOID: Crashing when featureUsageTrend is empty — show "—" for missing counts.
  </action>
  <verify>npx vite build — 0 errors. Insights tab shows flag adoption table sorted by usage count, amber highlight on enabled-but-zero flags.</verify>
  <done>Flag adoption table renders all feature flags with their usage counts. Enabled-but-zero flags are amber-highlighted as a prompt to review.</done>
</task>

</tasks>

<verification>
After all tasks:
- [ ] `npx vite build` exits 0
- [ ] `npx vitest run` — all tests pass
- [ ] Heatmap renders (or shows "Collecting data…" gracefully when data unavailable)
- [ ] Flag adoption table shows all flags sorted by usage count
- [ ] Amber highlight on enabled + zero-usage flags
</verification>

<success_criteria>
- [ ] All 2 tasks verified
- [ ] No regressions
- [ ] Build clean
</success_criteria>
