-- get_admin_stats() must only answer admins.
--
-- 20261104121000 put a permission check on it, but the public function was later
-- replaced by an unchecked version that also returns who has notifications on, so any
-- signed-in student could read those account ids. This puts the check back and keeps
-- the same result for admins. The admin screens' "Copy SQL" button copies this file.
create or replace function admin_internal.get_admin_stats()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with dev_ids as (
    select m.dev_user_id as id from public._migration_map m where m.dev_user_id is not null
  ),
  subs as (
    select ps.user_id from public.push_subscriptions ps
    where not exists (select 1 from dev_ids where dev_ids.id = ps.user_id)
  )
  select jsonb_build_object(
    'push_subscriptions', (select count(*) from subs),
    'push_users', (select count(distinct user_id) from subs),
    'push_user_ids', (select coalesce(jsonb_agg(distinct user_id), '[]'::jsonb) from subs),
    'friend_pings', (select count(*) from public.friend_pings),
    'skips_by_course', (
      -- session_key: YYYY-MM-DD_HH:MM_CODE_SECTION; part 3 is the course code
      select coalesce(jsonb_agg(jsonb_build_array(s.code, s.cnt) order by s.cnt desc), '[]'::jsonb)
      from (
        select split_part(a.session_key, '_', 3) as code, count(*) as cnt
        from public.attendance a
        where a.status = 'absent'
          and not exists (select 1 from dev_ids where dev_ids.id = a.user_id)
          and split_part(a.session_key, '_', 3) <> ''
        group by 1
        order by cnt desc
        limit 5
      ) s
    )
  );
$$;
revoke all on function admin_internal.get_admin_stats() from public, anon, authenticated;

create or replace function public.get_admin_stats()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  -- The service role is the server's own key (scripts/fetch-current-stats.mjs).
  if coalesce(auth.role(), '') <> 'service_role'
     and not public.admin_has_capability('diagnostics.read') then
    raise exception 'Required admin capability missing' using errcode = '42501';
  end if;
  return admin_internal.get_admin_stats();
end
$$;
revoke all on function public.get_admin_stats() from public, anon;
grant execute on function public.get_admin_stats() to authenticated, service_role;
