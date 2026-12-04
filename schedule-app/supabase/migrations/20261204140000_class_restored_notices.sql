-- "Class is back on" alerts.
--
-- Design: a stateless, idempotent sweep (not a trigger on system_config.flags).
-- Overrides reach flags through several write paths (admin publish with/without
-- notices, scheduled publishes, dispatch-scheduled-pushes, direct edits); a
-- trigger would have to diff old/new JSON on every one of them and would race
-- the publish RPC's own notice emission. The sweep instead starts from the
-- evidence that matters: a `class_cancelled` notification a student really
-- received (dedup `cancel:<date>:<code>:<section>[@slot]`). If that class is
-- still upcoming and its override is no longer cancelled, the student gets ONE
-- "back on" notification, keyed on the cancel notification's id (so repeated
-- sweeps, and cancel -> restore -> cancel -> restore cycles for which no new
-- cancel alert was ever sent, never duplicate). Students who were never told it
-- was cancelled get nothing. Called by the schedule-diff edge function (cron,
-- every 10 min); service_role only.
--
-- Skips users an admin publication already told about the reinstatement
-- (`publication:<rev>:<date>:<key>` row newer than the cancel alert).
begin;

create or replace function public.emit_class_restored_notices() returns integer
language plpgsql security definer set search_path=public as $$
declare
  flags jsonb;
  today_ist date:=(now() at time zone 'Asia/Kolkata')::date;
  n record;
  slot text; base_key text; ovr jsonb; base_ovr jsonb; slot_ovr jsonb; eff_type text;
  day_label text; start_txt text; time_txt text; sec_txt text; expires timestamptz;
  created integer:=0; changed integer;
begin
  select s.flags into flags from public.system_config s where s.id='global';
  if flags is null then return 0; end if;

  for n in
    select id,user_id,dedup_key,data,created_at from public.notifications
    where type='class_cancelled' and dedup_key like 'cancel:%'
      and created_at>now()-interval '14 days'
      and (data->>'expires_at')::timestamptz>now()
  loop
    slot:=substring(n.dedup_key from '@([0-9]{1,2}:[0-9]{2})$');
    base_key:=(n.data->>'code')||case when n.data->>'section' in ('A','B') then '_'||(n.data->>'section') else '' end;
    ovr:=flags->'classOverrides'->(n.data->>'date');
    base_ovr:=coalesce(ovr->base_key,ovr->(n.data->>'code'));
    slot_ovr:=case when slot is not null then coalesce(ovr->(base_key||'@'||slot),ovr->((n.data->>'code')||'@'||slot)) end;
    -- Same layering as lookupOverride(): a session override sits on the base.
    eff_type:=coalesce(slot_ovr->>'type',base_ovr->>'type');
    if eff_type='cancelled' then continue; end if;

    if exists(select 1 from public.notifications p where p.user_id=n.user_id
        and p.dedup_key like 'publication:%:'||(n.data->>'date')||':'||base_key||coalesce('@'||slot,'')
        and p.created_at>=n.created_at) then continue; end if;

    expires:=(n.data->>'expires_at')::timestamptz;
    start_txt:=to_char(expires at time zone 'Asia/Kolkata','HH24:MI');
    time_txt:=case when start_txt='23:59' then null else to_char(expires at time zone 'Asia/Kolkata','FMHH12:MI AM') end;
    day_label:=case when n.data->>'date'=today_ist::text then 'Today'
      when n.data->>'date'=(today_ist+1)::text then 'Tomorrow'
      else to_char((n.data->>'date')::date,'Dy, FMDD Mon') end;
    sec_txt:=case when n.data->>'section' in ('A','B') then 'Section '||(n.data->>'section') end;

    insert into public.notifications(user_id,type,title,body,url,icon,data,dedup_key)
      values(n.user_id,'class_cancelled',
        (n.data->>'code')||' is back on '||case when day_label in ('Today','Tomorrow') then lower(day_label) else day_label end,
        concat_ws(E'\n',
          concat_ws(' · ',day_label,case when day_label in ('Today','Tomorrow') then to_char((n.data->>'date')::date,'Dy, FMDD Mon') end,time_txt,sec_txt),
          'The earlier cancellation was withdrawn. Your timetable is updated.'),
        '/?view=today','/icon-192.png',
        jsonb_build_object('code',n.data->>'code','section',n.data->>'section','date',n.data->>'date',
          'restored',true,'cancel_notification_id',n.id,'urgency','high','ttl',21600,'expires_at',expires),
        'restore:'||n.id)
      on conflict(user_id,dedup_key) do nothing;
    get diagnostics changed=row_count; created:=created+changed;
  end loop;
  return created;
end $$;

revoke all on function public.emit_class_restored_notices() from public,anon,authenticated;
grant execute on function public.emit_class_restored_notices() to service_role;

commit;
