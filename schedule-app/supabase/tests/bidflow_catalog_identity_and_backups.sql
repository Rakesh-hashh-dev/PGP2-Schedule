begin;

insert into public.admins (user_id, role) values ('test-bidflow-editor', 'schedule_editor');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"test-bidflow-editor"}', true);

do $$
declare
  v_revision bigint;
  v_payload jsonb := '{
    "enabled":true,"cohort":"PGP2","term":"IV","minCredits":1,"maxCredits":2,"rulesText":"","updatedAt":"client date",
    "courses":[{"code":"NEW","name":"Elective","area":"Other","credits":1}],
    "catalogIdentity":{"scope":"[\"PGP2\",\"IV\"]","entries":{"[\"IV\",\"NEW\"]":{"id":"bf:10000000-0000-4000-8000-000000000000","aliases":["[\"IV\",\"OLD\"]"]}}}
  }';
  v_published jsonb;
begin
  select revision into v_revision from public.app_controls where id = 'global';
  v_revision := public.admin_publish_bidflow_catalog(v_payload, v_revision);
  select payload into v_published from public.app_controls where id = 'global';
  if v_published #> '{bidflowCatalogIdentity,entries}' is distinct from v_payload #> '{catalogIdentity,entries}'
    or v_published #>> '{bidflowCatalogIdentity,publishedAt}' is distinct from v_published #>> '{bidflow,updatedAt}'
    or v_published #>> '{bidflow,updatedAt}' = 'client date' or (v_published -> 'bidflow') ? 'catalogIdentity' then
    raise exception 'Identity metadata and legacy catalog are inconsistent';
  end if;
  begin
    perform public.admin_publish_bidflow_catalog(v_payload, v_revision - 1);
    raise exception 'A stale publish overwrote the catalog';
  exception when serialization_failure then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"test-bidflow-student-a"}', true);

do $$
declare
  v_workspace jsonb := '{"plan":{"primary":["first"],"backup":[]},"saved":[]}';
  v_second jsonb := '{"plan":{"primary":["second"],"backup":[]},"saved":[]}';
  v_cycle text := 'bidflow-backup-test';
begin
  if (public.save_bidflow_backup('test-bidflow-student-a', v_cycle, 0, v_workspace)->>'version')::int <> 1 then
    raise exception 'Initial backup should have version 1';
  end if;
  if (public.save_bidflow_backup('test-bidflow-student-a', v_cycle, 0, v_workspace)->>'version')::int <> 1 then
    raise exception 'Retrying the same backup changed its version';
  end if;
  if (public.save_bidflow_backup('test-bidflow-student-a', v_cycle, 1, v_second)->>'version')::int <> 2 then
    raise exception 'Replacing a fresh backup did not increment its version';
  end if;
  begin
    perform public.save_bidflow_backup('test-bidflow-student-a', v_cycle, 1, v_workspace);
    raise exception 'A stale backup overwrote a newer device backup';
  exception when serialization_failure then null;
  end;
  if (select workspace from public.bidflow_backups where cycle = v_cycle) is distinct from v_second then
    raise exception 'Owner could not read the updated backup';
  end if;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"test-bidflow-student-b"}', true);

do $$
begin
  if exists (select 1 from public.bidflow_backups where cycle = 'bidflow-backup-test') then
    raise exception 'One student could read another student''s BidFlow backup';
  end if;
  begin
    perform public.save_bidflow_backup('test-bidflow-student-a', 'bidflow-backup-test', 2, '{"plan":{},"saved":[]}');
    raise exception 'One student could replace another student''s BidFlow backup';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_publish_bidflow_catalog('{}', 0);
    raise exception 'A student could use the admin publisher';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
