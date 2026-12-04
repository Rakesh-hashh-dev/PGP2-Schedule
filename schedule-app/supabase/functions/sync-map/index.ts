/**
 * sync-map — RETIRED (2026-12-04 audit).
 *
 * It recorded { email → dev_user_id } into `_migration_map` during the Clerk
 * dev→prod cutover. It only checked that an Authorization header *existed*,
 * so anyone could map any email to any dev user id, and `migrate-user` would
 * later move that dev user's data to whoever signed in with the email.
 *
 * The cutover is complete and the app no longer calls it, so it now refuses
 * every request. Prefer undeploying it outright:
 *   supabase functions delete sync-map --project-ref <ref>
 */

Deno.serve(() =>
  new Response(JSON.stringify({ ok: false, error: "sync-map is retired" }), {
    status: 410,
    headers: { "Content-Type": "application/json" },
  })
);
