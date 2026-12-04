-- 2026-12-04 audit #6: admin role expiry (commit 1c1ce86) was client-only.
-- The expiry lived in the world-readable flags.adminRoleExpiries map and only
-- greyed out UI; admin_role() / admin_has_capability() ignored it, so an
-- "expired" admin kept full database access. Expiry now lives on public.admins
-- and admin_role() — which every capability check goes through — enforces it.
begin;

alter table public.admins add column if not exists expires_at timestamptz;
comment on column public.admins.expires_at is
  'When set, the role stops granting any capability after this instant (enforced in admin_role()).';

-- Carry over expiries already set through the old client-only path.
update public.admins a
   set expires_at = (sc.flags -> 'adminRoleExpiries' ->> a.user_id)::timestamptz
  from public.system_config sc
 where sc.id = 'global'
   and a.expires_at is null
   and jsonb_typeof(sc.flags -> 'adminRoleExpiries') = 'object'
   and (sc.flags -> 'adminRoleExpiries' ->> a.user_id) is not null;

-- The flag is obsolete and leaked the admin roster to every student.
update public.system_config set flags = flags - 'adminRoleExpiries'
 where flags ? 'adminRoleExpiries';

create or replace function public.admin_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.admins
   where user_id = auth.jwt()->>'sub'
     and (expires_at is null or expires_at > now());
$$;
revoke all on function public.admin_role() from public, anon;
grant execute on function public.admin_role() to authenticated;

-- 3-arg admin_set_role. The 2-arg form is dropped so PostgREST never has to
-- pick between overloads; 2-arg callers still work via the default.
drop function if exists public.admin_set_role(text, text);
create or replace function public.admin_set_role(p_user_id text, p_role text, p_expires_at timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(611041210);
  if not public.admin_has_capability('roles.manage') then raise exception 'Superadmin access required' using errcode = '42501'; end if;
  if p_user_id is null or btrim(p_user_id) = '' or p_role is null
     or p_role not in ('monitor','superadmin','schedule_editor','communications_editor','moderator') then
    raise exception 'A user and valid role are required' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'Expiry must be in the future' using errcode = '22023';
  end if;
  -- Never leave the system without a permanent, active superadmin.
  if (p_role <> 'superadmin' or p_expires_at is not null)
     and exists (select 1 from public.admins where user_id = p_user_id and role = 'superadmin')
     and (select count(*) from public.admins
           where role = 'superadmin' and expires_at is null and user_id <> p_user_id) = 0 then
    raise exception 'Cannot demote or time-limit the last permanent superadmin' using errcode = '23514';
  end if;
  insert into public.admins (user_id, role, added_by, expires_at)
       values (p_user_id, p_role, auth.jwt()->>'sub', p_expires_at)
  on conflict (user_id) do update
       set role = excluded.role, added_by = excluded.added_by, expires_at = excluded.expires_at;
  insert into public.admin_audit_logs (admin_id, action, details)
       values (auth.jwt()->>'sub', 'admin_role_changed',
               jsonb_build_object('user_id', p_user_id, 'role', p_role, 'expires_at', p_expires_at));
end $$;
revoke all on function public.admin_set_role(text, text, timestamptz) from public, anon;
grant execute on function public.admin_set_role(text, text, timestamptz) to authenticated;

-- Roster now reports expiry (return type changes, so drop + recreate).
drop function if exists public.admin_list_roles();
create function public.admin_list_roles()
returns table (user_id text, role text, added_at timestamptz, added_by text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.user_id, a.role, a.added_at, a.added_by, a.expires_at
    from public.admins a
   where public.is_admin()
   order by a.role, a.added_at;
$$;
revoke all on function public.admin_list_roles() from public, anon;
grant execute on function public.admin_list_roles() to authenticated;

-- Service-side helper for health-monitor: active admin ids (no JWT context).
create or replace function public.active_admin_ids()
returns setof text language sql stable security definer set search_path = public as $$
  select user_id from public.admins where expires_at is null or expires_at > now();
$$;
revoke all on function public.active_admin_ids() from public, anon, authenticated;
grant execute on function public.active_admin_ids() to service_role;

commit;
