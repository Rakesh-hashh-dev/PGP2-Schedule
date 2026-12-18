begin;

-- A recent cancellation is evidence of what a recipient was told. A matching,
-- upcoming effective timetable row is evidence that the class is back on.
create or replace function public.emit_class_restored_notices() returns integer
language plpgsql security definer set search_path=public as $$
declare
  flags jsonb;
  timetable jsonb;
  day_overrides jsonb;
  today_ist date:=(now() at time zone 'Asia/Kolkata')::date;
  notice record;
  class_date text;
  course text;
  stored_section text;
  audience_section text;
  original_start text;
  slot text;
  base_key text;
  source jsonb;
  source_count integer;
  effective jsonb;
  start_text text;
  day_label text;
  expires timestamptz;
  created integer:=0;
  changed integer;
begin
  select s.flags into flags from public.system_config s where s.id='global';
  if jsonb_typeof(flags) is distinct from 'object' then return 0; end if;
  select payload->'CLASSES' into timetable from public.schedule_cache
    where id='latest' and fetched_at>=now()-interval '3 days';
  if jsonb_typeof(timetable) is distinct from 'array' then return 0; end if;

  for notice in
    select id,user_id,dedup_key,data,created_at from public.notifications
    where type='class_cancelled' and dedup_key like 'cancel:%'
      and created_at>now()-interval '14 days'
      and data->>'date'>=today_ist::text
  loop
    if exists(select 1 from public.notifications r where r.user_id=notice.user_id and r.dedup_key='restore:'||notice.id) then continue; end if;
    class_date:=notice.data->>'date';
    course:=notice.data->>'code';
    stored_section:=notice.data->>'section';
    audience_section:=coalesce(nullif(notice.data#>>'{effective,section}',''),stored_section);
    slot:=substring(notice.dedup_key from '@([0-9]{1,2}:[0-9]{2})$');
    original_start:=coalesce(slot,nullif(notice.data->>'original_start',''));
    base_key:=course||case when stored_section in ('A','B') then '_'||stored_section else '' end;
    day_overrides:=coalesce(flags->'classOverrides'->class_date,'{}');

    -- Publication already delivered the corresponding change to this student.
    if exists(select 1 from public.notifications p where p.user_id=notice.user_id
        and (
          (p.data->>'publication_revision' is not null
            and p.data->>'code'=course and p.data->>'date'=class_date
            and p.data#>>'{effective,type}' is distinct from 'cancelled'
            and p.data#>>'{effective,section}' in (audience_section,'All','Single')
            and (original_start is null or p.dedup_key like '%@'||original_start or p.data#>>'{before,start}'=original_start))
          or (p.data is null and p.dedup_key like 'publication:%:'||class_date||':'||base_key||coalesce('@'||slot,''))
        )
        and p.created_at>=notice.created_at) then continue; end if;

    -- Legacy all-day cancellation rows may lack an original start. Send only
    -- when the current source resolves uniquely, instead of guessing a session.
    select count(*),jsonb_agg(item)->0 into source_count,source
    from jsonb_array_elements(timetable) item
    where item->>'date'=class_date and item->>'code'=course
      and (audience_section is null or audience_section='All' or item->>'section' in (audience_section,'All','Single'))
      and (original_start is null or item->>'start'=original_start);
    if source_count>1 then continue; end if;
    if source_count=1 then
      effective:=admin_internal.effective_notice_class(source,day_overrides);
      original_start:=source->>'start';
    else
      -- An active, named override can be an admin-created class; an orphan
      -- room/time patch or a removed override supplies no timetable evidence.
      effective:=coalesce(day_overrides->(base_key||'@'||slot),day_overrides->base_key);
      if nullif(effective->>'name','') is null then continue; end if;
      effective:=effective||jsonb_build_object('date',class_date,'code',course,'section',stored_section);
    end if;

    if coalesce(effective->>'type','class') in ('cancelled','break','holiday') then continue; end if;
    start_text:=effective->>'start';
    if start_text is null or start_text !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' then continue; end if;
    expires:=((class_date||' '||start_text)::timestamp at time zone 'Asia/Kolkata');
    if expires<=now() then continue; end if;
    day_label:=case when class_date=today_ist::text then 'Today'
      when class_date=(today_ist+1)::text then 'Tomorrow'
      else to_char(class_date::date,'Dy, FMDD Mon') end;

    insert into public.notifications(user_id,type,title,body,url,icon,data,dedup_key)
      values(notice.user_id,'class_cancelled',
        course||' is back on '||case when day_label in ('Today','Tomorrow') then lower(day_label) else day_label end,
        concat_ws(E'\n',
          concat_ws(' · ',day_label,admin_internal.notice_time(start_text),
            case when effective->>'section' in ('A','B') then 'Section '||(effective->>'section') end,
            case when nullif(effective->>'room','') is not null then 'Room '||(effective->>'room') end),
          'The earlier cancellation was withdrawn. Your timetable is updated.'),
        '/?view=notifications','/icon-192.png',
        jsonb_build_object('code',course,'section',effective->>'section','date',class_date,
          'start',start_text,'original_start',original_start,'effective',effective,'session_verified',true,
          'restored',true,'cancel_notification_id',notice.id,'urgency','high','ttl',21600,'expires_at',expires),
        'restore:'||notice.id)
      on conflict(user_id,dedup_key) do nothing;
    get diagnostics changed=row_count; created:=created+changed;
  end loop;
  return created;
end $$;

revoke all on function public.emit_class_restored_notices() from public,anon,authenticated;
grant execute on function public.emit_class_restored_notices() to service_role;

create or replace function public.admin_notification_diagnostics(
  p_from timestamptz default now()-interval '7 days',p_to timestamptz default now(),p_type text default null,
  p_user text default null,p_before timestamptz default null,p_before_id uuid default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare output jsonb;
begin
  if not coalesce(public.admin_has_capability('diagnostics.read'),false) then raise exception 'Diagnostics access required' using errcode='42501'; end if;
  if p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '90 days' then raise exception 'Choose a date range of at most 90 days' using errcode='22023'; end if;
  with latest as (select distinct on(notification_id) * from public.admin_notification_events order by notification_id,id desc),
  evidence as (
    select n.id,n.user_id,n.type,n.title,n.created_at,coalesce(n.push_delivery_state,e.state,'pending_or_unknown') state,n.delivered_push_at is not null provider_accepted,
      n.push_checked_at,n.push_attempted_devices,n.push_accepted_devices
      from public.notifications n left join latest e on e.notification_id=n.id
    union all select e.notification_id,e.user_id,e.type,e.title,e.notification_created_at,coalesce(e.state,'unknown'),e.state='delivered',e.checked_at,e.attempted_devices,e.accepted_devices
      from latest e where not exists(select 1 from public.notifications n where n.id=e.notification_id)
  ), filtered as (select * from evidence where created_at>=greatest(p_from,now()-interval '90 days') and created_at<p_to and (p_type is null or type=p_type) and (p_user is null or user_id=p_user)),
  page as (select * from filtered where p_before is null or (created_at,id)<(p_before,p_before_id) order by created_at desc,id desc limit 51)
  select jsonb_build_object(
    'dispatch_enabled',not coalesce((select flags->'dispatchEnabled'='false'::jsonb from public.system_config where id='global'),false),
    'total',(select count(*) from filtered),'students',(select count(distinct user_id) from filtered),
    'accepted',(select count(*) from filtered where provider_accepted),'has_more',(select count(*)>50 from page),
    'rows',(select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id desc),'[]') from (
      select p.*,
        case when n.type in ('schedule_change','class_reminder','class_cancelled','daily_summary') then jsonb_strip_nulls(jsonb_build_object(
          'source',case
            when n.data->>'publication_revision' is not null then 'admin_publication'
            when n.dedup_key like 'restore:%' then 'restoration_sweep'
            when n.dedup_key like 'change:%' then 'timetable_feed'
            when n.dedup_key like 'class:%' or n.dedup_key like 'cancel:%' or n.dedup_key like 'summary:%' then 'reminder_worker'
          end,
          'publication_revision',n.data->'publication_revision',
          'feed_change_id',coalesce(n.data->>'feed_change_id',substring(n.dedup_key from '^change:(.+)$')),
          'cancel_notification_id',n.data->>'cancel_notification_id',
          'date',coalesce(n.data#>>'{effective,date}',n.data->>'date'),
          'code',coalesce(n.data#>>'{effective,code}',n.data->>'code'),
          'section',coalesce(n.data#>>'{effective,section}',n.data->>'section'),
          'start',coalesce(n.data#>>'{effective,start}',n.data->>'start'),
          'original_start',coalesce(n.data->>'original_start',n.data#>>'{before,start}'),
          'enqueued_at',n.created_at,'provider_accepted_at',n.delivered_push_at
        )) end as schedule_trace,
        (select coalesce(jsonb_agg(to_jsonb(h) order by h.id desc),'[]') from
          (select id,state,checked_at,attempted_devices,accepted_devices from public.admin_notification_events e
          where e.notification_id=p.id order by id desc limit 20) h) history
      from page p left join public.notifications n on n.id=p.id order by p.created_at desc,p.id desc limit 50
    ) r)
  ) into output;
  if p_user is not null then insert into public.admin_audit_logs(admin_id,action,details) values(auth.jwt()->>'sub','notification_lookup',jsonb_build_object('user_id',p_user,'from',p_from,'to',p_to)); end if;
  return output;
end $$;

revoke all on function public.admin_notification_diagnostics(timestamptz,timestamptz,text,text,timestamptz,uuid) from public,anon;
grant execute on function public.admin_notification_diagnostics(timestamptz,timestamptz,text,text,timestamptz,uuid) to authenticated;
commit;
