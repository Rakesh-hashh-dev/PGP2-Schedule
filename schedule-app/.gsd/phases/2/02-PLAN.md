---
phase: 2
plan: 2
wave: 1
depends_on: []
files_modified:
  - src/components/AdminDashboard.jsx
  - src/styles/admin.css
autonomous: true

must_haves:
  truths:
    - "Schedule tab has a 'Bulk time-shift' panel that shifts ALL classes of a chosen course by ±N minutes"
    - "A conflict detector runs before any new override is saved and warns if a time/room clash exists"
    - "Holiday import accepts a CSV drop (date, label columns) and bulk-applies holiday cancellations"
  artifacts:
    - "No new DB tables — all three features write to existing overrides/holiday mechanism"
---

# Plan 2.2: Schedule Tab — Bulk Time-Shift, Conflict Detector, Holiday CSV Import

<objective>
Three schedule-management power tools that reduce repetitive one-by-one edits:
1. Bulk time-shift — move all sessions of a course ±N minutes from a given date
2. Conflict detector — warn admin before saving overrides that clash with another class
3. Holiday CSV import — paste/upload a CSV of dates to cancel as holidays in bulk

Purpose: Current schedule editing is session-by-session; these batch operations save hours of admin work per term.
Output: Three new panels in the Schedule tab (class section), all writing to existing override structure.
</objective>

<context>
Load for context:
- src/components/AdminDashboard.jsx
  - lines 3088–3215: schedule-ops-overview and schedule-action-card sections
  - lines 3215–3340: schedule-bulk-tools section (CSV import area, stale purge)
  - lines 1478–1490: purgeStaleOverrides and applyHolidayCancel patterns
  - lines 3103–3140: existing holiday cancel and room relocation panels
- src/lib/overrides.js — buildOverrideAdds, buildOverrideCancels patterns
- src/styles/admin.css — existing sched-range-btn, sched-bulk-btn patterns
</context>

<tasks>

<task type="auto">
  <name>Bulk course time-shift panel</name>
  <files>src/components/AdminDashboard.jsx</files>
  <action>
    Add state variables:
    ```js
    const [shiftCourseCode, setShiftCourseCode] = useState("");
    const [shiftMinutes, setShiftMinutes] = useState(0);
    const [shiftFromDate, setShiftFromDate] = useState("");
    ```

    Add a new `<section>` in the schedule bulk-tools area (after the existing holiday cancel section):
    ```jsx
    <section className="admin-card admin-span-all admin-g-schedule schedule-action-card schedule-time-shift">
      <h3>Bulk time-shift a course</h3>
      <p className="admin-subtext">Move all sessions of a course forward or back by N minutes, from a given date onwards.</p>
      <div className="admin-field-row">
        <select className="admin-input" value={shiftCourseCode} onChange={e => setShiftCourseCode(e.target.value)}>
          <option value="">Pick course…</option>
          {[...new Set(activeClasses.map(c => c.code))].sort().map(code => (
            <option key={code} value={code}>{code}</option>
          ))}
        </select>
        <input type="number" className="admin-input" style={{width: 90}} value={shiftMinutes}
          onChange={e => setShiftMinutes(Number(e.target.value))} placeholder="±min" min={-120} max={120} />
        <label style={{fontSize:12,color:"var(--muted)"}}>from</label>
        <input type="date" className="admin-input" value={shiftFromDate} onChange={e => setShiftFromDate(e.target.value)} />
        <button className="admin-btn primary sched-range-btn" disabled={!shiftCourseCode || !shiftMinutes || !shiftFromDate}
          onClick={applyBulkTimeShift}>
          Apply shift
        </button>
      </div>
    </section>
    ```

    Implement `applyBulkTimeShift`:
    - Filter `activeClasses` to sessions where `c.code === shiftCourseCode && c.date >= shiftFromDate`
    - For each, build a time-override entry that adjusts `c.startTime` and `c.endTime` by `shiftMinutes`
    - Write these as overrides using the existing override mechanism (match pattern of handleAddRoomOverride)
    - Show a confirmation first via requestAdminConfirmation with count of affected sessions
    AVOID: Mutating the CLASSES array directly — write to the overrides collection only.
    AVOID: Time arithmetic bugs — parse HH:MM, add minutes, handle overflow past midnight.
  </action>
  <verify>npx vite build — 0 errors. Picking a course + ±30min + date and clicking "Apply shift" shows confirmation then writes overrides.</verify>
  <done>All future sessions of the selected course from the given date have their start/end shifted by the specified minutes.</done>
