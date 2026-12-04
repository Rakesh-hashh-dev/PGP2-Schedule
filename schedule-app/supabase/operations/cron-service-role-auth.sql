-- ============================================================================
-- RUNBOOK -- MUST BE RUN MANUALLY BY THE PROJECT OWNER. NOT a migration.
-- Do not run via `supabase db push`, CI, or an agent. Review every step first.
-- ============================================================================
-- Purpose (2026-12-04 audit): the edge functions now authenticate the cron with
-- `Authorization: Bearer <SERVICE_ROLE_KEY>` (supabase/functions/_shared/auth.ts).
-- The old shared PUSH_ADMIN_SECRET (x-push-key / x-admin-key headers) is only a
-- legacy fallback and should be retired. This script repoints every cron job.
--
-- Order of operations (do NOT skip or reorder):
--   0. Deploy the new edge functions (class-reminders, dispatch, schedule-diff,
--      dispatch-scheduled-pushes, health-monitor, send-push, get-metrics,
--      apply-scheduled-config) -- they still accept the legacy secret, so the
--      old cron keeps working during the cut-over.
--   1. Run the DO block below in the Supabase SQL editor (prod), after
--      replacing the two placeholders. It keeps each job's existing name and
--      schedule and only swaps the command.
--   2. Verify (queries at the bottom): wait 1-2 cron ticks, confirm
--      cron.job_run_details shows status 'succeeded' and
--      net._http_response shows 200 (not 401) for every function.
--   3. ONLY THEN retire the legacy secret (shell, not SQL):
--        a) supabase secrets set PUSH_ADMIN_SECRET=<new-random-value>   (rotate;
--           the old value has been in cron.job commands / possibly logs)
--        b) update any remaining caller that still needs it (none expected);
--        c) supabase secrets unset PUSH_ADMIN_SECRET --project-ref <ref>
--   4. Remove the obsolete sync-map function (it now just returns 410):
--        supabase functions delete sync-map --project-ref <ref>
--   5. Anything that stored the old secret (Vercel env, Apps Script, notes)
--      should be scrubbed.
--
-- PLACEHOLDERS (replace before running):
--   <PROJECT_REF>       e.g. abcdefghijklmnop   (Project Settings -> General)
--   <SERVICE_ROLE_KEY>  Project Settings -> API -> service_role secret
-- The key ends up inside cron.job.command (visible to the postgres role only);
-- that is the same exposure as the previous x-push-key setup.
-- ============================================================================

do $$
declare
  fn      text;
  j       record;
  cmd     text;
  base    text := 'https://<PROJECT_REF>.supabase.co/functions/v1/';
  fns     text[] := array[
    'class-reminders',            -- every 5 min
    'dispatch',                   -- job usually 'termflow-dispatch', every minute
    'schedule-diff',              -- job usually 'termflow-schedule-diff', */10
    'dispatch-scheduled-pushes',  -- every minute
    'health-monitor',             -- every 15 min
    'apply-scheduled-config'      -- every minute
  ];
begin
  foreach fn in array fns loop
    cmd := format($c$
      select net.http_post(
        url     := %L,
        headers := jsonb_build_object(
          'Content-Type',  'application/json',
          'Authorization', 'Bearer <SERVICE_ROLE_KEY>'
        ),
        body    := '{}'::jsonb
      )
    $c$, base || fn);
    -- Match by target URL so job names/schedules need not be known here.
    -- (Underscore-safe: the function name is matched with its URL prefix.)
    for j in select jobid, jobname, schedule from cron.job
              where command like '%/functions/v1/' || fn || '''%'
                 or command like '%/functions/v1/' || fn || '"%'
                 or command like '%/functions/v1/' || fn || ' %' loop
      perform cron.alter_job(j.jobid, command := cmd);
      raise notice 'Updated job % (%) [%] -> %', j.jobid, j.jobname, j.schedule, fn;
    end loop;
    if not found then
      raise warning 'No cron job found for function % -- create it from supabase/operations/setup_*_cron.sql (class-reminders: schedule ''*/5 * * * *'', name e.g. ''termflow-class-reminders'').', fn;
    end if;
  end loop;
end $$;

-- If a job did not exist (warning above) create it explicitly, for example:
-- select cron.schedule('termflow-class-reminders', '*/5 * * * *', $$
--   select net.http_post(
--     url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/class-reminders',
--     headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <SERVICE_ROLE_KEY>'),
--     body    := '{}'::jsonb) $$);

-- ---------------------------------------------------------------------------
-- Verification (run a minute or two later)
-- ---------------------------------------------------------------------------
-- 1) No job should still reference the legacy headers:
--    select jobid, jobname from cron.job
--     where command ilike '%x-push-key%' or command ilike '%x-admin-key%' or command ilike '%PUSH_ADMIN_SECRET%';
--    -- expect 0 rows
-- 2) Recent runs:
--    select j.jobname, d.status, d.start_time from cron.job_run_details d
--      join cron.job j using (jobid) order by d.start_time desc limit 30;
-- 3) HTTP results (expect 200/202, never 401/403):
--    select status_code, left(content::text, 80), created from net._http_response order by created desc limit 30;
