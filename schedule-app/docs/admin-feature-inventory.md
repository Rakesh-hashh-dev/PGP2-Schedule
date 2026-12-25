# Admin revamp: feature inventory

Written 2026-12-24 from the current code. Status: all 112 rows tried locally on 25 December 2026 with made-up data, and each of the five roles checked.

**Rule from the owner: no existing admin feature is removed.** Features may move or be grouped, but each must still do everything it does today. The admin inside the app also stays, next to the new site (decided 25 December 2026).

## Home

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 1 | Attention tiles: staged changes, schedule conflicts, pending feedback, active today | Overview | [x] local test |
| 2 | Next best actions | Overview | [x] local test |
| 3 | Quick operations shortcuts | Overview | [x] local test |
| 4 | Scheduled activity | Overview | [x] local test |
| 5 | Recent admin activity | Overview | [x] local test |
| 6 | Incident center: open, follow up, track issue | Overview | [x] local test |
| 7 | Handoff notes: title, context, next action, complete | Overview, Broadcast | [x] local test |
| 8 | Change timeline | Overview | [x] local test |
| 9 | Operations brief and attention queue | Insights | [x] local test |
| 10 | Your shortcuts: choose, clear, reset workspace preferences | All tabs | [x] local test |

## Students

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 11 | Directory: search, section / status / course filters, sorting, 25 at a time | Users | [x] local test |
| 12 | Bulk actions: select all filtered, move section, apply to a course, ban, unban, push, reset Registro, clear status | Users | [x] local test |
| 13 | Export users as CSV | Users | [x] local test |
| 14 | Inactive students finder and nudge | Users | [x] local test |
| 15 | Student support queue | Users | [x] local test |
| 16 | Social hygiene: active share codes | Users | [x] local test |
| 17 | Student details: identity, copy ID, last seen, recent admin activity | Student window | [x] local test |
| 18 | Access role on a student | Student window | [x] local test |
| 19 | Enrolled courses | Student window | [x] local test |
| 20 | Support overview: devices, feedback, diagnostics links | Student window | [x] local test |
| 21 | Private admin notes | Student window | [x] local test |
| 22 | Companion: grant XP / level, set exact level, reset adjustment, clear name, reset care, switch companion, unlock, un-adopt | Student window | [x] local test |
| 23 | View as student (impersonation) | Users, Student window | [x] local test |
| 24 | Test push and direct push to one student | Student window | [x] local test |
| 25 | Reset Registro, clear status, reset setup, ban / unban | Student window | [x] local test |
| 26 | Onboarding funnel and enrollment stats | Insights | [x] local test |
| 27 | Attendance: self-mark coverage and watch list | Insights | [x] local test |

## Inbox

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 28 | Feedback triage: status, assignee, tags, filters, conversation, screenshot, reply | Users | [x] local test |
| 29 | Send a feedback idea to What's New | Users | [x] local test |
| 30 | Feedback response tracking | Users | [x] local test |
| 31 | Reported content queue: decision, reason, assign moderator, latest decisions | Moderation | [x] local test |
| 32 | Live status moderation: filters, search, sort, inspect, remove | Moderation | [x] local test |

## Timetable

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 33 | Day view: date picker, previous / next / today, section filter, day summary | Schedule > Class | [x] local test |
| 34 | Class actions: add, quick cancel, restore, room, edit, drag to swap time slot | Schedule > Class | [x] local test |
| 35 | Class editor: time, room, exam / event / placement flags, hide, remove override, change preview | Schedule > Class | [x] local test |
| 36 | Cancel a whole day, undo, clear all, manual entry | Schedule > Class | [x] local test |
| 37 | Schedule operations and feed diff preview | Schedule > Class | [x] local test |
| 38 | Holiday / day-off range and holiday CSV import | Schedule > Class | [x] local test |
| 39 | Room relocation, with paste from an email or notice | Schedule > Class | [x] local test |
| 40 | Bulk course time shift | Schedule > Class | [x] local test |
| 41 | Room and time conflicts | Schedule > Class | [x] local test |
| 42 | Copy overrides between dates | Schedule > Class | [x] local test |
| 43 | Bulk CSV importer with dry run | Schedule > Class | [x] local test |
| 44 | Active overrides: search, inline edit, restore, delete, purge expired | Schedule > Class | [x] local test |
| 45 | Next seven days impact | Schedule > Class | [x] local test |
| 46 | Data quality monitor | Schedule > Class | [x] local test |
| 47 | Bundled snapshot status and rebuild | System > Releases | [x] local test |
| 48 | Schedule sync logs | System > Dev tools | [x] local test |
| 49 | Term rollover wizard | System | [x] local test |

