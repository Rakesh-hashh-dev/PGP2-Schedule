-- Cron for dispatch-scheduled-pushes (fires admin-queued scheduledPushes /
-- scheduledBroadcasts from system_config.flags). LIVE on prod as jobid 15
-- since 2026-12-07.
--
-- Auth: service-role bearer, same as every other termflow cron job (the legacy
-- x-admin-key / PUSH_ADMIN_SECRET was unset 2026-12-05). Rather than pasting
-- the key, clone termflow-dispatch's command and swap the URL so the secret
-- never leaves the database:

select cron.schedule(
  'dispatch-scheduled-pushes',
  '* * * * *',
  (select replace(command, '/functions/v1/dispatch''', '/functions/v1/dispatch-scheduled-pushes''')
     from cron.job where jobname = 'termflow-dispatch')
);

-- Verify:   select jobid, active, command from cron.job where jobname = 'dispatch-scheduled-pushes';
-- Remove:   select cron.unschedule('dispatch-scheduled-pushes');
