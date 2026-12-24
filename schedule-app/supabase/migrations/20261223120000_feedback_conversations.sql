-- Feedback remains the admin queue. Only the RPCs below can read private
-- images or append messages. Never return internal triage notes or owner IDs.
create table public.feedback_receipts (
  feedback_id uuid primary key references public.feedback(id) on delete cascade,
  author text not null,
  request_id uuid not null,
  screenshot bytea check (octet_length(screenshot) <= 524288 and substring(screenshot from 1 for 3) = decode('ffd8ff','hex')),
  unique(author, request_id)
);
create table public.feedback_messages (
  id bigint generated always as identity primary key,
  feedback_id uuid not null references public.feedback(id) on delete cascade,
  author text not null,
  admin_reply boolean not null,
  message text not null check (char_length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now(),
  request_id uuid not null,
  unique(author, request_id)
);
create index feedback_messages_thread on public.feedback_messages(feedback_id,id);
create index if not exists feedback_per_user on public.feedback(user_id,created_at desc);
alter table public.feedback_receipts enable row level security;
alter table public.feedback_messages enable row level security;
revoke all on public.feedback_receipts, public.feedback_messages from public, anon, authenticated;

create function public.submit_feedback(p_request uuid, p_message text, p_image text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user text := nullif(auth.jwt()->>'sub','');
  v_id uuid;
begin
  if v_user is null or p_request is null or p_message is null or char_length(trim(p_message)) not between 1 and 4000
    or length(p_image) > 700000 then raise exception 'Invalid submission'; end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || v_user,0));
  select feedback_id into v_id from public.feedback_receipts where author = v_user and request_id = p_request;
  if found then return v_id; end if;
  if (select count(*) from public.feedback where user_id=v_user and created_at > now()-interval '1 hour') >= 20
    then raise exception 'Too many submissions' using errcode='PT429'; end if;
  insert into public.feedback(user_id,message,status) values(v_user,trim(p_message),'pending') returning id into v_id;
  insert into public.feedback_receipts(feedback_id,author,request_id,screenshot)
    values(v_id,v_user,p_request,decode(p_image,'base64'));
  return v_id;
end $$;

create function public.feedback_history()
returns table(id uuid, message text, status text, created_at timestamptz, latest_reply timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id, f.message, coalesce(t.status, f.status, 'pending')::text, f.created_at,
    (select max(m.created_at) from public.feedback_messages m where m.feedback_id=f.id and m.admin_reply)
  from public.feedback f left join public.admin_feedback_triage t on t.feedback_id=f.id::text
  where f.user_id=nullif(auth.jwt()->>'sub','')
  order by f.created_at desc
$$;

create function public.feedback_last_reply()
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(m.created_at) from public.feedback_messages m join public.feedback f on f.id=m.feedback_id
  where m.admin_reply and f.user_id=nullif(auth.jwt()->>'sub','')
$$;

create function public.feedback_thread(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'image',replace(encode(r.screenshot,'base64'),chr(10),''),
    'messages',coalesce((select jsonb_agg(jsonb_build_object(
      'id',m.id,'admin',m.admin_reply,'message',m.message,'created_at',m.created_at
    ) order by m.id) from public.feedback_messages m where m.feedback_id=f.id),'[]'::jsonb))
  from public.feedback f left join public.feedback_receipts r on r.feedback_id=f.id
  where f.id=p_id and nullif(auth.jwt()->>'sub','') is not null
    and (f.user_id=auth.jwt()->>'sub' or public.is_admin())
$$;

create function public.add_feedback_message(p_id uuid,p_request uuid,p_message text,p_admin boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user text := nullif(auth.jwt()->>'sub','');
begin
  if v_user is null or p_admin is null or not exists (
    select 1 from public.feedback f where f.id=p_id and
      ((not p_admin and f.user_id=v_user) or (p_admin and public.can_write_config()))
  ) then raise exception 'Feedback unavailable' using errcode='42501'; end if;
  insert into public.feedback_messages(feedback_id,author,admin_reply,message,request_id)
    values(p_id,v_user,p_admin,trim(p_message),p_request)
    on conflict(author,request_id) do nothing;
end $$;

revoke all on function public.submit_feedback(uuid,text,text), public.feedback_history(), public.feedback_last_reply(),
  public.feedback_thread(uuid), public.add_feedback_message(uuid,uuid,text,boolean) from public, anon;
grant execute on function public.submit_feedback(uuid,text,text), public.feedback_history(), public.feedback_last_reply(),
  public.feedback_thread(uuid), public.add_feedback_message(uuid,uuid,text,boolean) to authenticated;

-- Keep old reports discoverable when a student follows up. Return only
-- attachment presence and activity, never the image itself, in queue results.
create function public.admin_feedback_activity()
returns table(feedback_id uuid,has_image boolean,awaiting_reply boolean,last_activity timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id,r.screenshot is not null,coalesce(not m.admin_reply,false),coalesce(m.created_at,f.created_at)
  from public.feedback f left join public.feedback_receipts r on r.feedback_id=f.id
  left join lateral (
    select msg.created_at,msg.admin_reply from public.feedback_messages msg
    where msg.feedback_id=f.id order by msg.id desc limit 1
  ) m on true
  where public.is_admin() and (m.created_at is not null or r.screenshot is not null)
  order by 4 desc limit 200
$$;
revoke all on function public.admin_feedback_activity() from public,anon;
grant execute on function public.admin_feedback_activity() to authenticated;
