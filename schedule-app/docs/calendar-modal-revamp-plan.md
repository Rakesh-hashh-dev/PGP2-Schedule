# Add to Calendar modal — revamp plan (2026-12-09)

Status: **BUILT 2026-12-09, uncommitted.** Lint, 1231 tests and build pass; laptop + mobile + dark mode checked on a standalone preview page (real app not signed in). Still open: real-device webcal test on iPhone/Android, pruning the now-unused guide SVGs. Decisions locked 2026-12-09 (see §4).
**Laptop (≥1024px) keeps the user-approved 2026-12-07 two-column layout**; only its flow,
copy and bugs change. **Mobile (<1024px) gets the new sheet design** below. Same component,
same state; the layouts split at the 1024px breakpoint.

## 1. What's wrong today

### Product / flow
1. **The main button does the wrong thing.** The big button makes a one-time `.ics` snapshot,
   so the calendar never hears about cancellations, room changes or reschedules. A live feed
   that knows about overrides already exists (`api/calendar.js`), but it's tucked away as a
   small secondary button ("Subscribe (live)") that only works for **Google**. Apple and
   Outlook can subscribe to `webcal://` feeds too.
2. **The Google tab's main button downloads a file.** The Google Calendar app on Android can't
   import `.ics` files; only Google Calendar on the web can, through Settings → Import. So on
   the platform we pick for Android users, the main path doesn't really work.
3. **Too many decisions before you can act.** In order: platform tabs (3), scope (2), course
   chips (N), exams toggle, deadlines toggle, reminder select, a guide that's open by default,
   then 1 main + 4 secondary buttons. Most people just want the defaults (my courses + exams +
   15 min).
4. **Actions that repeat or mislead:**
   - "Share Sheet" calls the same handler as the main button.
   - "Web Guide" copies a block of instructions to the clipboard.
   - "Successfully Synced to Calendar!" shows after a plain download, and even when the user
     **cancels** the share sheet (the `aborted` result isn't checked).
   - The preview card is a made-up sample event, not the user's actual next class.
5. **"Upcoming vs Entire term" only matters for a download.** It has no effect on a live
   subscription, but right now it sits at the top for every path.
6. **Duplicates.** Nothing warns a student who subscribed and then downloads (or downloads
   twice) that every event will appear twice.

### Bugs (fix whatever we decide)
- **Reminder "No notification" becomes 15 min in the live feed.** `calendarSubscriptionUrl`
  in `lib/studentToolkit.js` does `Number(prefs.reminderMinutes) || 15`, so 0 turns into 15.
  The server side handles `reminder=0` correctly.
- The success state shows after the share sheet is cancelled (see above).
- The feed doesn't send `REFRESH-INTERVAL` / `X-PUBLISHED-TTL`, so clients poll at their own
  defaults (Google: up to 12–24 h). Add `PT6H` hints. Google ignores them, Apple and Outlook
  follow them.

### Visual
- A lot of decoration: a pulsing glow icon, an "iPhone Detected" pill, shimmer on the main
  button, emoji in the `<select>` and preview, purple hardcoded as `#8B5CF6`.
- Mobile shows a centered card at 94vh, not a bottom sheet. Each course chip shows name, area
  and credits, so 8–10 courses take up a lot of height.
- `calendarExport.css` is ~1000 lines for a single dialog.

## 2. The new design: defaults first, one tap

### Main screen
```
┌─────────────────────────────────────────┐
│  Add timetable to your calendar      ✕  │
│  Stays up to date — cancellations and    │
│  room changes sync automatically.        │
│                                          │
│  ┌─ What's included ───────── Edit ─┐   │
│  │ 9 courses · exams · 15-min alert │   │
│  │ Next: FIN-402 · Tue 9:00 · R-12  │   │
│  └──────────────────────────────────┘   │
│                                          │
│  [  Apple Calendar        This device ] │  ← detected platform first
│  [  Google Calendar                   ] │
│  [  Outlook                           ] │
│                                          │
│  Copy feed link  ·  Download a one-time copy │
└─────────────────────────────────────────┘
```
- **Tapping a platform does the job right away** (a live subscription):
  - Apple → open `webcal://…/api/calendar?...` (iOS and macOS show their own Subscribe dialog).
  - Google → the existing `calendar.google.com/calendar/r?cid=` link.
  - Outlook → `outlook.live.com/calendar/0/addfromweb?url=…&name=…` (Outlook web's
    "subscribe from web").
  - **Copy feed link** covers anything else (Fantastical, Proton, work Outlook, etc).
- **"Edit" opens the customize step** (same sheet, slides in, Back returns):
  - Courses as compact checklist rows (code badge + name + section), with Select all / None.
  - Exams switch.
  - Reminder as a segmented control: `Off · 10 · 15 · 30 · 1h` (replaces the `<select>`).
- **"Next:" line** shows the user's real next event from the filtered set (replaces the fake
  preview card), so they can see the selection is right.

