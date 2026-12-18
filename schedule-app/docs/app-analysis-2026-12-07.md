# TermFlow — App Analysis & Roadmap Suggestions (2026-12-07)

Follow-up to `docs/audit-2026-12-04.md`. That batch (security, reliability, a11y, GCal subscribe,
offline attendance queue, term-rollover wizard, placements, class-restored alerts) is **shipped**,
so this document only covers what is still open plus new ideas.

Deliberately **not** re-proposed: exam mode (removed on request), 5-hub IA restructure (dropped),
Lite edition (removed), New Relic (reverted), grade/CGPA tracker (skipped in the Dec 4 batch).

---

## 1. Health snapshot (measured today)

| Check | Result |
|---|---|
| Tests | ✅ 1209 / 1209 pass (133 files) |
| Build | ✅ green — precache **138 entries / 4.99 MB** |
| Lint | ❌ **25 errors** (was 0 after the Dec 4 batch) — 21 in `App.jsx`, 4 in new WIP files |
| Size hot-spots | `App.jsx` 4,446 lines / 93 `useState`; `AdminDashboard.jsx` 8,419 lines (Babel de-opts it: > 500 KB) |
| Surface | 160 components · 254 lib modules · 12 edge functions · 88 migrations |
| Prod ops | All 7 cron jobs green; cron-health timeout fixed today (a08609d) |
| Working tree | ~80 modified + ~20 new files uncommitted (private allocations, BidFlow milestones, placement backups, notification trace, UI work) |

---

## 2. Fix first (bugs found in this pass)

