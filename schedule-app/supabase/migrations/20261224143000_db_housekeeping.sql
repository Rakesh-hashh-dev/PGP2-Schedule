-- Database housekeeping. No visible change for students or admins.

-- 1. Access rules: read the login once per query instead of once per row.
--    Each rule keeps exactly the same logic; only auth.jwt() is wrapped in a
--    sub-select. Safe to run again: already wrapped calls are left alone.
set local search_path = public, extensions;

do $$
declare
  p record;
  wrapped constant text := '\(\s*SELECT\s+auth\.jwt\(\)(\s+AS\s+jwt)?\s*\)';
  new_using text;
  new_check text;
  stmt text;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (qual like '%auth.jwt()%' or with_check like '%auth.jwt()%')
    order by tablename, policyname
  loop
    new_using := replace(regexp_replace(p.qual, wrapped, 'auth.jwt()', 'gi'),
                         'auth.jwt()', '(select auth.jwt())');
    new_check := replace(regexp_replace(p.with_check, wrapped, 'auth.jwt()', 'gi'),
                         'auth.jwt()', '(select auth.jwt())');
    stmt := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if new_using is not null then stmt := stmt || ' using (' || new_using || ')'; end if;
    if new_check is not null then stmt := stmt || ' with check (' || new_check || ')'; end if;
    execute stmt;
  end loop;
end $$;

-- 2. share_codes had two identical "one code per student" constraints.
--    share_codes_user_id_key stays and still enforces the rule.
alter table public.share_codes drop constraint if exists share_codes_user_id_unique;

-- 3. Timed-job history: keep 2 days instead of 7, and clean up every 6 hours.
--    The health page looks back to each job's last run, so a job that only ran
--    nightly made that lookup read a whole day of history.
delete from cron.job_run_details where start_time < now() - interval '2 days';
select cron.schedule(
  'cron-history-cleanup',
  '17 */6 * * *',
  $job$delete from cron.job_run_details where start_time < now() - interval '2 days'$job$
);

-- 4. One-off pet_state copies from the October 2026 pet fixes. Every student in
--    them is still in pet_state, and nothing reads them.
drop table if exists public.pet_state_backup_20261013;
drop table if exists public.pet_state_backup_20261013_cap;
drop table if exists public.pet_state_backup_20261020;
drop table if exists public.pet_state_backup_20261020_nova;
drop table if exists public.pet_state_backup_20261020_rename;
