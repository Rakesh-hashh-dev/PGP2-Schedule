# PGP1 BidFlow Access and Cohort-Based Onboarding

**Date:** 18 December 2026

**Status:** Cohort routing, welcome page, BidFlow entry and TermFlow exploration implemented for v8.3.2. The updated student-allocation Edge Function is deployed; frontend rollout and remaining cohort authorization work are pending.

## 1. Objective

Allow PGP1 students to sign in to TermFlow and use BidFlow without selecting subjects from the PGP2 timetable. Preserve the existing PGP2 schedule experience and support a future transition to timetable access when the next cohort's schedule becomes available.

## 2. Current behaviour

- The application checks whether the authenticated email ends with `@iimsambalpur.ac.in`.
- The standard onboarding page loads the current PGP2 subject legend and available sections.
- Students without an official allocation receive an empty allocation result, but can manually select subjects from the PGP2 timetable.
- Selecting at least one valid subject allows the student to finish onboarding and enter the schedule workspace.
- BidFlow is accessible from onboarding, the Student Planner and the Course Hub. Its timetable review uses the currently loaded course legend, sections, classes and enrolled subjects.
- Applying BidFlow elective picks can populate timetable setup, which is saved through normal course onboarding.

These behaviours allow a PGP1 student with a valid institute account to create an inaccurate personal timetable. Cohort-specific access resolves this issue.

## 3. Cohort identification

Use the authenticated primary institutional email, normalized to lowercase, with the following rules.

| Email pattern | Cohort | Workspace |
| --- | --- | --- |
| `mba26…@iimsambalpur.ac.in` | PGP1 (2026–28) | Welcome page with BidFlow and Explore app |
| `mba25…@iimsambalpur.ac.in` | PGP2 (2025–27) | Existing TermFlow workspace |
| Other institutional prefixes | Unclassified | Explicit access decision or approved administrator access |
| Other domains | Ineligible | Existing restricted-access screen |

The institutional email must be verified by the authentication provider. Resolve cohort from trusted identity information, never from a client-supplied role or editable profile field. Preserve authorized administrator and monitor access using their existing verified roles. Confirm the handling of other institutional prefixes and existing test accounts before release.

Keep the intake-year mapping centralized, configurable and independent of a student's selected courses. PGP1 and PGP2 are academic-year labels that change over time.

## 4. Proposed entry flows

### PGP1

1. Sign in using the institute Google account.
2. Resolve the student's cohort before initializing the schedule workspace.
3. Complete a lightweight first-time profile step if the account requires a display name.
4. Open a welcome page with a prominent Go to BidFlow button and a concise overview of TermFlow features.
5. Allow students to choose Explore app to browse the familiar application navigation and existing academic pages with empty, cohort-specific data.
6. Open BidFlow directly from the welcome page or explored app to load the published catalog and account-specific saved plans or backups. Show a waiting state if the catalog has yet to be published.

Returning PGP1 students open the welcome page and choose BidFlow or Explore app. They should never be required to select a PGP2 course or create a placeholder subject allocation.

### PGP2

1. Sign in using the institute Google account.
2. Resolve the student's cohort.
3. Restore the existing timetable setup or retrieve the student's official allocation.
4. Complete the current course and section selection process when required.
5. Open the normal TermFlow workspace with existing navigation and features.

## 5. Feature access

| Feature | PGP1 | PGP2 |
| --- | --- | --- |
| BidFlow catalog | Available when published and applicable | Available when published and applicable |
| Elective search, filters and specialization | Available | Available |
| Primary and backup choices, credits and plan review | Available | Available |
| Local saved plans and cloud backups | Available | Available |
| PDF, spreadsheet and other supported exports | Available | Available |
| Bidding milestones | Available within BidFlow | Available within existing permitted surfaces |
| Timetable clash review and course-section handoff | Disabled until a matching timetable is available | Available for matching catalog and timetable |
| Today, timeline, calendar and exams | Existing academic pages with empty cohort-specific data via Explore app | Available |
| Attendance, Course Hub, assignments and Student Planner | Empty academic views and published bidding milestones | Available |
| Schedule-specific social and notification features | Informational previews | Available |
| Profile, theme and sign-out | Available | Available |

