-- get_cron_health() was hitting "canceling statement due to statement timeout".
-- Cause: cron.job_run_details had grown unbounded (~454k rows / 228 MB since
-- July — two every-minute jobs) with only a PK index, so the per-job
-- "latest run" lateral lookup sorted the whole table once per job.
--
-- Fix: (1) purge history older than 7 days (prod purge was run in date-range
-- batches before this file to stay under the API timeout; re-running is a
-- cheap no-op), (2) best-effort index for the latest-run lookup (cron schema is
-- owned by supabase_admin on hosted projects, so this may be skipped),
-- (3) a daily pg_cron job that keeps retention at 7 days from now on.
-- Note: the cleanup job's schedule is daily, so health-monitor's isFrequent()
-- exempts it from staleness alerts.

delete from cron.job_run_details where start_time < now() - interval '7 days';

do $$
begin
  create index if not exists job_run_details_jobid_start_idx
    on cron.job_run_details (jobid, start_time desc);
exception when insufficient_privilege then
  raise notice 'skipping cron.job_run_details index (not owner); retention alone keeps the table small';
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'cron-history-cleanup';
select cron.schedule(
  'cron-history-cleanup',
  '17 21 * * *', -- 02:47 IST, outside class hours
  $$delete from cron.job_run_details where start_time < now() - interval '7 days'$$
);

-- The purge frees rows but cannot shrink the heap (we don't own the table, so
-- no VACUUM FULL / index), and a per-job lateral lookup seq-scans the whole
-- heap once PER JOB. Rewrite as a single DISTINCT ON pass: one scan total.
create or replace function admin_internal.get_cron_health()
returns table(jobname text, schedule text, active boolean, last_run timestamptz, status text, message text)
language plpgsql security definer set search_path to 'public', 'cron' as $function$
begin
  return query
    with latest as (
      select distinct on (r.jobid) r.jobid, r.start_time, r.status, r.return_message
      from cron.job_run_details r
      order by r.jobid, r.start_time desc
    )
    select j.jobname::text, j.schedule::text, j.active,
           d.start_time as last_run, d.status::text, d.return_message::text as message
    from cron.job j
    left join latest d on d.jobid = j.jobid
    order by j.jobname;
exception when others then
  return; -- pg_cron unavailable or no permission — return empty set
end;
$function$;
