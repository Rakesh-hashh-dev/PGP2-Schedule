# Term VI rollover — design

Source sheet: "TERM VI SCHEDULE (2025-27 BATCH)" (`1H69o0MKst_-Wqv3axAOckOxUrUOpMY23BZYwb1Km8uI`), received 2026-12-18.
Read via the Drive connector (the Sheets connector cannot open it).

**Status 2026-12-18: Phase 1 (merged V+VI feed) BUILT, not deployed.**
- `google_apps_script.js`: `SOURCES` [V, VI] merged build (code collisions throw), `TERM_END` pins TERM to Term V, `NEXT_TERMS` metadata, per-source year rollover (`termDate`) + Day-column warning, `CODE_ALIASES {FINTECH:'FT'}`, `TAB_ALIASES` + title-row match for roster tabs, Class-Allotment-driven Single sections, CLASHING notes stripped, REPUBLIC → holiday, DISTRIBUTION → event. Mid-terms deliberately stay type "class" (ExamsPanel filters them by code).
- `src/data/areas.js`: Term VI codes. `scripts/generate-snapshot.mjs`: `SNAPSHOT_FEED_FILE` env for dry runs. `scripts/schedule-feed-check.cjs`: 5 Term VI tests (12/12 pass, `node --test`). `sheet.test.js` end-term test bounded to its window.
- Verified with a local harness that runs the real script against xlsx exports of both sheets: Term V output identical except the stray A/B rows of CRM/SCA/AOA/SDM now arrive as Single (the app already repaired exactly those client-side). Merged feed: 1203 entries, 44 courses, 308 students, all 19 Term VI rosters mapped. Full suite 1248/1248, lint 0 errors, build OK on the merged snapshot.
- SM-20/MAA-20 (9 Feb, Single row): left as the sheet has them (user: the sheet will be corrected; the live feed picks it up within ~10 min). Until then, "Single" means everyone in SM/MAA sees them.

### Go-live steps (Phase 1)
1. Commit + push the app (Dec-17 release + this) → Vercel deploy; app must be live before the feed changes (Dec-17 release order).
2. In the ORIGINAL feed's Apps Script project (the FEED_URL deployment): paste the repo `google_apps_script.js`; set Script Properties `ALLOCATION_IMPORT_URL` = `https://fzhfbttlbfpnwhempyav.supabase.co/functions/v1/import-student-allocations`, `ALLOCATION_IMPORT_KEY` = value in `schedule-app/.env.allocation`.
3. Run `resetChangeTracking()`, then `buildAndCache()` (authorise access to the Term VI sheet when asked). The first build has no baseline, so nothing is announced; it also imports the V+VI roster privately.
4. Deploy → Manage deployments → edit the existing deployment → New version (URL unchanged). Run `installTrigger()` if the 10-min trigger is missing.
5. Verify: feed shows `NEXT_TERMS` + 1203 entries; a test account gets its Term VI courses added automatically.

### Phase 2 (~22 Dec), still to build
Archive Term V (filter the archive to dates ≤ 2026-12-20 and Term V codes — the live snapshot now contains Term VI too), drop Term V from `SOURCES`, `TERM_START`/`TERM_END` → Term VI, `TERM.number` "VI", stale-guard tweak (keep codes in the new legend, skip onboarding), `resetChangeTracking()` again.

## 1. What arrived

| | Term V (live) | Term VI (new) |
|---|---|---|
| Dates | 5 Sep – 20 Dec 2026 | 21 Dec 2026 (registration) → classes 22 Dec – 13 Feb 2027; rows run to 18 Feb (end-term week?) |
| Courses | 27 | **19** — 7 two-section (A/B), 12 single-section |
| Section model | A / B / Single | **A / B / Single — unchanged** |
| Slots | 8 slots | same 8 slots, same times |
| Tabs | Schedule, Faculty Details, CR Details, Class Allotment, per-course rosters | same, plus "Group E-Mail ID" |
| Rooms | per course | Class Allotment: A01 / A02 per course |

