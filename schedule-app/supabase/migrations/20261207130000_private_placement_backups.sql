create table public.placement_backup_items (
  user_id text not null,
  item_id text not null check (char_length(item_id) between 1 and 128),
  version bigint not null check (version > 0),
  item jsonb,
  primary key (user_id, item_id),
  check (item is null or (jsonb_typeof(item) = 'object' and octet_length(item::text) <= 64000))
);

-- Keep operation identifiers after later edits so a retried request never repeats a write.
create table public.placement_backup_receipts (
  user_id text not null,
  operation_id uuid not null,
  item_id text not null,
  version bigint not null check (version > 0),
  primary key (user_id, operation_id),
  foreign key (user_id, item_id) references public.placement_backup_items (user_id, item_id) on delete cascade
);

alter table public.placement_backup_items enable row level security;
alter table public.placement_backup_receipts enable row level security;
revoke all on public.placement_backup_items, public.placement_backup_receipts from public, anon, authenticated;
grant select on public.placement_backup_items to authenticated;
create policy placement_backup_own_read on public.placement_backup_items
  for select to authenticated using (user_id = (select auth.jwt() ->> 'sub'));

create function public.sync_placement_backup(p_changes jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := nullif(auth.jwt() ->> 'sub', '');
  v_change jsonb;
  v_item_id text;
  v_operation_id uuid;
  v_item jsonb;
  v_expected bigint;
  v_version bigint;
  v_receipt public.placement_backup_receipts%rowtype;
  v_results jsonb := '[]'::jsonb;
  v_items jsonb;
  v_status text;
begin
  if v_uid is null then raise exception 'Sign in to sync placement backups' using errcode = '42501'; end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or octet_length(p_changes::text) > 2000000 then
    raise exception 'Invalid backup changes' using errcode = '22023';
  end if;
  if jsonb_array_length(p_changes) > 100 then raise exception 'Too many backup changes' using errcode = '22023'; end if;

  -- The lock covers absent rows too, so two first-time writes cannot both win.
  perform pg_advisory_xact_lock(hashtextextended('termflow-placement-backup:' || v_uid, 0));
  for v_change in select value from jsonb_array_elements(p_changes) loop
    if jsonb_typeof(v_change) <> 'object' or jsonb_typeof(v_change -> 'id') is distinct from 'string'
        or jsonb_typeof(v_change -> 'operationId') is distinct from 'string'
        or jsonb_typeof(v_change -> 'expectedVersion') is distinct from 'number'
        or not (v_change ? 'item') then
      raise exception 'Invalid backup change' using errcode = '22023';
    end if;
    v_item_id := v_change ->> 'id';
    v_operation_id := (v_change ->> 'operationId')::uuid;
    v_expected := (v_change ->> 'expectedVersion')::bigint;
    v_item := nullif(v_change -> 'item', 'null'::jsonb);
    if char_length(v_item_id) not between 1 and 128 or v_expected < 0
        or (v_item is not null and (
          jsonb_typeof(v_item) <> 'object' or v_item ->> 'id' is distinct from v_item_id
          or jsonb_typeof(v_item -> 'company') is distinct from 'string'
          or char_length(btrim(v_item ->> 'company')) not between 1 and 80
          or octet_length(v_item::text) > 64000
        )) then
      raise exception 'Invalid placement application' using errcode = '22023';
    end if;

    select * into v_receipt from public.placement_backup_receipts
      where user_id = v_uid and operation_id = v_operation_id;
    if found then
      if v_receipt.item_id is distinct from v_item_id then
        raise exception 'Backup operation already belongs to another item' using errcode = '22023';
      end if;
      v_version := v_receipt.version;
      v_status := 'applied';
    else
      select version into v_version from public.placement_backup_items
        where user_id = v_uid and item_id = v_item_id;
      v_version := coalesce(v_version, 0);
      if v_version = v_expected then
        v_version := v_version + 1;
        insert into public.placement_backup_items (user_id, item_id, version, item)
          values (v_uid, v_item_id, v_version, v_item)
          on conflict (user_id, item_id) do update set version = excluded.version, item = excluded.item;
        insert into public.placement_backup_receipts (user_id, operation_id, item_id, version)
          values (v_uid, v_operation_id, v_item_id, v_version);
        v_status := 'applied';
      else
        v_status := 'conflict';
      end if;
    end if;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'id', v_item_id, 'operationId', v_operation_id, 'status', v_status, 'version', v_version
    ));
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id', item_id, 'item', item, 'version', version) order by item_id), '[]'::jsonb)
    into v_items from public.placement_backup_items where user_id = v_uid;
  return jsonb_build_object('items', v_items, 'results', v_results);
end
$$;

revoke all on function public.sync_placement_backup(jsonb) from public, anon;
grant execute on function public.sync_placement_backup(jsonb) to authenticated;
