-- Follow-up to 20261204122000_admin_role_expiry: two functions read
-- public.admins directly instead of going through admin_role(), so they
-- ignored admins.expires_at:
--   * admin_internal.publish_domain — an expired schedule/communications
--     editor (or a scheduled job created by one) could still publish;
--   * admin_moderate_content — a report could be assigned to an expired moderator.
-- Patch the live definitions in place (robust to later redefinitions) and fail
-- loudly if the expected text isn't there.
do $$
declare def text; patched text;
begin
  def := pg_get_functiondef('admin_internal.publish_domain(text,jsonb,bigint,text)'::regprocedure);
  patched := replace(def,
    'select role into actor_role from public.admins where user_id=p_actor;',
    'select role into actor_role from public.admins where user_id=p_actor and (expires_at is null or expires_at > now());');
  if patched <> def then execute patched;
  elsif position('expires_at' in def) = 0 then raise exception 'publish_domain: expected check not found';
  end if; -- else already patched (re-run)

  def := pg_get_functiondef('public.admin_moderate_content(uuid,text,text,text)'::regprocedure);
  patched := replace(def,
    'select 1 from public.admins where user_id=p_owner and role in (''moderator'',''superadmin'')',
    'select 1 from public.admins where user_id=p_owner and role in (''moderator'',''superadmin'') and (expires_at is null or expires_at > now())');
  if patched <> def then execute patched;
  elsif position('expires_at' in def) = 0 then raise exception 'admin_moderate_content: expected check not found';
  end if; -- else already patched (re-run)
end $$;

-- admin_remove_role's last-superadmin guard counted EXPIRED superadmins too, so
-- removing the only permanent/active superadmin succeeded while an expired one
-- remained — leaving nobody able to manage roles. Count only active ones.
create or replace function public.admin_remove_role(p_user_id text)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform pg_advisory_xact_lock(611041210);
  if not public.admin_has_capability('roles.manage') then raise exception 'Superadmin access required' using errcode='42501'; end if;
  if exists(select 1 from public.admins where user_id=p_user_id and role='superadmin')
    and (select count(*) from public.admins
          where role='superadmin' and user_id<>p_user_id
            and (expires_at is null or expires_at > now())) = 0 then
    raise exception 'Cannot remove the last active superadmin' using errcode='23514';
  end if;
  delete from public.admins where user_id=p_user_id;
  if found then insert into public.admin_audit_logs(admin_id,action,details)
    values(auth.jwt()->>'sub','admin_role_removed',jsonb_build_object('user_id',p_user_id)); end if;
end;
$$;
revoke all on function public.admin_remove_role(text) from public, anon;
grant execute on function public.admin_remove_role(text) to authenticated;
