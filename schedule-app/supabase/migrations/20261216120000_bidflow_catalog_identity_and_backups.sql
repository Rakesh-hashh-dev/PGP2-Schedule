-- Extend the existing revision-checked publish transaction without changing
-- the catalog shape consumed by older clients.
create function public.admin_publish_bidflow_catalog(p_payload jsonb, p_revision bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_identity jsonb := p_payload->'catalogIdentity';
  v_revision bigint;
  v_metadata jsonb;
begin
  if not coalesce(public.admin_has_capability('schedule.publish'), false) or auth.jwt()->>'sub' is null then
    raise exception 'Schedule publish permission required' using errcode = '42501';
  end if;
  if jsonb_typeof(v_identity) is distinct from 'object'
    or jsonb_typeof(v_identity->'scope') is distinct from 'string'
    or char_length(v_identity->>'scope') > 200
    or jsonb_typeof(v_identity->'entries') is distinct from 'object'
    or octet_length(v_identity::text) > 2200000 then
    raise exception 'Invalid BidFlow catalog identity' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_each(v_identity->'entries')) > 500
    or exists (
      select 1 from jsonb_each(v_identity->'entries') entry
      where char_length(entry.key) > 180
        or jsonb_typeof(entry.value) is distinct from 'object'
        or coalesce(entry.value->>'id', '') !~ '^bf:[0-9a-f-]{36}$'
        or jsonb_typeof(entry.value->'aliases') is distinct from 'array'
        or case when jsonb_typeof(entry.value->'aliases') = 'array'
          then jsonb_array_length(entry.value->'aliases') > 30 else false end
    ) then
    raise exception 'Invalid BidFlow elective identities' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(v_identity->'entries') entry
    group by entry.value->>'id' having count(*) > 1
  ) then
    raise exception 'Duplicate BidFlow elective identities' using errcode = '22023';
  end if;

  v_revision := public.admin_publish_bidflow(p_payload - 'catalogIdentity', p_revision);
  select jsonb_build_object('scope', v_identity->'scope', 'entries', v_identity->'entries',
      'publishedAt', payload #> '{bidflow,updatedAt}')
    into strict v_metadata from public.app_controls where id = 'global';
  update public.app_controls set payload = jsonb_set(payload, '{bidflowCatalogIdentity}', v_metadata)
    where id = 'global';
  update public.app_controls_versions set payload = jsonb_set(payload, '{bidflowCatalogIdentity}', v_metadata)
    where revision = v_revision;
  return v_revision;
end;
$$;

revoke all on function public.admin_publish_bidflow_catalog(jsonb, bigint) from public, anon;
grant execute on function public.admin_publish_bidflow_catalog(jsonb, bigint) to authenticated;

create table public.bidflow_backups (
  owner_id text not null,
  cycle text not null check (char_length(cycle) between 1 and 200),
  version bigint not null default 1 check (version > 0),
  workspace jsonb not null check (jsonb_typeof(workspace) = 'object' and octet_length(workspace::text) <= 1500000),
  updated_at timestamptz not null default now(),
  primary key (owner_id, cycle)
);

alter table public.bidflow_backups enable row level security;
revoke all on public.bidflow_backups from public, anon, authenticated;
grant select on public.bidflow_backups to authenticated;
create policy bidflow_backups_read_own on public.bidflow_backups
  for select to authenticated using (owner_id = (select auth.jwt()->>'sub'));

create function public.save_bidflow_backup(p_account text, p_cycle text, p_version bigint, p_workspace jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner text := auth.jwt()->>'sub';
  v_backup public.bidflow_backups;
begin
  if v_owner is null or p_account is distinct from v_owner then
    raise exception 'Sign in to back up a BidFlow plan' using errcode = '42501';
  end if;
  if p_version is null or p_version < 0 or p_cycle is null or char_length(p_cycle) not between 1 and 200
    or jsonb_typeof(p_workspace) is distinct from 'object'
    or jsonb_typeof(p_workspace->'plan') is distinct from 'object'
    or jsonb_typeof(p_workspace->'saved') is distinct from 'array'
    or octet_length(p_workspace::text) > 1500000 then
    raise exception 'Invalid BidFlow backup' using errcode = '22023';
  end if;

  if p_version = 0 then
    insert into public.bidflow_backups(owner_id, cycle, workspace)
      values (v_owner, p_cycle, p_workspace)
      on conflict (owner_id, cycle) do nothing returning * into v_backup;
    if found then return to_jsonb(v_backup) - 'owner_id'; end if;
  end if;

  select * into v_backup from public.bidflow_backups
    where owner_id = v_owner and cycle = p_cycle for update;
  if found and v_backup.workspace = p_workspace then
    return to_jsonb(v_backup) - 'owner_id';
  end if;
  if not found or v_backup.version <> p_version then
    raise exception 'BidFlow backup changed. Check the latest backup before replacing it.' using errcode = '40001';
  end if;
  update public.bidflow_backups set workspace = p_workspace, version = version + 1, updated_at = clock_timestamp()
    where owner_id = v_owner and cycle = p_cycle returning * into strict v_backup;
  return to_jsonb(v_backup) - 'owner_id';
end;
$$;

revoke all on function public.save_bidflow_backup(text, text, bigint, jsonb) from public, anon;
grant execute on function public.save_bidflow_backup(text, text, bigint, jsonb) to authenticated;

notify pgrst, 'reload schema';