## Messages

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 50 | Banner: templates, icon, severity, audience, dates, light / dark preview, edit, duplicate, delete, purge expired | Broadcast | [x] local test |
| 51 | Web push: send now or schedule, templates, preview, test to me | Broadcast | [x] local test |
| 52 | Audience builder and saved audiences | Broadcast | [x] local test |
| 53 | Scheduled push queue: cancel | Broadcast | [x] local test |
| 54 | Social flash toast: icon, duration, link, test, send live | Broadcast | [x] local test |
| 55 | Quiet hours | Broadcast | [x] local test |
| 56 | Mission Control: queued pushes and delivery analytics | Broadcast | [x] local test |
| 57 | Feedback flash scheduler: audience, timeline, preview, duplicate | Broadcast | [x] local test |
| 58 | Notification diagnostics: filters, per-student view, recorded checks | Insights | [x] local test |
| 59 | Push subscriptions | Insights | [x] local test |
| 60 | All announcements list | System > Dev tools | [x] local test |

## App

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 61 | Feature switches, with search | System > Features | [x] local test |
| 62 | A/B testing and rollouts | System > Features | [x] local test |
| 63 | Release and presentation: push now, unschedule, backgrounds, reset defaults | System > Features | [x] local test |
| 64 | Navigation menu order | System | [x] local test |
| 65 | Student dashboard defaults | System | [x] local test |
| 66 | Diwali, Winter and Independence / Republic Day themes | System | [x] local test |
| 67 | What's New feature notes | Broadcast > App Content Hub | [x] local test |
| 68 | Quick links and their order | Broadcast > App Content Hub | [x] local test |
| 69 | Version update message | Broadcast > App Content Hub | [x] local test |
| 70 | Mess menu: weekly, one-day, hours, notices, four-week view, meal feedback, source and sync | Schedule > Menu | [x] local test |
| 71 | BidFlow: catalog, planner settings, limits by term, import, recovery, student preview | Schedule > BidFlow | [x] local test |
| 72 | Companion: settings, catalog, wardrobe, cohort XP and levels, reset adjustments | Companion | [x] local test |
| 73 | Media manager: search, folders, orphans, inspect, delete | Database | [x] local test |

## Reports

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 74 | Usage overview, active users, last seven days | Insights | [x] local test |
| 75 | Weekly presence by day and hour | Insights / Users | [x] local test |
| 76 | Adoption trends, feature adoption, feature flag adoption | Insights | [x] local test |
| 77 | Peak usage hours | Insights | [x] local test |
| 78 | Registro sync report and most recorded absences | Insights | [x] local test |
| 79 | Edge function and cron health, API health, error monitoring, self-test | Insights | [x] local test |
| 80 | Record search: datasets, filters, raw fields, CSV export, published settings | Database | [x] local test |
| 81 | Admin audit trail: search and filter | Moderation | [x] local test |
| 82 | Admin activity | Insights | [x] local test |
| 83 | Admin sign-in log | System > Access | [x] local test |

