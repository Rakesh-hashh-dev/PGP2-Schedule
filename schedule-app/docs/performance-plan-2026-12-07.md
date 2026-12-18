# TermFlow — Performance Plan (2026-12-07)

Measured from the production build (`npm run build`) on today's working tree.
Earlier passes are already in place: headless Clerk (Jul), the view-switch `startTransition`
work (Oct), and lazy-loaded views and admin. Measure on a **production build on a real
phone**; dev mode overstates lag by about 10×.

## What a student downloads before the first screen

| | gzip | raw | Notes |
|---|---|---|---|
| Eager JS | **331 KB** | 1,251 KB | `ClerkApp` (the app) 129 KB, react 56, supabase 51, clerk 26, lucide 16, pet logic 9 … |
| Eager CSS (blocks rendering) | **113 KB** | **627 KB** | `styles.css` alone is **522 KB** of source; `mobile-v2.css` 103 KB loads for every layout |
| Fonts | 3 Google families | — | Bricolage Grotesque + Inter + JetBrains Mono, from a third-party origin |
| Service-worker precache | — | **5.0 MB / 138 files** | includes pet sprite sheets (~120 KB each) and login slides |

App.jsx statically imports **83 modules**, including screens most launches never show
(Onboarding, Login, the mess-menu and schedule dialogs, the free-day illustration, Glance).

Runtime: App.jsx holds ~93 `useState`s and re-renders as a whole on its 1-minute tick;
the stylesheets contain **157 `backdrop-filter`** rules and **174 infinite animations**
(103 `prefers-reduced-motion` guards).

---

## Recommendations (ranked by impact ÷ risk)

### Tier 1 — biggest wins, low risk

1. **Cut render-blocking CSS (627 KB raw).**
   - Load `mobile-v2.css` only when the v2 mobile layout is active (dynamic import), and
     `wrapped.css` / most of `pet.css` with their views. Keep only the banner and toast rules eager.
   - Remove dead selectors from `styles.css`: run PurgeCSS in report mode, then delete in
     reviewed batches (~720 likely unused were flagged on Dec 4).
   - Target: eager CSS under 60 KB gzip. Expected: faster first paint and cheaper style
     recalculation on every interaction on low-end Android.
2. **Lazy-load rarely shown screens out of the main chunk.** Onboarding, Login, MessMenuModal,
   ScheduleModal, FreeDayIllustration, GlanceView and CalendarSVGs become `lazy()`.
   Target: `ClerkApp` 129 → ~95 KB gzip.
3. **Slim the precache (5 MB → about 2 MB).** Move pet sprite sheets, login slides and the
   archived-term data (`term4`, 138 KB) to runtime caching (cache-first once used). Phones stop
   downloading 5 MB in the background on every release, and service-worker updates get faster.
4. **Fonts.** Self-host Inter + Bricolage as subsetted WOFF2 with `font-display: swap`, and
   drop JetBrains Mono, which is only used for small numerals (system mono is fine). That
   removes a third-party connection from the critical path.

### Tier 2 — smoother use (medium effort)

5. **Stop full-app re-renders every minute.** Move the clock into a tiny store
   (`useSyncExternalStore`) that only time-aware components subscribe to (Hero, Timeline,
   sidebar status), and stabilise the props passed to `Timeline` so its `memo` works.
6. **GPU-heavy effects on low-end phones.** Cap `backdrop-filter` to dialogs and the top
   bar; elsewhere use solid translucent fills. Pause infinite animations when off-screen or
   when the tab is hidden; extend the existing offscreen-pet pause to the Diwali ambience and
   decorative loops.
7. **Realtime channels.** Open Supabase realtime subscriptions only for the visible view
   (friends, board, chat), and close them when the app is hidden for more than a few minutes.
   This saves battery and data.

### Tier 3 — structural (term break)

8. **Split `App.jsx` into domain hooks/providers**, so a state change only re-renders its
   area. This also clears the remaining lint warnings.
9. **Admin portal as its own entry** (`docs/admin-portal-split-plan.md`): the 164 KB gzip
   admin chunk and its 55 KB CSS never touch student builds.
10. **Perf budget in CI:** fail the build if eager JS > 300 KB gzip or eager CSS > 70 KB gzip.

---

## How to measure (before / after)

- Lighthouse mobile on `npm run build && npx vite preview`, logged-in route (Today).
- On a real mid-range Android phone (Chrome remote devtools): **LCP**, **INP** on view
  switches and attendance taps, and long tasks during launch.
- Bundle: `npm run build` output, using the eager-graph script from this analysis.

## Suggested order

Tier 1 items 2 → 3 → 1 → 4 (each ships independently, about a day in total), then item 5.

---

## Done 2026-12-07 (items 1–3; fonts left unchanged at user request)

| | Before | After |
|---|---|---|
| App chunk JS (`ClerkApp`) | 128.6 KB gz | **112.2 KB gz** (Login, Onboarding, ScheduleModal, GlanceView, ClassPrepSheet now lazy) |
| App chunk CSS | 46 KB gz | **27.5 KB gz** |
| v2 mobile layout CSS | 103 KB raw for everyone | 21 KB shared + 61 KB (10.5 KB gz) **only when v2 is active** (`lib/mobileV2Styles.js`) |
| Wrapped CSS on Today | 34 KB | banner rules only (`wrapped-banner.css`, <1 KB); full file loads with WrappedView |
| SW precache | 5,003 KiB / 138 | **3,528 KiB / 133** (pet sprites, login slides, `term4` archive → runtime cache) |

Kept eager on purpose: FreeDayIllustration (TomorrowSummary tests render it synchronously),
`registroSync` (read during startup state), `pet.css` (XP toast + cameos across eager components).
Still open: dead-selector purge of `styles.css` (index CSS still 67.7 KB gz), Tier 2 items.
