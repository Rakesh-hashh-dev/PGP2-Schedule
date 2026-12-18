# Private timetable allocation cutover

The public timetable carries course and section totals. The student allocation
function reads one verified Clerk account's allocation for a stable term start.
The Apps Script time trigger is the roster publisher. The public web app routes
serve timetable data even if a private import is delayed.

## Staging

1. Apply the private roster migration and serve both allocation functions with
   their service-role environment configured. Set `CLERK_SECRET_KEY` and
   `STUDENT_ALLOCATION_CLERK_ISSUER` to the staging Clerk instance. Set a
   dedicated `STUDENT_ALLOCATION_IMPORT_KEY` on the import function.
2. Update a staging copy of Apps Script. Set `TERM_START` to the official term
   start and keep this value fixed during timetable edits. Set
   `ALLOCATION_IMPORT_URL` and the matching `ALLOCATION_IMPORT_KEY` in Script
   Properties. Run `buildAndCache()` as the script owner and check its execution
   log. Confirm the public `ALLOCATION_VERSION` matches the imported version.
3. Sign in as two staging students with different allocations. Verify automatic
   selection, manual overrides, reconnect and same-device account changes.
   Test a verified account absent from the roster and an account without a
   verified primary address. Inspect both cached and forced public feed
   responses for `STUDENTS`, and confirm the published bundle and service-worker
   caches contain only public timetable data.
4. Publish and move a staging class. Compare Today, the notice, the reminder
   and a calendar subscription with the original event UID. Practice rollover
   with a second official term start, then verify previous term archive access
   and rollback to the previous public build. Set the calendar deployment's
   public Supabase URL and anon key at runtime, and apply the notification
   trace migration before probing publish and delivery.

## Release order

Apply the database migration and deploy the private functions first. Seed and
verify the private roster before activating the roster-free public feed. One
option is to use a separate script deployment to seed the private import while
the current public deployment still serves existing clients. Publish the
compatible app and confirm its service worker activates, then upgrade the
original feed deployment at its existing URL. Keep one active roster publisher
and verify the served and imported versions match after the switch. Disable
superseded public Apps Script deployments that still serve the roster. Older clients can use saved
enrolment or manual course selection until they update. Keep rollback builds
free of the bulk roster and retain the last successful private import.
