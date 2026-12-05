-- health-monitor (edge fn, service-role bearer) calls get_cron_health(), but
-- 20261104121000 wrapped it in admin_has_capability('diagnostics.read'), which
-- is always false for the service role (no admin `sub` claim) → every run
-- raised "Required admin capability missing" and alerted admins about it.
-- Let the service role through; browser callers still need diagnostics.read.
-- Scoped to this one wrapper on purpose: widening admin_has_capability() would
-- also make the audit trigger treat cron/service writes as admin mutations.
begin;
create or replace function public.get_cron_health()
returns table(jobname text, schedule text, active boolean, last_run timestamptz, status text, message text)
language plpgsql security definer set search_path=public as $body$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and not public.admin_has_capability('diagnostics.read') then
    raise exception 'Required admin capability missing' using errcode='42501';
  end if;
  return query select * from admin_internal.get_cron_health();
end;
$body$;
revoke all on function public.get_cron_health() from public, anon;
grant execute on function public.get_cron_health() to authenticated, service_role;
commit;
