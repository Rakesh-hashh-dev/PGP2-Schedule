# Admin tools CRM: plan

Written 2026-12-24. Status: **decisions made 2026-12-24. Mockups next; nothing is built.**

**Fixed rule:** no existing admin feature is removed. All 112 are listed in `admin-feature-inventory.md`, and the admin inside the app stays too: both are kept (decided 25 December).

## What it should fix

Today everything lives in nine tabs of long scrolling cards, inside one 8,450-line file. Finding a student, seeing their history and acting on it means moving between tabs.

What the admin log shows (last 60 days):

- There are **2 admins, both superadmins**. So no team features are planned beyond the ones that already exist.
- **The timetable is the daily job:** class edits, cancellations, exam marks and publishing are the most frequent real tasks.
- Student lookups come next. The mess menu and BidFlow are occasional.
- **2,251 of 2,481 log entries are admins using the student app themselves**, which buries the real admin activity.

So the timetable and students come first, and the "CRM" part is the student page and the inbox.

## Layout

Left menu on a laptop. On a phone, a bottom bar with Home, Timetable, Students, Inbox and More.

| Section | What it holds | Inventory rows |
|---|---|---|
| **Home** | What needs attention, today's class changes, scheduled items, handoff notes, recent admin activity | 1–10 |
| **Timetable** | Day view, class editing, bulk tools, overrides, conflicts, term rollover | 33–49 |
| **Students** | Directory, bulk actions, one page per student | 11–27 |
| **Inbox** | Feedback, reports and live statuses in one list | 28–32 |
| **Messages** | Banner, push, flash toast, scheduled queue, delivery checks | 50–60 |
| **App** | Features, menus, themes, What's New, mess menu, BidFlow, companion, media | 61–73 |
| **Reports** | Usage, adoption, attendance, health, record search, audit trail | 74–83 |
| **Settings** | Roles, maintenance, danger zone, backup, history, Time Machine | 84–92 |

Rows 93–100 (search, shortcuts, drafts, publishing, roles) work on every page. Rows 101–105 stay in the student app. Rows 106–109 (the control center banner) are at the top of Home. Row 110 belongs to Timetable, 111 to Reports, 112 to every page.

## The five main pieces

1. **Student page.** One page with its own link. The top shows name, section, last seen and status, with all actions in one menu. Below it:
   - Overview: courses, today's classes, devices
   - History: feedback, reports, admin actions and notifications in date order
   - Notes
   - Companion
2. **Inbox.** Feedback and reports become one list with status, owner and tags. Open an item to see the conversation next to the student's details. It reads the tables that exist today, so no data has to move.
3. **One table everywhere.** Students, overrides, inbox, audit trail and media share the same search, filters, saved views, bulk actions and CSV export.
4. **One publish bar.** Every unpublished change shows in one place, with today's review, conflict, draft and schedule steps kept.
5. **Search that acts.** Ctrl+K finds a student, class, page or action and opens it directly.

Every page gets its own link, so the back button works and an alert can open the exact item.

## Where it lives

A separate site, `admin.termflow.tech`, from the same code repository. You approved this on 4 December.

- **How changes reach students:** both sites use the same database. Publishing works exactly as it does now, with no copying between them.
- **Why separate:** admin updates no longer trigger the update prompt for students, and a broken admin release can't affect the student app.
- **View as student and Time Machine:** both keep working as they do now. The admin site opens the student app in that mode, and only for admins. This replaces the 4 December idea of rebuilding or dropping them.

## Steps

Each step ends with something you can try. The old admin keeps working throughout.

| Step | What happens | Size |
|---|---|---|
| **0. Mockups** | Home, Timetable, Student page and Inbox, on laptop and phone. No code until you approve them. | Small |
| **1. Untangle** | Split the big file by section, with shared data and publishing in one place. No visible change. | Large |
| **2. New site online** | Sign-in, menu, search and an empty shell at the new address. Done early because sign-in on a second address is the biggest unknown. | Medium |
| **3. Home and Timetable** | The daily job works end to end. | Large |
| **4. Students and Inbox** | The CRM part. | Large |
| **5. Messages and App** | | Medium |
| **6. Reports and Settings** | | Medium |
| **7. Check and launch** | Tick all 112 rows by using them, then test each role. The admin inside the app stays as it is, next to the new site (decided 25 December). No admin links move and nothing is removed. | Medium |

In step 1 both admins use the same section files, so a fix made during the build reaches both.

**Your part in step 2:** create the second Vercel project, add the `admin` address to the domain, and allow it in Clerk. I'll write the exact steps.

## Progress

