-- For the admin site: the courses and sections the timetable sheet lists for each
-- student, so their app can be compared with it.
--
-- The roster stays private: it holds hashed emails, so accounts are matched here and
-- only their ids are returned, and only to roles that may already read students.
-- Read only.
create or replace function public.admin_roster_check(p_term_start date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_version bigint;
  v_roster jsonb;
begin
  if not public.admin_has_capability('support.read') then
    raise exception 'Student support permission required' using errcode = '42501';
  end if;

  select source_version, allocations into v_version, v_roster
    from public.student_allocation_rosters where term_start = p_term_start;
  if not found then return null; end if;

  return jsonb_build_object(
    'updated_at', v_version,
    'listed', (select count(*) from jsonb_object_keys(v_roster)),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', matched.user_id, 'courses', matched.courses))
      from (
        -- An email can sit on an old and a new account; take the one in use.
        select distinct on (e.key) p.user_id, e.value as courses
        from jsonb_each(v_roster) e
        join public.profiles p
          on encode(sha256(convert_to(lower(btrim(p.email)), 'UTF8')), 'hex') = e.key
        order by e.key, p.last_seen_at desc nulls last, p.user_id
      ) matched
    ), '[]'::jsonb)
  );
end
$$;

revoke all on function public.admin_roster_check(date) from public, anon;
grant execute on function public.admin_roster_check(date) to authenticated;
