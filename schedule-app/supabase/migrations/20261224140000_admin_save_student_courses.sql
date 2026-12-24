-- public.profiles only lets a student write their own row, so admin edits to
-- other students never saved. This is the one path for them: it checks the
-- same capability the admin UI does, and refuses to overwrite a row that
-- changed since the admin read it. The existing audit_admin_mutation trigger
-- on profiles logs the write.
create or replace function public.admin_save_student_courses(p_user text, p_expected jsonb, p_courses jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current jsonb;
begin
  if public.can_write_config() is not true then
    raise exception 'Not allowed to edit student profiles' using errcode = '42501';
  end if;

  p_courses := nullif(p_courses, 'null'::jsonb);
  if p_courses is not null and pg_catalog.jsonb_typeof(p_courses) <> 'object' then
    raise exception 'courses must be a JSON object or null' using errcode = '22023';
  end if;

  select courses into v_current from public.profiles where user_id = p_user for update;
  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;
  if nullif(v_current, 'null'::jsonb) is distinct from nullif(p_expected, 'null'::jsonb) then
    -- Not 40001: PostgREST 14 treats that as temporary and retries it forever.
    raise exception 'Profile changed since it was read' using errcode = 'PT409';
  end if;

  update public.profiles set courses = p_courses, updated_at = pg_catalog.now() where user_id = p_user;
end;
$$;

revoke all on function public.admin_save_student_courses(text, jsonb, jsonb) from public, anon;
grant execute on function public.admin_save_student_courses(text, jsonb, jsonb) to authenticated;