PGP1 signs in to a welcome page with separate paths to BidFlow and Explore app. Explore app opens the original TermFlow application shell through `AppCore`, using its existing desktop and mobile navigation, appearance settings and academic pages. The PGP1 exploration mode supplies empty academic data and suppresses timetable and account-specific synchronization. Cohort-dependent tools show availability states until access is enabled.

## 6. Implementation workstreams

### Phase 1 — Identity and routing

- Introduce a reusable cohort resolver and capability policy based on the authenticated email and verified administrative roles.
- Apply the policy at the authentication boundary in `src/App.jsx` before mounting schedule-dependent components or starting their data requests.
- Provide a dedicated PGP1 route and handle reloads, browser history, bookmarked URLs and account changes.
- Prevent PGP1 accounts from opening the normal course onboarding and PGP2 schedule routes, including direct navigation.
- Keep cohort classification separate from allocation status and previously saved course selections.

### Phase 2 — PGP1 welcome and app exploration

- Render the welcome page with BidFlow as the primary action, feature descriptions and Explore app as the secondary action.
- Open the existing `AppCore` workspace directly in PGP1 exploration mode, with empty academic data, normal navigation and no separate exploration interface.
- Reuse `src/components/BidFlowPage.jsx` and `src/components/BidFlowWorkspace.jsx` for elective planning.
- Provide a compact account header with student identity, cohort, theme selection and sign-out. Preserve existing light, dark and Premium themes.
- Make the standalone workspace usable on phones, tablets and desktops.
- Reuse the existing plan storage, catalog publishing, specialization, credit rules, backups and export workflows.
- Pass timetable context and apply handlers only when an authorized matching schedule is available. The existing `bidflowTimetableReview` and `timetableHandoff` functions can continue serving authorized timetable workflows.
- Adapt navigation and empty states for unpublished catalogs, unavailable network connections and failed backup requests.

### Phase 3 — Cohort-aware data access

- Inventory authenticated and public timetable feeds, allocation requests, profile queries, notifications, calendar endpoints and social data access.
- Avoid initializing schedule, allocation and schedule-notification services for PGP1 accounts.
- Scope BidFlow catalogs and backups to their authorized cohort, term and account. Preserve the existing backup ownership controls and catalog publication permissions.
- Apply server-side authorization to restricted data and write operations, including relevant Supabase policies and RPCs, authenticated allocation endpoints and calendar APIs.
- Review whether existing public or cached schedule feeds need access changes. Frontend route restrictions do not secure publicly reachable data. Any feed contract changes must preserve legitimate PGP2 schedule, notification and calendar integrations.
- Clear or scope account-specific state on sign-out and account switch. Verify offline behaviour when transitioning between PGP1 and PGP2 accounts on a shared device.

### Phase 4 — Administrative operations and progression

- Reuse Admin BidFlow Controls for catalog, milestones and specialization management.
- Confirm catalog cohort labels and intake mapping before publication. Ensure the PGP1 cohort receives the intended catalog.
- Define a controlled intake-year transition that activates timetable access only when the corresponding schedule and allocations are ready.
- Preserve account identity and saved elective plans across the transition. Archive or retain old catalog-specific plans according to their existing storage scope.
- Offer normal timetable onboarding when access becomes available. Enable elective handoff only for matching term, course code, credit value and section.

## 7. Existing files and contracts to inspect

| File | Responsibility |
| --- | --- |
| `src/App.jsx` | Authentication boundary, onboarding, data initialization and navigation |
| `src/components/Onboarding.jsx` | Current subject and section selection |
| `src/components/BidFlowPage.jsx` | BidFlow page and catalog state |
| `src/components/BidFlowWorkspace.jsx` | Elective planning and saved plan interactions |
| `src/components/BidFlowTimetableReview.jsx` | Timetable review and elective handoff interface |
| `src/lib/bidflowPlan.js` | Timetable compatibility, clash detection and plan storage scope |
| `src/lib/controlsSchema.js` | BidFlow catalog and cohort configuration |
| `src/lib/studentAllocation.js` | Student allocation retrieval and cache behaviour |
| `src/components/AdminBidFlowControls.jsx` | Administrative catalog and bidding controls |

