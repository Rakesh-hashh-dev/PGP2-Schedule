-- The public timetable only needs aggregate section metadata. This roster is
-- populated by a trusted import and read through the student-allocation function.
create table public.student_allocation_rosters (
  term_start date primary key,
  source_version bigint not null check (source_version > 0),
  allocations jsonb not null check (jsonb_typeof(allocations) = 'object')
);

alter table public.student_allocation_rosters enable row level security;
revoke all on public.student_allocation_rosters from public, anon, authenticated;
grant select on public.student_allocation_rosters to service_role;

create function public.import_student_allocation_roster(
  p_term_start date, p_source_version bigint, p_allocations jsonb
) returns boolean
language plpgsql security definer set search_path = ''
as $$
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

  insert into public.student_allocation_rosters as roster (term_start, source_version, allocations)
  values (p_term_start, p_source_version, p_allocations)
  on conflict (term_start) do update
    set source_version = excluded.source_version, allocations = excluded.allocations
    where roster.source_version < excluded.source_version;
  return found;
end
$$;

revoke all on function public.import_student_allocation_roster(date, bigint, jsonb)
  from public, anon, authenticated;
grant execute on function public.import_student_allocation_roster(date, bigint, jsonb) to service_role;
