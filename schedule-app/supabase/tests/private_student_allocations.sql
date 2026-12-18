begin;

set local role service_role;
do $$
declare
  first_student text := repeat('1', 64);
  roster jsonb := jsonb_build_object(first_student, jsonb_build_object('DEMO', 'A'));
begin
  if not public.import_student_allocation_roster('2099-01-01', 200, roster) then
    raise exception 'The initial roster was not imported';
  end if;
  if public.import_student_allocation_roster('2099-01-01', 100, roster) then
    raise exception 'A stale roster replaced a newer import';
  end if;
  if (select allocations -> first_student from public.student_allocation_rosters where term_start = '2099-01-01')
     is distinct from '{"DEMO":"A"}'::jsonb then
    raise exception 'Incorrect allocation';
  end if;

  begin
    perform public.import_student_allocation_roster('2099-01-01', 300, '{"plain-user":{"DEMO":"B"}}');
    raise exception 'Raw identity accepted';
  exception when raise_exception then
    if sqlerrm <> 'Invalid allocation identity or course map' then raise; end if;
  end;
end
$$;

reset role;
do $$
begin
  if has_table_privilege('anon', 'public.student_allocation_rosters', 'select')
    or has_table_privilege('authenticated', 'public.student_allocation_rosters', 'select')
    or has_function_privilege('anon', 'public.import_student_allocation_roster(date,bigint,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.import_student_allocation_roster(date,bigint,jsonb)', 'execute') then
    raise exception 'The roster is visible or writable from a student role';
  end if;
end
$$;

rollback;
