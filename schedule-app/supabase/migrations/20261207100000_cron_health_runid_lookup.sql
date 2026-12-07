-- get_cron_health() still intermittently hit the 8s statement_timeout after
-- 20261206130000. The DISTINCT ON rewrite seq-scans cron.job_run_details, and
-- the heap stays ~228 MB after the purge (we can't VACUUM FULL / index a
-- supabase_admin-owned table), so a scan took ~3.3s warm and >8s cold.
--
-- Fix: per-job latest run via backward scan of the runid primary key
-- (runid is a monotonic bigserial, so highest runid = latest run). Measured
-- 2ms on prod vs 3.3s. Worst case (a job with no run in the 7-day retention
-- window) walks the PK index once — still only ~25k index entries.
create or replace function admin_internal.get_cron_health()
returns table(jobname text, schedule text, active boolean, last_run timestamptz, status text, message text)
language plpgsql security definer set search_path to 'public', 'cron' as $function$
begin
  return query
    select j.jobname::text, j.schedule::text, j.active,
           d.start_time as last_run, d.status::text, d.return_message::text as message
    from cron.job j
    left join lateral (
      select r.start_time, r.status, r.return_message
      from cron.job_run_details r
      where r.jobid = j.jobid
      order by r.runid desc
      limit 1
    ) d on true
    order by j.jobname;
exception when others then
  return; -- pg_cron unavailable or no permission — return empty set
end;
$function$;
