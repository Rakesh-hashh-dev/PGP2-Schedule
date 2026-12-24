-- Which app version each student last opened, so health-monitor can spot
-- students stuck on an old build. No policies: students write only through
-- record_app_version(), admins read only through get_app_versions(), and the
-- edge function reads both tables with the service role.
create table if not exists public.app_version_checkins (
  user_id text primary key,
  version text not null check (char_length(version) between 1 and 64),
  first_seen_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

-- First-ever sighting of each version, never updated. This decides "latest".
-- It cannot be derived from the one-row-per-student table above: a row's
-- first_seen_at resets when its student changes version, so someone reopening
-- an old build would make that old build look brand new.
create table if not exists public.app_versions (
  version text primary key check (char_length(version) between 1 and 64),
  first_seen_at timestamptz not null default now()
);

alter table public.app_version_checkins enable row level security;
alter table public.app_versions enable row level security;
revoke all on public.app_version_checkins from public, anon, authenticated;
revoke all on public.app_versions from public, anon, authenticated;
grant select on public.app_version_checkins, public.app_versions to service_role;

create or replace function public.record_app_version(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := auth.jwt()->>'sub';
begin
  if v_user is null or v_user = '' then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if p_version is null or char_length(p_version) not between 1 and 64 then
    raise exception 'Invalid version' using errcode = '22023';
  end if;

  insert into public.app_versions (version)
  values (p_version)
  on conflict (version) do nothing;

  insert into public.app_version_checkins as c (user_id, version)
  values (v_user, p_version)
  on conflict (user_id) do update set
    version = excluded.version,
    first_seen_at = case when c.version = excluded.version then c.first_seen_at else now() end,
    seen_at = now();
end;
$$;

create or replace function public.get_app_versions()
returns table(version text, students bigint, is_latest boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if public.is_admin() is not true then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  return query
    select c.version,
           count(*)::bigint,
           c.version = (
             select v.version from public.app_versions v
             order by v.first_seen_at desc, v.version desc
             limit 1
           )
    from public.app_version_checkins c
    where c.seen_at >= now() - interval '7 days'
    group by c.version
    order by 3 desc, 2 desc, 1 desc;
end;
$$;

revoke all on function public.record_app_version(text) from public, anon;
revoke all on function public.get_app_versions() from public, anon;
grant execute on function public.record_app_version(text) to authenticated;
grant execute on function public.get_app_versions() to authenticated;