### Done step (after an action)
Plain, honest copy, never "Synced!":
- Apple: "Look for **TermFlow PGP2 Live** in Calendar → Calendars."
- Google: "Added on the web. On Android, open Google Calendar → Settings → TermFlow PGP2 Live
  → turn on **Sync**." (This is the step people actually miss.)
- Outlook: "It'll show under Other calendars. Updates can take a few hours."
- Plus an "Updates automatically" line and a **Done** button.

### One-time download (secondary path)
Shown through the "Download a one-time copy" link. It's the only place that shows:
- Scope: Upcoming / Entire term.
- **Include my deadlines** (download only, because the feed is anonymous; as it is today).
- One button: the share sheet on mobile (`navigator.share`) and a file download on desktop.
  No separate "Share Sheet" / "Download" / "Web Guide" buttons.
- A duplicate warning if this device has subscribed before ("You're already subscribed;
  importing this will duplicate events").

### Remembered choices
Save `platform`, `reminder`, `includeExams` and `subscribedAt` in localStorage
(`appStorage.js`). If `subscribedAt` is set, the main screen says "You're subscribed ✓"
and offers "Subscribe on another app" instead of the full pitch.

### Laptop (≥1024px): keep the Dec 7 layout, change the flow only
The layout stays as approved: header, platform tabs bar, left column (scope + course chips),
sticky right column (settings + preview + guide), footer as one row.
Changes inside it:
- **Footer main button subscribes** for the selected tab: "Subscribe in Apple Calendar" /
  "Google Calendar" / "Outlook". Secondary buttons become **Copy feed link** and
  **Download one-time copy**. "Share Sheet" (a duplicate) and "Web Guide" (copies text to
  the clipboard) go.
- **Scope (Upcoming / Entire term) and the deadlines switch** only show in download mode.
  They don't apply to a subscription. Put them in a small "One-time copy options" block in
  the right column that appears after clicking Download, or keep them visible but labelled
  "download only". Final choice comes when building; whichever keeps the layout steady.
- Guide steps rewritten for subscribing (including the Android "turn on Sync" step).
  Collapsed by default once `subscribedAt` is set.
- Preview card shows the **real** next event, not a sample.
- The reminder `<select>` loses its emoji. The success state turns into the honest
  "Done" message.
- Remove the "iPhone Detected" pill. The glow and shimmer decoration stay on laptop unless
  you say otherwise (they're part of the approved look).

### Mobile (<1024px): new sheet
- Bottom sheet with a drag handle and safe-area padding, height set by content (not 94vh).
- The main → customize → download → done steps described above. Customize is a second step.
- Use the app's own tokens only (`--card`, `--ink`, `--violet`, `--border`, `--danger`).
  No glow, shimmer, emoji or "Detected" pill. Check dark mode.
- Keep the Apple/Google/Outlook brand SVGs and cut the rest of `CalendarSVGs.jsx`
  (3D glow, device guides, badge, bell) if nothing else imports them.
- Keep: `useDialog` focus trap, `useBackClose` (Back from customize goes to main screen, then
  closes), `role="switch"` toggles, focus-visible rings, 44px tap targets.

## 3. Build steps

| # | Step | Files |
|---|------|-------|
| 1 | Bug fixes: reminder 0, success-on-cancel, feed refresh hints | `lib/studentToolkit.js`, `CalendarExportModal.jsx`, `api/calendar.js` |
| 2 | Generalise the subscribe-link builders (apple webcal / google cid / outlook addfromweb / raw) + tests | `lib/googleCalendarSubscribe.js` → `lib/calendarSubscribe.js` |
| 3 | Restructure the modal around one step state (`main · customize · download · done`). Mobile renders one step at a time; laptop renders main+customize side by side in the existing columns (a `useMediaQuery('(min-width:1024px)')` switch) | `CalendarExportModal.jsx` |
| 4 | Mobile CSS rewrite (bottom sheet, compact course rows, segmented reminder); leave the ≥1024px block as is apart from the changed footer buttons; delete dead rules | `styles/calendarExport.css` |
| 5 | Remembered prefs + subscribed state | `lib/appStorage.js` |
| 6 | Prune unused SVGs; update existing tests (`calendarExport.test.js`, `calendarApi.test.js`) | `CalendarSVGs.jsx`, tests |
| 7 | Verify: build + lint + vitest; browser check on desktop and mobile widths, light and dark, keyboard-only; real webcal test on an iPhone and Android Google Calendar sync | — |

The `CalendarExportModal` props and the App.jsx call site stay the same
(`initialSelectedCodes` / `initialIncludeExams` still work), so no callers change.

## 4. Decisions (locked 2026-12-09)
1. Live subscription is the main action on every platform. ✅
2. Laptop keeps the Dec 7 two-column layout; mobile gets the new sheet. ✅
3. On mobile, customize is a second step inside the sheet (on laptop the courses stay in the left column). ✅
4. Outlook: `addfromweb` deep link plus Copy feed link as the fallback. ✅