## Settings (bottom of the menu)

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 84 | Admin roles: grant, remove, expiry | System > Access | [x] local test |
| 85 | Health alert recipients | System > Access | [x] local test |
| 86 | Maintenance: lock out now, schedule, cancel | System > Access | [x] local test |
| 87 | Danger zone: push dispatcher, force refresh, purge and fix clients, client versions | System > Access | [x] local test |
| 88 | System command centre: check services | System > Overview | [x] local test |
| 89 | Backup: export / import config, export users, feedback and logs | System > Releases | [x] local test |
| 90 | Config drift | System > Releases | [x] local test |
| 91 | Configuration history and restore | System > Releases | [x] local test |
| 92 | Time Machine | System > Dev tools | [x] local test |

## On every page

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 93 | Command palette and quick search (Ctrl+K, /) | Header | [x] local test |
| 94 | Keyboard shortcuts and guide (Ctrl+S, ?) | Header | [x] local test |
| 95 | Refresh data and undo | Header | [x] local test |
| 96 | Changes bar: review, deploy, discard, force deploy, purge expired | All tabs | [x] local test |
| 97 | Publish window: diff, raw JSON, blocking checks, conflict resolution, instant or scheduled release, student notice | All tabs | [x] local test |
| 98 | Scheduled publications: view, cancel | System | [x] local test |
| 99 | Private drafts: save, resume, discard | All tabs | [x] local test |
| 100 | Role-based access and read-only mode | All tabs | [x] local test |

## Stays in the student app

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 101 | Campus Board moderation: report counts, remove / restore posts and comments | Campus Board | [x] local test, student app |
| 102 | Create cohort polls | Notifications | [x] local test, student app |
| 103 | Admin-only schedule changes in Notifications | Notifications | [x] local test, student app |
| 104 | Admin Mode on / off and the link to admin | Sidebar, profile, More menu | [x] local test, student app |
| 105 | Admins bypass maintenance mode | App-wide | [x] local test, student app |

## Added after the first count

| # | Feature | Where it is today | In new admin |
|---|---|---|---|
| 106 | Control center banner: total users, active today, DB storage, push subscribers. Active today and push subscribers open their lists | Top of every admin tab | [x] local test |
| 107 | Admin presence ("You're the only admin here") and unsaved changes pill | Banner | [x] local test |
| 108 | Phone layout switch | Banner | [x] local test |
| 109 | Refresh data button | Banner | [x] local test |
| 110 | Cancelled classes: choose "Show as cancelled" or "Hide from schedule", for one class, a day, a date range or a CSV | Schedule > Class | [x] local test |
| 111 | Active students list: search, section / hour / push filters, sort, hourly activity, select, copy roster and ID, open profile, view as, ban | Active today card, Insights | [x] local test |
| 112 | Warning before leaving a page with unsaved changes | All tabs | [x] local test |

Notes from the check on 25 December:

- **Not provable locally:** real pushes reaching phones, the "Make a new copy" redeploy (needs `VITE_DEPLOY_HOOK_URL` on the new Vercel project), and the clash moves and roster lists (their database functions are not in the live database yet).
- **Row 104:** the sidebar and the More menu were checked. The third copy, in the old profile menu, could not be opened at the three widths tried (800, 1100 and 1440).
- **Row 107:** checked against the live data on localhost.

## Needs care

- **View as student (impersonation):** `admin-portal-split-plan.md` proposed replacing it with a read-only preview. Under the rule above, keep the current one working until the owner accepts a replacement.
- **Time Machine:** the same plan offered to turn it into a link or drop it. Do not drop it.
- **Database explorer (raw table browser):** already switched off in code (`LEGACY_DATABASE_EXPLORER = false`) and replaced by record search. Keep the code unless the owner says otherwise.
- **Profile edits for other students:** fixed on 2026-12-24. They save through `admin_save_student_courses`; reuse it.

## Done when

1. Every row is ticked after being tried in the new admin, not only seen on screen.
2. Each role (superadmin, schedule, communications, moderator, monitor) can do exactly what it can today.
3. Existing admin tests still pass.
