---
phase: 2
plan: 1
wave: 1
depends_on: []
files_modified:
  - src/components/AdminDashboard.jsx
  - src/styles/admin.css
autonomous: true

must_haves:
  truths:
    - "System tab shows a visual before/after JSON diff when admin clicks 'Review staged changes'"
    - "Diff highlights added keys in green, removed in red, changed values in amber"
    - "Diff renders in a scrollable panel inside the existing review modal, not as raw JSON"
  artifacts:
    - "No new library needed — implement diff as a pure recursive JS function"
---

# Plan 2.1: Config Diff Viewer (Staged Changes Preview)

<objective>
Replace the raw-JSON "Review staged changes" panel with a structured before/after diff view.
Admins currently see a wall of JSON — this gives them a human-readable change summary
before every deploy.

Purpose: Catch accidental flag changes (e.g. disabling attendance module) before they go live.
Output: Diff panel inside existing review modal/drawer showing changed keys with before→after values.
</objective>

<context>
Load for context:
- src/components/AdminDashboard.jsx
  - lines 1236–1270: openReviewChanges function and review modal state
  - lines 2265–2280: purgeStaleConfig (for reference on flags diff pattern)
  - lines 5218: system-ops-actions bar ("Review staged changes" button)
- src/styles/admin.css — existing modal/panel patterns to match
</context>

<tasks>

<task type="auto">
  <name>Build pure-JS config diff helper</name>
  <files>src/components/AdminDashboard.jsx</files>
  <action>
    Add a pure function `diffFlags(live, staged)` near the top of the AdminDashboard component
    (before the JSX return, alongside other utility functions):

    ```js
    function diffFlags(live = {}, staged = {}) {
      const allKeys = new Set([...Object.keys(live), ...Object.keys(staged)]);
      const added = [], removed = [], changed = [];
      for (const k of allKeys) {
        const lv = live[k], sv = staged[k];
        if (!(k in live)) added.push({ key: k, next: sv });
        else if (!(k in staged)) removed.push({ key: k, prev: lv });
        else if (JSON.stringify(lv) !== JSON.stringify(sv)) changed.push({ key: k, prev: lv, next: sv });
      }
      return { added, removed, changed, total: added.length + removed.length + changed.length };
    }
    ```

    This function handles nested values by JSON-serializing them for comparison.
    Call it as: `const diff = diffFlags(originalFlags, flags)` in the openReviewChanges function
    and store the result in a `stagedDiff` state variable (useState(null)).
    AVOID: Deep recursive diffing of nested objects beyond 1 level — flatten nested values to their
    JSON string representation for display. Keeps the function simple and testable.
  </action>
  <verify>npx vite build — 0 errors. `diffFlags({a:1},{a:2,b:3})` returns `changed:[{key:"a",...}], added:[{key:"b",...}]`.</verify>
  <done>diffFlags function exists and correctly identifies added/removed/changed keys between two flag objects.</done>
</task>

<task type="auto">
  <name>Render diff panel in review modal</name>
  <files>src/components/AdminDashboard.jsx, src/styles/admin.css</files>
  <action>
    In the review-changes modal/drawer (find where openReviewChanges sets state and where the modal JSX renders),
    replace or augment the raw JSON display with a structured diff panel:

    ```jsx
    {stagedDiff && (
      <div className="config-diff-panel">
        {stagedDiff.total === 0 && <p className="admin-subtext">No changes staged.</p>}
        {stagedDiff.added.map(({ key, next }) => (
          <div key={key} className="config-diff-row is-added">
            <span className="config-diff-key">{key}</span>
            <span className="config-diff-arrow">+</span>
            <span className="config-diff-val">{JSON.stringify(next)}</span>
          </div>
        ))}
        {stagedDiff.removed.map(({ key, prev }) => (
          <div key={key} className="config-diff-row is-removed">
            <span className="config-diff-key">{key}</span>
            <span className="config-diff-arrow">−</span>
            <span className="config-diff-val">{JSON.stringify(prev)}</span>
          </div>
        ))}
        {stagedDiff.changed.map(({ key, prev, next }) => (
          <div key={key} className="config-diff-row is-changed">
            <span className="config-diff-key">{key}</span>
            <span className="config-diff-prev">{JSON.stringify(prev)}</span>
            <span className="config-diff-arrow">→</span>
            <span className="config-diff-next">{JSON.stringify(next)}</span>
          </div>
        ))}
      </div>
    )}
    ```

    In admin.css, add styles for the diff panel:
    - `.config-diff-panel`: scrollable, `max-height: 420px; overflow-y: auto; font-family: var(--mono); font-size: 12px; display: grid; gap: 2px;`
    - `.config-diff-row`: flex row, `padding: 5px 8px; border-radius: 6px; align-items: baseline; gap: 8px;`
    - `.config-diff-row.is-added`: `background: rgba(31,169,113,.10); color: var(--live-text);`
    - `.config-diff-row.is-removed`: `background: rgba(192,57,43,.08); color: var(--danger);`
    - `.config-diff-row.is-changed`: `background: rgba(201,136,43,.10);`
    - `.config-diff-prev`: `text-decoration: line-through; color: var(--muted); flex-shrink: 0;`
    - `.config-diff-next`: `color: var(--amber-text); flex-shrink: 0;`
    - `.config-diff-key`: `font-weight: 700; min-width: 180px; flex-shrink: 0;`
    - `.config-diff-arrow`: `color: var(--muted); flex-shrink: 0;`

    AVOID: Removing the existing "export as JSON" fallback — keep it as a secondary "Show raw JSON" toggle.
  </action>
  <verify>npx vite build — 0 errors. Clicking "Review staged changes" after editing a flag shows the diff panel with color-coded rows.</verify>
  <done>Review modal shows human-readable diff: green rows for additions, red for removals, amber for changes. Raw JSON still accessible via toggle.</done>
</task>

</tasks>

<verification>
After all tasks:
- [ ] `npx vite build` exits 0
- [ ] `npx vitest run` — all tests pass
- [ ] Changing a flag then clicking "Review staged changes" shows color-coded diff rows
- [ ] Zero-change state shows "No changes staged"
- [ ] Raw JSON toggle still present
</verification>

<success_criteria>
- [ ] All 2 tasks verified
- [ ] No regressions
- [ ] Build clean
</success_criteria>