Two-section: SM, Chanakya, SA, MAA, TOC, LM, FRM.
Single: STM, QSC, IMC, BSDM, AIM, OSCA, FT, DE, CSRM, RMDP, MOS, SS.
All 19 roster tabs have a filled Section column (Term V's blank-section problem is gone).

Because the section model is unchanged, the A/B hardwiring (the biggest risk in the old runbook) does not need to change.

## 2. Parser gaps (`google_apps_script.js`) — must fix before go-live

| # | Problem in the sheet | Effect with today's parser | Fix |
|---|---|---|---|
| P1 | Jan/Feb dates are stored as **2026**-01-01 … 2026-02-18 (the admin typed "1-Jan" during 2026) | every January/February class lands a year in the past → term looks like it ends 22 Dec | Year rollover in `parseDate`: a date before `TERM_START` gets +1 year; then check it against the Day column (sheet says "Fri" for 1-Jan; 2027-01-01 is a Friday, 2026-01-01 was a Thursday) and **throw** on a mismatch |
| P2 | `FinTech-1…10` in the grid, but the course code is `FT` everywhere else | FinTech treated as a holiday banner; FT shows no classes | `CODE_ALIASES = { FINTECH: 'FT' }` |
| P3 | Roster tab is named "Sports Analytics", but the code is `SA` | enrolments keyed `"Sports Analytics"` → SA students get no SA allocation | Map tab name → code via a `TAB_ALIASES` table (or match the tab's row-1 title against the legend name) |
| P4 | Single-section courses placed in an A/B row: IMC-7 (3 Jan, B), RMDP-7 (3 Feb, A), AIM-3 (19 Jan, B), QSC-8 (5 Feb, B), MOS-19 (12 Feb, B) | emitted as section A/B → invisible to the course's "Single" students | Normalise: if a code's Class Allotment says Single, emit `Single` whatever the row. Generic, no per-cell hacks |
| P5 | SM-20 + MAA-20 on 9 Feb sit in the **Single** row; Section A has no session 20 for either | Section A students miss their last SM/MAA class | See decision D2 |
| P6 | `MAA MID TERM`, `OSCA MID TERM`, `FRM MID TERM`, `CSRM MID TERM` | "MID TERM" isn't an exam keyword → MAA/OSCA/FRM/CSRM **classes** with session "MID TERM" | Add `MID ?TERM` to the exam regex in `classify` |
| P7 | `REPUBLIC DAY`, `BOOK DISTRIBUTION (3 PM to 5.30 PM)` | Republic Day → holiday through the fallback (OK). Book distribution → a "holiday" called BOOK… | Add REPUBLIC to the holiday regex; DISTRIBUTION to the event/exam regex next to REGISTRATION |
| P8 | Cells carry `CLASHING (3,57,122,…)` / `(26,35,…) CLASHING`, and `Guest Session` / `Presentation` tags | the clash list ends up in the session text students see | Strip the `CLASHING` group (those numbers are student serials — never ship them). Keep Guest/Presentation tags |
| P9 | Spacing variants `BSDM - 1`, `IMC- 11`; typos `Atul Kumar0`, `Hrashad` | code parse OK; typos shown in session text | Faculty comes from the legend anyway; trim the parenthetical prof from session if we want it clean (optional) |

Areas: the sheet uses `F & A` and `STM & OB&HR`. Rebuild `src/data/areas.js` from Faculty Details (normalise `F & A` → `F&A`; BSDM → `STM`).

## 3. Sheet issues to send back to the admin office

The code tolerates these, but the sheet should be corrected:
1. SM-20 and MAA-20 on 9 Feb are in the Single Section row — are these Section A's sessions?
2. CSRM has 22 numbered sessions (CSRM-19 appears three times: 12 Feb, then twice on 13 Feb). BSDM-10 appears twice (6 Feb and 13 Feb).
3. Five single-section sessions are in Section A/B rows (list in P4).
4. Jan/Feb dates carry the year 2026.
5. End-term exam dates (14–18 Feb is empty) — needed for `END_TERM_WINDOW`.

## 4. Release plan — merged with the pending Dec-17 release

The Dec-17 release (private student allocation) changes **how rosters reach the app**: rosters move out of the public feed into the private `import-student-allocations` → `student-allocation` path, keyed by `TERM_START`. Steps 1–2 are already live in prod. So instead of seeding the Term V roster now and the Term VI one 3 days later, **seed only once, straight into Term VI**:

1. **Parser fixes** P1–P8 in `google_apps_script.js` + tests (fixtures from this sheet), `TERM_START = '2026-12-21'`, `SHEET_ID` → new sheet, `TERM_YEAR` retired in favour of the rollover rule.
2. **Term-specific hacks**: `SINGLE_SECTION_CODES` (scheduleNormalize.js) → the 12 single codes; `END_TERM_WINDOW` → admin's end-term dates; `areas.js` rebuilt; `CODE_ALIASES`.
3. **Archive Term V**: `src/data/archive/term5.js` + `ARCHIVED_TERMS` entry (generated by the admin Term Rollover wizard).
4. **New Apps Script deployment** for the Term VI sheet (re-paste the full repo script, per the Term V drift lesson) → run the private roster import → verify allocation counts against §1 (e.g. SM A 70 / B 70).
5. **Snapshot**: point the feed at the new deployment, `npm run snapshot`, `TERM.number = "VI"`, run wizard pre-flight (expect 0 errors).
6. **Reset change tracking**: `resetChangeTracking()` + `delete from schedule_snapshots where id='latest'` — otherwise everyone gets "~350 classes added".
7. **Commit in split commits** (Dec-17 release first, then Term VI), push → Vercel deploy → confirm the service worker activates.
8. **Verify**: test account gets re-onboarding with "pull from timetable" pre-filled; Term V browsable in the switcher; 22 Dec 08:00 SM-1/MAA-1 appear for the right sections.
9. Disable the old Term V Apps Script deployments.

**Timing:** Term V ends Sun 20 Dec. Registration Mon 21 Dec, first class Tue 22 Dec 08:00. Target: built and tested by the 20th, cut over the evening of the 20th (or the morning of the 21st — registration day has no classes, so this is the safest window).

## 4b. Chosen approach (user, 2026-12-18): merged V+VI timeline, archive V around 22 Dec

The user picked option 3: until ~22 Dec, students see **one timeline containing both terms**: Term V's last end-terms (18–20 Dec: MDT, CRM, FISM, DSC, BAV, SP) followed by Term VI from 21 Dec. Term V is archived afterwards.

Why this is cheap here: **no course code appears in both terms** (V: BAV…EF, VI: SM…SS), so one `enrolled` map and one legend can hold both terms without ambiguity.

**Merge in the feed, not the app (recommended).** `class-reminders` and `schedule-diff` read `FEED_URL` on the server. If only the app merged, the 22 Dec 08:00 push reminders would not fire. So the Apps Script reads both sheets:

- Phase 1 — **Bridge (now → ~22 Dec)**
  - `SHEET_IDS = [TERM_V, TERM_VI]`: the parser runs per sheet (each with its own year rule) and concatenates `CLASSES`, merges `LEGEND`, and unions the rosters.
  - `TERM` stays `{ number: "V", start: "2026-09-05" }`, and `end` is extended to Term VI's last date. The allocation key (`TERM_START`) is unchanged, so the private import simply carries V + VI courses.
  - Students need no action: the existing roster reconciliation (`applyRosterAllocation`, which adds courses the roster gained) adds each student's Term VI courses automatically once their allocation is verified. No re-onboarding.
  - `resetChangeTracking()` right after the first merged build, so ~350 Term VI classes aren't announced as "added".
- Phase 2 — **Archive V (~22 Dec)**
  - Archive Term V (wizard), drop the Term V sheet from `SHEET_IDS`, set `TERM = VI` (start 2026-12-21), `TERM_START = '2026-12-21'`, re-import the Term VI roster, snapshot, and reset change tracking again.
  - **Guard tweak:** today the stale-enrolment guard wipes everything and forces onboarding when the term flips. During the bridge students already hold their Term VI courses, so the guard should keep the codes that exist in the new legend, move the Term V codes to `_archivedCourses`, and **skip onboarding** when any courses remain.

Also affected in phase 1: Wrapped and term-progress use `TERM.start/end`, so the bar would stretch to February. Pin Wrapped/progress to Term V's own end (20 Dec) while the bridge is live. Attendance is date-keyed, so no change is needed there.

## 5. Decisions needed

- **D1 — Cutover moment.** Evening of 20 Dec vs morning of 21 Dec (registration day). *Recommend 21 Dec morning*: Term V's last day stays intact, and nothing is missed because the first class is on the 22nd.
- **D2 — SM-20 / MAA-20 in the Single row.** (a) Ask the admin and fix the sheet *(recommended)*; (b) auto-assign to the section missing that session number; (c) patch with an admin class override after go-live.
- **D3 — Clash notes.** Strip them *(recommended)*, or turn them into a small "admin-flagged clash" badge on the session (without the numbers).
  - **Decided 2026-12-19: per-student suggestions.** The numbers are Registration Id serials (3 = 2025MBA003). The feed still strips them from the text, but resolves each to a student (MBA prefix wins over PhD ids; only kept when the student is in that course + section) and sends private `clashFlags` with the roster import (`student_allocation_rosters.clash_flags`). The app shows a "Move to Sec B" card; accepted moves live in `profiles.courses._sessionMoves` and class-reminders honours them (`src/lib/sessionMoves.js`).
- **D4 — Onboarding redesign** (deferred since Aug "until the new sheet arrives"). Every student re-onboards at this cutover. Options: (a) ship as-is; the private allocation pre-fills courses, so most students tap once *(recommended given 3 days)*; (b) lighter flow with search/filter, after go-live as a follow-up.
- **D5 — Seed Term V at all?** *Recommend no*: seed Term VI directly in step 4. Term V students keep their saved enrolment for the last 2 days.
