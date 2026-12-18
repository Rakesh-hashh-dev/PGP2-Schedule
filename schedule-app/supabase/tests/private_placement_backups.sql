begin;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"pgtap-placement-alice"}', true);

do $$
declare
  v_result jsonb;
  v_create jsonb := '[{"id":"app-1","operationId":"00000000-0000-4000-8000-000000000001","expectedVersion":0,"item":{"id":"app-1","company":"Fixture Co","notes":"Private note"}}]';
begin
  v_result := public.sync_placement_backup(v_create);
  if v_result #>> '{results,0,status}' is distinct from 'applied' or v_result #>> '{items,0,item,notes}' is distinct from 'Private note' then
    raise exception 'Owner creation failed';
  end if;
  v_result := public.sync_placement_backup('[{"id":"app-1","operationId":"00000000-0000-4000-8000-000000000002","expectedVersion":1,"item":null}]');
  if v_result #>> '{items,0,version}' is distinct from '2' or v_result #> '{items,0,item}' is distinct from 'null'::jsonb then
    raise exception 'Deletion did not persist a versioned tombstone';
  end if;
  v_result := public.sync_placement_backup(v_create);
  if v_result #>> '{results,0,version}' is distinct from '1' or v_result #>> '{items,0,version}' is distinct from '2' then
    raise exception 'An older retried write changed the current version';
  end if;
  v_result := public.sync_placement_backup('[{"id":"app-1","operationId":"00000000-0000-4000-8000-000000000003","expectedVersion":1,"item":{"id":"app-1","company":"Stale edit"}}]');
  if v_result #>> '{results,0,status}' is distinct from 'conflict' or v_result #> '{items,0,item}' is distinct from 'null'::jsonb then
    raise exception 'Stale edit resurrected a deleted item';
  end if;
end
$$;

select set_config('request.jwt.claims', '{"sub":"pgtap-placement-bob"}', true);
do $$
begin
  if jsonb_array_length(public.sync_placement_backup() -> 'items') <> 0 or exists (select from public.placement_backup_items) then
    raise exception 'Cross-account read returned private placement data';
  end if;
  begin
    insert into public.placement_backup_items values ('pgtap-placement-alice', 'injection', 1, null);
    raise exception 'Direct write bypassed the versioned RPC';
  exception when insufficient_privilege then null;
  end;
end
$$;

set local role anon;
do $$
begin
  begin
    perform public.sync_placement_backup();
    raise exception 'Anonymous backup access was granted';
  exception when insufficient_privilege then null;
  end;
end
$$;

rollback;
