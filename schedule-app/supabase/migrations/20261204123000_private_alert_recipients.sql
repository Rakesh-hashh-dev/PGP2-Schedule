-- 2026-12-04 audit (low): flags.alertRecipients (admin user ids) and the
-- obsolete flags.adminRoleExpiries sat in the world-readable system_config
-- blob. Alert recipients move to an admin-only table; both keys join the
-- private-key lists so they can never be published again.
--
-- Backward compatibility: an older admin client that still carries these keys
-- in a config save must NOT start failing, so the reject trigger now silently
-- drops the two legacy keys (recursively, incl. configHistory snapshots)
-- before applying its existing hard rejection of adminNotes/adminRoles.
begin;

create table if not exists public.admin_alert_recipients (
  user_id  text primary key,
  added_by text,
  added_at timestamptz not null default now()
);
alter table public.admin_alert_recipients enable row level security;
revoke all on public.admin_alert_recipients from public, anon, authenticated;
-- No client policies: reads/writes go through the RPCs below; the
-- health-monitor edge function uses the service role.
grant select on public.admin_alert_recipients to service_role;

-- Carry over the existing list.
insert into public.admin_alert_recipients (user_id, added_by)
select distinct r.value, 'migration:private-alert-recipients'
  from public.system_config sc
 cross join lateral jsonb_array_elements_text(
   case when jsonb_typeof(sc.flags -> 'alertRecipients') = 'array' then sc.flags -> 'alertRecipients' else '[]'::jsonb end
 ) as r(value)
 where sc.id = 'global' and btrim(r.value) <> ''
on conflict do nothing;

-- Recursive removal of arbitrary keys (used for the legacy keys).
create or replace function public.admin_strip_keys(p_value jsonb, p_keys text[])
returns jsonb language plpgsql immutable set search_path = public as $$
declare result jsonb; pair record;
begin
  case jsonb_typeof(p_value)
  when 'object' then
    result := '{}'::jsonb;
    for pair in select key, value from jsonb_each(p_value) loop
      if not (pair.key = any (p_keys)) then
        result := result || jsonb_build_object(pair.key, public.admin_strip_keys(pair.value, p_keys));
      end if;
    end loop;
    return result;
  when 'array' then
    select coalesce(jsonb_agg(public.admin_strip_keys(value, p_keys) order by ord), '[]'::jsonb)
      into result from jsonb_array_elements(p_value) with ordinality as a(value, ord);
    return result;
  else return p_value;
  end case;
end;
$$;

-- Private-key list now includes both keys.
create or replace function public.admin_strip_private_config(p_value jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare result jsonb; pair record;
begin
  case jsonb_typeof(p_value)
  when 'object' then
    result := '{}'::jsonb;
    for pair in select key, value from jsonb_each(p_value) loop
      if pair.key not in ('adminNotes', 'adminRoles', 'adminRoleExpiries', 'alertRecipients') then
        result := result || jsonb_build_object(pair.key, public.admin_strip_private_config(pair.value));
      end if;
    end loop;
    return result;
  when 'array' then
    select coalesce(jsonb_agg(public.admin_strip_private_config(value) order by ord), '[]'::jsonb)
      into result from jsonb_array_elements(p_value) with ordinality as a(value, ord);
    return result;
  else return p_value;
  end case;
end;
$$;

create or replace function public.admin_config_domain(p_key text) returns text language sql immutable as $$
  select case when p_key='classOverrides' then 'schedule'
    when p_key=any(array['scheduledAnnouncements','scheduledPushes','quickLinks','feedbackFlashes','feedbackFlash','updatePrompt','whatsNew','socialFlash']) then 'communications'
    when p_key=any(array['configHistory','scheduledConfigDeploys','adminNotes','adminRoles','adminRoleExpiries','alertRecipients']) then null
    else 'system' end;
$$;

-- Legacy keys are dropped, not rejected (older clients / stale drafts).
create or replace function public.admin_reject_private_config()
returns trigger language plpgsql set search_path = public as $$
begin
  new.flags := public.admin_strip_keys(new.flags, array['adminRoleExpiries', 'alertRecipients']);
  if new.flags is distinct from public.admin_strip_private_config(new.flags) then
    raise exception 'Private admin fields cannot be published. Reload Admin Tools and save notes in Private admin notes.' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Scrub what is already published, including nested configHistory snapshots.
-- (Fires the trigger above, which is now a no-op for these keys.)
update public.system_config
   set flags = public.admin_strip_keys(flags, array['adminRoleExpiries', 'alertRecipients'])
 where flags is distinct from public.admin_strip_keys(flags, array['adminRoleExpiries', 'alertRecipients']);

create or replace function public.admin_get_alert_recipients()
returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  return coalesce((select array_agg(user_id order by added_at, user_id) from public.admin_alert_recipients), '{}');
end;
$$;

create or replace function public.admin_set_alert_recipients(p_user_ids text[])
returns text[] language plpgsql security definer set search_path = public as $$
declare ids text[]; actor text := auth.jwt()->>'sub';
begin
  if not public.admin_has_capability('system.publish') then
    raise exception 'System publish access required' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct btrim(x)) filter (where btrim(x) <> ''), '{}') into ids
    from unnest(coalesce(p_user_ids, '{}')) as x;
  if cardinality(ids) > 100 or exists (select 1 from unnest(ids) i where length(i) > 256) then
    raise exception 'Too many or invalid recipients' using errcode = '22023';
  end if;
  delete from public.admin_alert_recipients where not (user_id = any (ids));
  insert into public.admin_alert_recipients (user_id, added_by)
    select i, actor from unnest(ids) i on conflict do nothing;
  insert into public.admin_audit_logs (admin_id, action, details)
    values (actor, 'alert_recipients_changed', jsonb_build_object('count', cardinality(ids)));
  return public.admin_get_alert_recipients();
end;
$$;

revoke all on function public.admin_get_alert_recipients(), public.admin_set_alert_recipients(text[]) from public, anon;
grant execute on function public.admin_get_alert_recipients(), public.admin_set_alert_recipients(text[]) to authenticated;
revoke all on function public.admin_strip_keys(jsonb, text[]) from public, anon;

commit;