</task>

<task type="auto">
  <name>Conflict detector + Holiday CSV import</name>
  <files>src/components/AdminDashboard.jsx, src/styles/admin.css</files>
  <action>
    **Conflict detector:**
    Add a `detectConflicts(newOverride, existingClasses)` helper:
    ```js
    function detectConflicts(override, classes) {
      return classes.filter(c =>
        c.date === override.date &&
        c.room === override.room &&
        c.code !== override.code &&
        timeRangesOverlap(c.startTime, c.endTime, override.startTime, override.endTime)
      );
    }
    function timeRangesOverlap(s1, e1, s2, e2) {
      const toMin = t => { const [h,m] = t.split(":").map(Number); return h*60+m; };
      return toMin(s1) < toMin(e2) && toMin(s2) < toMin(e1);
    }
    ```
    Call `detectConflicts` inside `handleAddOverride` and `handleAddRoomOverride` before saving.
    If conflicts found, show an inline warning:
    ```jsx
    {conflictWarnings.length > 0 && (
      <div className="admin-conflict-warn" role="alert">
        ⚠️ Room conflict: {conflictWarnings.map(c => `${c.code} ${c.startTime}–${c.endTime}`).join(", ")}
      </div>
    )}
    ```
    Add state: `const [conflictWarnings, setConflictWarnings] = useState([]);`
    Add CSS: `.admin-conflict-warn { padding: 8px 12px; border-radius: 8px; background: var(--amber-dim); color: var(--amber-text); font-size: 12px; font-weight: 600; margin: 6px 0; }`

    **Holiday CSV import:**
    In the schedule-bulk-tools section, add a CSV textarea + parse button:
    ```jsx
    <div className="system-subsection">
      <div className="system-subhead"><span className="system-kicker">Holiday CSV import</span></div>
      <textarea className="admin-textarea" rows={4} placeholder={"date,label\n2025-01-14,Makar Sankranti\n2025-01-26,Republic Day"}
        value={holidayCsvInput} onChange={e => setHolidayCsvInput(e.target.value)} />
      <button className="admin-btn primary sched-range-btn" onClick={applyHolidayCsv} disabled={!holidayCsvInput.trim()}>
        <XCircle size={14} /> Import & cancel all
      </button>
    </div>
    ```
    Add state: `const [holidayCsvInput, setHolidayCsvInput] = useState("");`
    Implement `applyHolidayCsv`:
    - Parse CSV lines: skip header row if first cell is "date", then split each line on ","
    - For each valid `YYYY-MM-DD` date, call existing `applyHolidayCancel` logic for that date
    - Show summary: "Cancelled N holiday dates"
    AVOID: Using a CSV library — split on newlines then commas, that's sufficient for this controlled format.
    AVOID: Silently skipping bad dates — collect parse errors and show them to the admin.
  </action>
  <verify>npx vite build — 0 errors. Creating a room override where another class exists in same room+time shows conflict warning. Pasting 3 holiday dates CSV and clicking import cancels all 3.</verify>
  <done>Conflict warning appears inline before saving a clashing override. Holiday CSV import processes multiple dates in one action.</done>
</task>

</tasks>

<verification>
After all tasks:
- [ ] `npx vite build` exits 0
- [ ] `npx vitest run` — all tests pass
- [ ] Time-shift panel renders, confirmation fires before applying
- [ ] Conflict detector warns on room+time clashes
- [ ] Holiday CSV import parses and cancels multiple dates
</verification>

<success_criteria>
- [ ] All 2 tasks verified
- [ ] No regressions in existing schedule override flow
- [ ] Build clean
</success_criteria>