Existing BidFlow catalog identities, saved plans, backup RPCs, timetable reconciliation and PGP2 enrollment contracts should remain compatible. Confirm current application and deployed database state before implementation.

## 8. Validation and acceptance criteria

### Testing with a PGP2 account

Start the local Vite development server with `npm run dev` and sign in with the designated verified account, `mba25rakeshb@iimsambalpur.ac.in`. A workspace selector appears after authentication with **Login as PGP1** and **Login as PGP2**. Other accounts enter their assigned workspace automatically.

The PGP1 choice opens the welcome page using the signed-in account's display identity. Select **Go to BidFlow** to explore elective planning or **Explore app** to browse the academic workspace. Its elective drafts use a separate local storage key and cloud backup actions are disabled, so preview activity does not overwrite normal BidFlow plans. Use **Switch workspace** in the preview header or PGP2 profile menu to return to the chooser. The preview does not modify the authenticated identity or grant additional backend permissions.

The browser smoke suite also has a synthetic `mba26` account to validate routing independently of a real PGP1 login. Production authorization and account-specific backup verification still require an actual PGP1 account and deployed backend checks.

The current implementation preserves access for unclassified institutional accounts pending a policy decision. The student-allocation Edge Function includes a cohort check using the verified primary email and active administrative role. Version 2 is active in production; the unauthenticated POST returns HTTP 401 and the CORS preflight returns HTTP 200. The authenticated PGP1 and PGP2 flows require live account verification. The schedule and calendar feeds have public contracts that still need separate authorization design if their contents must be restricted by cohort.

| Scenario | Expected result |
| --- | --- |
| New `mba26` account with zero allocations | Enters welcome page without timetable onboarding or dummy courses |
| Returning `mba26` account | Opens welcome page and restores its own saved BidFlow plans when opened |
| PGP1 direct schedule URL or browser-history entry | Opens the authorized PGP1 welcome page without loading PGP2 data |
| PGP1 attempt to apply timetable picks | Timetable handoff is unavailable |
| PGP1 tries restricted authenticated data access | Server rejects the request according to cohort policy |
| New `mba25` account with official allocation | Normal onboarding and allocation prefill work |
| `mba25` account without published allocation | Existing permitted manual onboarding remains functional |
| Returning PGP2 account | Existing timetable, attendance and related features work |
| PGP2 BidFlow handoff with compatible timetable | Course setup and clash review work as before |
| Unpublished or disabled BidFlow catalog | PGP1 sees an appropriate waiting state |
| Account switch on shared device | Previous student's plans and timetable state remain inaccessible |
| Non-institutional account | Existing domain restriction applies |
| Authorized administrator or monitor | Existing role-approved operations remain accessible |
| Phone, tablet and desktop | PGP1 workspace remains responsive and usable across supported themes |
| Approved cohort progression | Timetable onboarding becomes available and saved plans remain recoverable |

Run targeted cohort, routing, onboarding, storage and BidFlow tests, followed by authenticated browser flows for both cohorts. Verify server-side authorization against the deployed environment before releasing the frontend. Record test results and any open deployment dependencies.

## 9. Release approach

1. Confirm cohort policy, existing administrative exceptions and catalog publication requirements.
2. Implement and validate the routing, workspace and required authorization changes locally.
3. Deploy and verify any required backend policy or endpoint changes with compatibility checks for existing PGP2 clients.
4. Release the updated frontend after backend validation.
5. Smoke-test real PGP1 and PGP2 accounts, including sign-out, reload, saved-plan restoration and direct-route handling.

The implementation is complete when PGP1 students can plan electives independently and all existing PGP2 timetable workflows continue to operate under their authorized access policy.
