-- Per-student clash flags from the timetable sheet's "CLASHING (3,57,…)" notes.
-- Keyed by the same email hash as allocations; the feed script resolves the
-- sheet's registration numbers to students, so no numbers or names are stored.
-- Shape: { "<sha256 email>": [ { date, code, session, section }, … ] }

alter table public.student_allocation_rosters
  add column if not exists clash_flags jsonb not null default '{}'::jsonb;

-- Replace the 3-argument import with one taking optional clash flags. The
-- default keeps the deployed import function (3 named args) working until it
-- is redeployed.
drop function if exists public.import_student_allocation_roster(date, bigint, jsonb);

create function public.import_student_allocation_roster(
  p_term_start date, p_source_version bigint, p_allocations jsonb, p_clash_flags jsonb default '{}'::jsonb
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_flags jsonb := coalesce(p_clash_flags, '{}'::jsonb);
begin
  if p_term_start is null or p_source_version is null or p_source_version <= 0
     or p_allocations is null or jsonb_typeof(p_allocations) <> 'object'
     or p_allocations = '{}'::jsonb or octet_length(p_allocations::text) > 2000000 then
    raise exception 'Invalid allocation roster';
  end if;

  if exists (
    select 1 from jsonb_each(p_allocations) as entry(email_hash, courses)
    where email_hash !~ '^[a-f0-9]{64}$' or jsonb_typeof(courses) <> 'object'
  ) then
    raise exception 'Invalid allocation identity or course map';
  end if;

  if exists (
    select 1 from jsonb_each(p_allocations) as entry(email_hash, courses)
      cross join lateral jsonb_each(courses) as course(code, section)
    where length(code) not between 1 and 32
      or jsonb_typeof(section) <> 'string' or length(section #>> '{}') not between 1 and 32
  ) then
    raise exception 'Invalid course or section';
  end if;

  if jsonb_typeof(v_flags) <> 'object' or octet_length(v_flags::text) > 500000 then
    raise exception 'Invalid clash flags';
  end if;

  if exists (
    select 1 from jsonb_each(v_flags) as entry(email_hash, flags)
    where email_hash !~ '^[a-f0-9]{64}$' or jsonb_typeof(flags) <> 'array' or jsonb_array_length(flags) > 200
  ) then
    raise exception 'Invalid clash flag identity or list';
  end if;

  if exists (
    select 1 from jsonb_each(v_flags) as entry(email_hash, flags)
      cross join lateral jsonb_array_elements(flags) as flag(item)
    where jsonb_typeof(item) <> 'object'
      or coalesce(item->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
      or length(coalesce(item->>'code', '')) not between 1 and 32
      or length(coalesce(item->>'session', '')) not between 1 and 120
      or coalesce(item->>'section', '') not in ('A', 'B')
  ) then
    raise exception 'Invalid clash flag';
  end if;

  insert into public.student_allocation_rosters as roster (term_start, source_version, allocations, clash_flags)
  values (p_term_start, p_source_version, p_allocations, v_flags)
  on conflict (term_start) do update
    set source_version = excluded.source_version, allocations = excluded.allocations, clash_flags = excluded.clash_flags
    where roster.source_version < excluded.source_version;
  return found;
end
$$;

revoke all on function public.import_student_allocation_roster(date, bigint, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.import_student_allocation_roster(date, bigint, jsonb, jsonb) to service_role;
