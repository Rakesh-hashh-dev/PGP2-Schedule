# Plan — Move the admin portal out of the student app (2026-12-04)

Status: **plan approved 2026-12-04, nothing built.** Decisions (★) taken by the owner: host at `admin.termflow.tech` (separate Vercel project, same repo); "view as" becomes a read-only preview inside admin; time travel becomes an admin-only `?asOf=` link.

## Why

| Today | After |
|---|---|
| Admin is a `view === "admin"` inside the student SPA (`App.jsx:4087`). 22 `Admin*.jsx` components (~12.2k lines, `AdminDashboard.jsx` alone ~8.4k) + 9 admin CSS files + ~25 `lib/admin*.js` ship in the student build (lazy, but still deployed to every student and listed in the bundle). | Students download zero admin code. Admin lives at its own URL with its own entry, headers and deploy cadence. |
| Admin changes need a full student-app release (SW update prompt for ~all students). | Admin can ship any time, without touching the student service worker. |
| Admin is entangled with student state: `startImpersonation` overwrites the admin's own `enrolled/mine/setup/attendance` in the student app; `timeOverride` time-travels the whole app; `syncLogs`, `CHANGES`, `onConfigSaved` are passed down from `App.jsx`. | Admin is self-contained; the student app has no admin modes. |
| `ADMIN_EMAILS` hard-coded in `App.jsx:208` decides who sees admin UI. | Admin access comes only from `admin_role()` in Postgres (the real authority since the RLS lockdown). |

Security note: all *enforcement* is already server-side (RLS, `admin_has_capability`, `_shared/auth.ts`), so this is about bundle size, blast radius, release independence and removing fragile student-app coupling — not about closing a hole.

## Recommended shape

**Same repo, second Vite entry, separate Vercel project on a subdomain.** ★

```
schedule-app/
  index.html            → student app (unchanged entry)
  admin/index.html      → NEW admin entry
  src/admin/main.jsx    → NEW: Clerk provider + role gate + <AdminApp/>
  src/admin/AdminApp.jsx→ NEW: shell (header, sign-in/out, "open student app")
  src/components/Admin*.jsx, src/lib/admin*.js  → stay where they are (moved later, optional)
  vite.admin.config.js  → NEW: root admin/, outDir dist-admin, no PWA plugin
```

Why this and not the alternatives:

