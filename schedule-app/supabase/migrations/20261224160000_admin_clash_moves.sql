-- For the admin site: when the section roster last arrived, and which students the
-- timetable sheet asks to attend a session with the other section.
--
-- The roster stays private: it holds hashed emails, so accounts are matched here and
-- only their ids are returned, and only to roles that may already read students.
-- Read only. Each student's answer is already in their profile.
create or replace function public.admin_clash_moves(p_term_start date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_version bigint;
  v_flags jsonb;
  v_result jsonb;
begin
  if not public.admin_has_capability('admin.read') then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select source_version, clash_flags into v_version, v_flags
    from public.student_allocation_rosters where term_start = p_term_start;
  if not found then return null; end if;

  v_result := jsonb_build_object(
    'updated_at', v_version,
    'listed', (select count(*) from jsonb_each(v_flags) e where jsonb_array_length(e.value) > 0)
  );
  if not public.admin_has_capability('support.read') then return v_result; end if;

  return v_result || jsonb_build_object('students', coalesce((
    select jsonb_agg(jsonb_build_object('user_id', matched.user_id, 'flags', matched.flags))
    from (
      -- An email can sit on an old and a new account; take the one in use.
      select distinct on (e.key) p.user_id, e.value as flags
      from jsonb_each(v_flags) e
      join public.profiles p
        on encode(sha256(convert_to(lower(btrim(p.email)), 'UTF8')), 'hex') = e.key
      where jsonb_array_length(e.value) > 0
      order by e.key, p.last_seen_at desc nulls last, p.user_id
    ) matched
  ), '[]'::jsonb));
end
$$;

revoke all on function public.admin_clash_moves(date) from public, anon;
grant execute on function public.admin_clash_moves(date) to authenticated;
