---
phase: 3
plan: 1
completed_at: 2026-11-30T17:27:00+05:30
duration_minutes: 20
---

# Summary: Plan 3.1 — Role Expiry (Time-Limited Admin Access)

## Results
- 2 tasks completed
- All verifications passed (118 test files, 1,057 tests passing; Vite build clean in 18.85s)

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Add expiry field to role grant + roster display | `1c1ce86` | ✅ |
| 2 | Client-side capability enforcement for expired roles | `1c1ce86` | ✅ |

## Deviations Applied
- Stored `expires_at` in both role grant payload and `flags.adminRoleExpiries` map so expiry persists immediately across client sessions even without manual SQL migrations.
- Extended `hasAdminCapability` to accept either string roles or role objects `{ role, expires_at }`, failing closed when expired.
- Surfaced expired roles in both System Command Centre attention queue and Insights tab attention queue with one-click navigation to the Access section.

## Files Changed
- `src/lib/adminCapabilities.js` — Added `resolveEffectiveRole` and updated `hasAdminCapability` with expiry validation.
- `src/lib/adminCapabilities.test.js` — Added unit tests verifying active future expiry, expired past expiry, null expiry, and string roles.
- `src/lib/adminRoles.js` — Updated `setAdminRole` to accept optional `expiresAt` ISO string.
- `src/components/AdminDashboard.jsx` — Added:
  - `roleExpiresAt` state and datetime-local picker in the role grant form.
  - Expiry badge (`Until DATE`, `Expired DATE`, or `No expiry`) and amber row highlight in the admin roster.
  - Dynamic risk item in `systemOverview` and `insightIssues` alerting on expired roles.
  - Role resolution via `resolveEffectiveRole` in `fetchAdminRoles` and `watchAdminRole`.
- `src/styles/admin.css` — CSS for `.system-role-expiry`, `.system-role-expiry.is-expired`, and `.system-roster-row.is-expired`.

## Verification
- Unit test: `src/lib/adminCapabilities.test.js` ✅ (3 tests passed in 6ms)
- Vitest suite: ✅ 118 passed (1,057 tests)
- Vite build: ✅ Clean in 18.85s