| # | Issue | Where | Fix |
|---|---|---|---|
| 1 | ✅ *fixed 2026-12-07* **Planner crashes for anyone with marked attendance.** `ATTENDANCE_TARGET` is used but its import was dropped in the uncommitted edit, so it throws `ReferenceError` as soon as `averageAttendance` is not null. | `src/components/StudentPlanner.jsx:315` | Restore the import from `../lib/studentPlanner.js`. It's only in the working tree, so fix it before the next commit. |
| 2 | **Lint regression to 25 errors.** 15 × `set-state-in-effect`, 4 × `refs`, 2 × `immutability` in `App.jsx`; plus `useStudentWriteSync`, `useCourseHubSync`, and an unused var in `TodayCommandCenter`. The earlier conditional-hook crash came from this same rule class. | `App.jsx`, `src/hooks/*` | Derive state during render or move it into the new hooks; add `npm run lint` to a pre-push / CI step so it can't drift again. |
| 3 | **Order-dependent tests.** `DesktopSidebar.test.js` (13) + `tabletNotifications.test.jsx` (1) fail when `src/components` runs alone but pass in the full suite, so they depend on state leaked from other files. | `src/components/*.test.*` | Reset the shared module state / `matchMedia` mocks in each file's `beforeEach`. |
| 4 | **Migration version clash risk.** Several Dec 7 migrations were written by hand. Two already shared `20261207120000` (fixed today by renaming). | `supabase/migrations` | Add a tiny test/script asserting unique version prefixes. |
| 5 | **Pet ledger-guard migration (Oct 20) may never have been applied.** It was not applied as of the Oct 20 notes; prod wasn't re-checked in this pass. | `supabase/migrations` | Check prod; then apply it or delete it, so the repo and prod agree. |
| 6 | **Large uncommitted working tree.** Five features are in flight together; one bad file (see #1) blocks all of them. | repo | Commit in feature slices (allocation · BidFlow milestones · placement backup · notification trace · UI polish). |

---

## 3. Improvements

### 3.1 Reliability & ops
- **Cron history heap stays at 228 MB** after the purge (25k live rows). Queries are fast now, but the
  table never shrinks. Ask Supabase support for a one-off `VACUUM FULL cron.job_run_details`, or
  accept it; the daily cleanup keeps it from growing further.
- **Timetable feed depends on the Apps Script cold start** (2–15 s). Store the last good feed in
  Supabase Storage or a table on each publish, and serve it first (stale-while-revalidate) so a
  slow Google script never blanks the app or fires a health alert.
- **Push delivery dashboard:** `health_alert` rows show `no_subscription` for a recipient. Show
  "recipient has no device" in the admin Alert Recipients panel instead of failing silently.
- **Sentry on Vercel:** confirm the DSN env vars are set in Vercel (only `.env.local` was confirmed).

### 3.2 Code health
- **Finish breaking up `App.jsx`.** Move the 93 `useState`s into domain hooks (`useSchedule`,
  `useNotifications`, `useSocial`, `useAttendance`). This also fixes most of the lint errors
  above and the full re-render every minute.
- **Split admin into its own entry** (`docs/admin-portal-split-plan.md`, already planned). An
  8.4k-line component that Babel de-opts is the largest maintenance risk in the repo.
- **Dead CSS:** ~720 likely-unused selectors. Run PurgeCSS in report mode and delete them in
  reviewed batches.
- **Test gaps still open:** `friends.js` (`findFreeSlots`, `findGroupFreeSlots`), `insights.js`,
  `status.js`, `push.js`.

### 3.3 Performance
- Precache is 4.99 MB. Lazy-load pet art and the Diwali/seasonal components, which still load
  eagerly, and keep seasonal assets out of precache (cache them at runtime instead).
- Pass stable props to `Timeline` (inline JSX props defeat its `memo`).
- Measure on a production build. Dev mode overstates lag by about 10×.

### 3.4 UX & accessibility
- **Desktop modal pass.** The calendar dialog was stuck at 600 px on laptops (fixed today). Other
  dialogs likely share the same narrow fixed width (worth checking `ScheduleModal`, mess menu,
  notification settings, board composer). Use one `--modal-w-desktop` scale with two-column layouts where the content allows.
- **A11y leftovers:** swipe-only notification dismiss needs a visible button; keyboard support for
  assignment rows; five dialogs still hand-roll focus traps instead of `useDialog`.
- **Stale "New" badges:** give every badge an `until` date (supported since the Dec 4 batch) and
  remove the expired ones.
- **Empty and first-run states:** Planner, Placements and Split open empty for new users. Add a
  one-line "how to start" with a sample or a call to action in each.

---

## 4. New feature ideas

Ranked by value ÷ effort. None of these exist in the codebase today.

| Rank | Feature | What it does | Builds on | Effort |
|---|---|---|---|---|
| 1 | **After-class attendance check-in push** ✅ *built 2026-12-07* | Opt-in push when a class ends with Present / Absent actions; the tap writes through the offline attendance queue. (Reminders fire *before* class, so the buttons live on a separate post-class push.) | class-reminders, `pushPresentation.ts`, `attendanceQueue.js` | S |
| 2 | ~~Free room finder~~ ⚠️ *on hold* | The timetable only uses two real rooms (A01, A02); the rest are blank, "Zoho" or faculty names. Only worth doing if a full campus room list is available. | — | — |
| 3 | **Deadlines in the calendar subscription** ⚠️ *bigger than it looked* | The live ICS feed is anonymous (the URL carries only course codes), so personal deadlines need a per-user secret feed token (table + revoke UI + server key on Vercel). Placements are device-only today. Cheaper option: add deadlines to the one-off **.ics download**. | `api/calendar.js`, assignments, placements | M (live) / S (download) |
| 4 | **Sunday "your week" push** | One weekly digest: class count per day, deadlines, attendance-risk courses, friends' free overlaps. | daily-summary path, `studentPlanner.js` | S |
| 5 | **Ask TermFlow (natural-language query)** | In the command palette: "when's my next FRA class?", "am I free Thu 3pm?", "who's free with me tomorrow?". Answers from local data first, with an optional LLM fallback through an edge function. | `CommandPalette.jsx`, `friends.js` | M |
| 6 | **Club & committee events** | Committees post events (time, venue, RSVP, add to calendar). They appear in Today and Week views and get reminder pushes like meetups. | meetups + board infra | M |
| 7 | **Focus timer → pet XP** | Pomodoro-style study sessions that feed companion XP and streaks. Gives the pet a productive purpose. | pet XP ledger | S–M |
| 8 | ~~Lost & Found on Campus Board~~ | **Already exists**: Lost and Found post types, resolve, 30-day expiry and lost↔found matching (Board v2). Listed by mistake. | — | — |
| 9 | **Previous-term archive** | Read-only access to past terms' timetable, attendance and Wrapped (the allocation cutover doc already mentions this). | term rollover, Wrapped | M |
| 10 | **Placement Tracker integration** | Sync Gmail-parsed placement mails (separate Tracker project) into the Placements view and deadlines. | Placements page, Tracker plan | M–L |
| 11 | **Admin "view as student" + `?asOf=` time travel** | Already designed in the admin-portal plan; makes support and QA much faster. | admin split | M |

**Quick wins:** #1 is built. #2 is on hold, #3 needs a design decision, and #8 already exists. Next-best small items: #4 (Sunday digest), #7 (focus timer).

---

## 5. Recommended order

1. **Today:** bug #1 (Planner crash), then commit the working tree in slices (#6).
2. **This week:** lint back to 0 + CI gate (#2), flaky tests (#3), migration-uniqueness check (#4).
3. **Before next term:** deploy the check-in push (rank 1), decide on rank 3, then ranks 4 and 7, and the desktop modal pass.
4. **Next term:** `App.jsx` hook extraction → admin portal split → Ask TermFlow / club events.
