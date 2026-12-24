-- Every student downloads system_config.flags, and most of it was old admin
-- snapshots (flags.configHistory). Copy them to an admin-only table.
--
-- Additive: safe to run BEFORE the new frontend ships. Run it first. The live
-- row is not changed here; 20261224149000 removes configHistory afterwards.
begin;

create table if not exists public.admin_config_history (
  id bigint generated always as identity primary key,
  saved_at timestamptz,
  author text,
  flags jsonb not null,
  unique (saved_at, author)
);
alter table public.admin_config_history enable row level security;
revoke all on public.admin_config_history from public, anon, authenticated;
grant select on public.admin_config_history to authenticated;
drop policy if exists "Admins read config history" on public.admin_config_history;
create policy "Admins read config history" on public.admin_config_history
  for select to authenticated using ((select public.is_admin()));

insert into public.admin_config_history (saved_at, author, flags)
select distinct s.saved_at, s.author, s.flags
from (
  select
    case
      when e->>'timestamp' ~ '^\d{4}-\d{2}-\d{2}[T ]' then (e->>'timestamp')::timestamptz
      when e->>'timestamp' ~ '^\d{12,14}$' then to_timestamp((e->>'timestamp')::bigint / 1000.0)
    end as saved_at,
    e->>'author' as author,
    coalesce(e->'flags', 'null'::jsonb) as flags
  from public.system_config c
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(c.flags->'configHistory') = 'array' then c.flags->'configHistory' else '[]'::jsonb end
  ) e
  where c.id = 'global'
) s
where not exists (
  select 1 from public.admin_config_history h
  where h.saved_at is not distinct from s.saved_at
    and h.author is not distinct from s.author
    and h.flags = s.flags
)
on conflict (saved_at, author) do nothing;

-- api/calendar.js reads with the public key and no login. These two functions
-- are all it needs once system_config itself becomes signed-in only. Both
-- return NULL when the config row is missing, so the feed fails instead of
-- publishing a timetable without the admin's changes.
create or replace function public.published_class_overrides()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce(jsonb_typeof(c.flags->'classOverrides'), 'null') = 'null' then '{}'::jsonb
    else c.flags->'classOverrides'
  end
  from public.system_config c
  where c.id = 'global';
$$;
revoke all on function public.published_class_overrides() from public;
grant execute on function public.published_class_overrides() to anon, authenticated;

-- The attendance links in calendar events follow these three admin settings.
create or replace function public.published_calendar_switches()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'enableAttendance', c.flags->'enableAttendance',
    'enableRegistroSync', c.flags->'enableRegistroSync',
    'registroAttendanceUrl', c.flags->'registroAttendanceUrl'
  ))
  from public.system_config c
  where c.id = 'global';
$$;
revoke all on function public.published_calendar_switches() from public;
grant execute on function public.published_calendar_switches() to anon, authenticated;

-- Cohort usage by IST weekday (0 = Monday) and hour, last 30 IST days.
-- Malformed hour keys or counts are ignored.
create or replace function public.get_hourly_activity_heatmap()
returns table (day_of_week int, hour int, count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return query
    select t.d_idx, t.h_idx, sum(t.n)::bigint
    from (
      select
        extract(isodow from a.activity_date)::int - 1 as d_idx,
        case when h.key ~ '^([01]?[0-9]|2[0-3])$' then h.key::int end as h_idx,
        case when h.value ~ '^[0-9]{1,9}$' then h.value::bigint end as n
      from public.user_daily_activity a
      cross join lateral jsonb_each_text(
        case when jsonb_typeof(a.hourly_heartbeats) = 'object' then a.hourly_heartbeats else '{}'::jsonb end
      ) h
      where a.activity_date >= timezone('Asia/Kolkata', now())::date - 29
    ) t
    where t.h_idx is not null and t.n is not null
    group by t.d_idx, t.h_idx
    order by t.d_idx, t.h_idx;
end;
$$;
revoke all on function public.get_hourly_activity_heatmap() from public, anon;
grant execute on function public.get_hourly_activity_heatmap() to authenticated;

notify pgrst, 'reload schema';
commit;