| Option | Verdict |
|---|---|
| **A. Second entry in this repo** (recommended) | Admin keeps importing the shared logic it depends on (`overrides`, `scheduleNormalize`, `adminCapabilities`, `sheet.js`, `PushPreview`, `notificationCopy`, …) with zero duplication. Tests stay put. Smallest diff. Same pattern as the old Lite build (`lite/` vite config → `dist-lite`). |
| B. npm-workspaces monorepo (`packages/core`, `apps/student`, `apps/admin`) | Cleanest boundaries, but moves hundreds of files and rewrites every import mid-term. Worth doing *later* if a third app appears; A is a stepping stone to it. |
| C. Separate repository | Rejected: the override keying / feed normalisation / capability tables would be copied and drift — exactly the class of bug the audit just fixed (#1). |

Hosting ★: `admin.termflow.tech` as a second Vercel project pointing at the same repo (build `npm run build:admin`, output `dist-admin`). Alternative: serve it at `pgp2.termflow.tech/admin/` from the same Vercel project — simpler cookies, but admin and student releases stay coupled and the student service worker must be taught to ignore `/admin/`.

## Coupling to cut (the real work)

| Coupling (App.jsx → AdminDashboard) | Plan |
|---|---|
| `startImpersonation` / `stopImpersonation` ("view as student") — swaps the **admin's own** student state in place; also reads `attendance.record`, which no longer matches the per-session `attendance` rows | ★ Rebuild as a read-only **preview inside the admin portal**: load the target's `profiles.courses` + attendance rows, render the shared `Timeline` / attendance summary components. Removes all impersonation code from the student app. |
| `timeOverride` / `setTimeOverride` (time travel) | ★ Student app accepts `?asOf=2026-12-11T08:00` **only when `admin_role()` is non-null**; admin portal gets an "Open student app at…" button. Or drop it. |
| `syncLogs`, `allChanges={CHANGES}` | Admin loads the feed itself via `fetchSchedule()` (already in `sheet.js`) and keeps its own sync log. |
| `onConfigSaved` (patches the student app's in-memory flags) | Not needed — the student app re-reads `system_config` on its normal refresh. |
| `initialRole`, `user` | Admin entry resolves its own Clerk user + `myAdminRole()`. |
| `ADMIN_EMAILS` | Delete; student app shows an "Admin portal ↗" link only when `admin_role()` returns a role. |

## Phases

**0 — Prerequisite.** Commit + ship the 2026-12-04 audit batch first, and **don't cut over during end-term exams (Dec 11–20)**. Build phases 1–2 now; deploy 3–4 after Dec 20.

**1 — Decouple inside the current app (no visible change).**
- Make `AdminDashboard` self-sufficient: own feed load + sync log, own role resolution; drop the 7 props.
- Build the in-admin "view as" preview; delete student-app impersonation.
- Replace time override with the `?asOf=` admin-only param (or remove).
- Remove `ADMIN_EMAILS`.
- Tests: admin libs untouched; add tests for the preview data loader and `asOf` gating.

**2 — New admin entry (local).**
- `admin/index.html`, `src/admin/main.jsx`, `src/admin/AdminApp.jsx`: Clerk (`clerkJSVariant="headless"`, same publishable key), sign-in screen, "not an admin" screen, `<AdminDashboard/>`.
- `vite.admin.config.js` (no PWA, own manualChunks; reuse Sentry setup with an `admin` tag).
- Scripts: `dev:admin` (port 5702), `build:admin`, `preview:admin`.
- `npm run build` must still produce the student app unchanged.

**3 — Deploy admin alongside (both live).**
- New Vercel project → `admin.termflow.tech`; headers: `X-Robots-Tag: noindex`, `X-Frame-Options: DENY`, strict CSP, no SW.
- Clerk: add `admin.termflow.tech` to the production instance's allowed origins / redirect URLs (verify subdomain session sharing on `termflow.tech`).
- Supabase: nothing — RLS and edge-function auth are already per-user; CORS is `*`.
- Keep the in-app admin view working during this phase for rollback.

**4 — Cut over.**
- Student app: remove `view === "admin"`, the `AdminDashboard` lazy import, admin CSS imports, `globIgnores`/runtime-cache entries for `AdminDashboard-*`; `/?view=admin` → redirect to the admin portal.
- Update links that point at the in-app admin: `health-monitor` (`url: "/?view=admin"`), any admin push URLs → absolute `https://admin.termflow.tech/…`.
- Verify: student `dist/` contains no `Admin*` chunks; precache shrinks; admin portal passes a full smoke test (publish, push test-to-me, roles, moderation, mess, term rollover).

**5 — Optional, later.** Move admin-only files into `src/admin/` and/or graduate to the monorepo (option B).

## Risks

- **Clerk on a second subdomain** — main unknown; validate in phase 3 before cutover (fallback: `/admin/` path on the same project).
- **Shared components drifting** (e.g. `PushPreview`, `Timeline`) — they stay single-source in `src/components`; both builds import them.
- **Losing in-app admin conveniences** (quick-cancel from the timeline, etc.) — inventory admin entry points in the student UI during phase 1 and turn each into a deep link.
- **Two deploys to remember** — document in `PROJECT_RULES.md`; admin deploy is independent and low-risk.

## Rough size

Phase 1 is the bulk (impersonation rebuild + prop removal, ~1 day). Phases 2–4 are mostly config and wiring (~½ day each), plus Clerk/Vercel setup by the owner.