- **Backup (24 Dec):** the live version is saved in `F:/Web Dev/Antigravity/admin-tools-backups/2026-12-24` and tagged `admin-tools-before-crm` in git.
- **Step 1, done locally (24 Dec):** `AdminDashboard.jsx` went from 8,453 lines to about 340. The cards are in `src/components/admin/`, grouped by the new sections. Old and new gave identical pages and save requests in 364 recorded steps.
- **Step 2, working locally (24 Dec):** the new site is in `src/admin/` and `admin-site/`. Run it with `npm run dev:admin` (port 5702), build it with `npm run build:admin` (into `dist-admin`). All 32 pages open. Going online still needs the Vercel project, the address and Clerk.
- **Step 3, built locally (24 Dec), waiting for the owner's browser check:** Home and Timetable are redesigned in `src/admin/`, with data freshness, the mess-menu warning, clash moves and the check after publishing. The room-clash hold can be passed with a tick ("Publish anyway"), because joint classes do happen.
  - The clash moves list needs `20261224160000_admin_clash_moves.sql` in the live database (not applied yet).
  - Three reviewers checked the code. Their editing and publishing findings are fixed. Two of those bugs were in the current admin too: "Purge & Fix Clients" could publish unreviewed edits, and Discard left some edits behind.
  - Known limits: clash moves match students by the email saved in their profile, which the student's own browser writes. "Use another account" may reopen the same Google account.
- **Step 4, built locally (24 Dec), waiting for the owner's browser check:** Students, Inbox and "View as student". Viewing as a student opens the real student app and saves nothing.
- **Step 5, built locally (25 Dec), waiting for the owner's browser check:** Messages, App, and Settings > Access (admin roles, sign-ins, health alerts).
  - The mess menu, BidFlow, companion, media and theme panels keep their current controls in the new frame.
  - Planned pushes for chosen students are published with App settings, so only a superadmin can plan or cancel them. Pushes for everyone are published with Messages.
  - Fixed in the shared code, so the current admin gets it too: an audience push skipped the quiet-hours question, a live message was not blocked for view-only admins, a template without text crashed the page, health-alert recipients could be wiped if the list had not loaded, and a sent push stayed in the plan until the page was reloaded.
  - Known limits: the highlights in the new version message are never shown to students. Setting a role from a student's page drops any end date.
- **Step 6, built locally (25 Dec), waiting for the owner's browser check:** Reports (Usage, Adoption, Attendance and changes, Health, Admin activity, Records) and the rest of Settings (Maintenance, Backups and history, New term). Time Machine opens the student app at the chosen moment in its own tab.
  - The record search and the new-term checklist keep their current controls in the new frame.
  - Fixed in the shared code, so the current admin gets it too: the bar said "not published" after scheduling; going back to an earlier version or loading a settings file could send old pushes again; view-only admins could start a new release; the settings backup left out some unpublished edits. In the student app, the Time Machine no longer gives companion points for a day that isn't today.
  - Added: a scheduled publish that didn't go out can be loaded back into the editor.
  - Known limits: an open student app doesn't re-read the settings, so a maintenance lock (or its end) reaches a phone only when the app is opened again. Any publish in an area stops that area's scheduled publishes. "Earlier settings" stopped growing in October; newer publishes are under Reports > Records.
- **Step 7, feature check done locally (25 Dec), launch pending:** all 112 rows and the five roles were tried. See the notes in `admin-feature-inventory.md`.
  - Fixed in the shared code, so the in-app admin gets it too when this ships: "Shift a course" saved no times and so did nothing; moving a room or importing a CSV turned exams into ordinary classes; "Compare with the live sheet" missed time changes and said "matches" when the sheet could not be reached. The rules are in `src/lib/bulkChanges.js`, with tests.
  - Fixed in the new site: search and incident links that opened the wrong page, two student counts that did not match their lists, and buttons shown to roles that cannot use them.
- **Parked by the owner until the admin tools are done (24 Dec):**
  - Total users: **done 25 Dec.** The banner counts sign-in accounts through the `account-count` function (live). Reach percentages still use saved profiles.
  - Push subscribers: say "3 people, 6 devices".
  - `get_admin_stats()` has no admin check, so any signed-in student can read push subscribers' ids.
  - Apply the clash moves function to the live database.
- **Still on the old cards in the new site:** the timetable change list and some bulk tools. They work.

## Small additions

These are new, and all six are approved:

- **Data freshness:** when the timetable feed and roster import last worked (Home)
- **Mess menu ending soon** warning (Home)
- **Clash moves:** who was asked to move section, and who has (Timetable)
- **Check a student's timetable:** what they see compared with the roster (Student page)
- **Check after publishing:** confirm the live app shows the change (Publish bar)
- **Audit filter:** hide admins' own app use by default, with a switch to show it (Reports)

## Risks

| Risk | How it's handled |
|---|---|
| Sign-in doesn't carry to the second address | Tested in step 2, before the real work. Fallback: `/admin/` on the current site. |
| A feature is missed | The 112-row checklist, ticked by use |
| Publishing behaves differently | The same publishing code and database checks are reused, not rewritten |
| Two admins open at once | The database already refuses an out-of-date save |
| Splitting the big file breaks something | One section at a time, with all tests and a browser check after each |

## Not included

- New permission roles or team assignment beyond what exists
- A new database for cases
- Any change to what students see

## Decisions (owner, 2026-12-24)

1. **Address:** separate site at `admin.termflow.tech`.
2. **Order:** Timetable before Students and Inbox.
3. **View as student and Time Machine:** open the student app in that mode.
4. **Additions:** all six, each added with its section.
