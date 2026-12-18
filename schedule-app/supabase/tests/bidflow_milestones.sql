begin;

insert into public.admins (user_id, role) values ('pgtap-bidflow-editor', 'schedule_editor');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"pgtap-bidflow-editor"}', true);

do $$
declare
  v_revision bigint;
  v_payload jsonb := '{"enabled":false,"cohort":"Fixture","term":"IV","minCredits":1,"maxCredits":2,"rulesText":"","courses":[],"updatedAt":"old client date"}';
  v_published jsonb;
begin
  select revision into v_revision from public.app_controls where id = 'global';
  v_revision := public.admin_publish_bidflow(v_payload, v_revision);
  v_revision := public.admin_publish_bidflow(v_payload || '{"milestones":{"biddingOpens":"2027-01-04","biddingCloses":"2027-01-05","allocationDay":"2027-01-09"}}', v_revision);
  select payload into v_published from public.app_controls where id = 'global';
  if v_published #>> '{bidflowMilestones,allocationDay}' is distinct from '2027-01-09'
    or v_published #>> '{bidflow,updatedAt}' = 'old client date' or (v_published -> 'bidflow') ? 'milestones' then
    raise exception 'Publication did not save the dates and server publication time';
  end if;
  begin
    perform public.admin_publish_bidflow(v_payload || '{"milestones":{"biddingOpens":"2027-01-10","allocationDay":"2027-01-09"}}', v_revision);
    raise exception 'An out-of-order milestone was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_publish_bidflow(v_payload || '{"milestones":{"allocationDay":"2027-02-30"}}', v_revision);
    raise exception 'An invalid calendar date was accepted';
  exception when datetime_field_overflow then null;
  end;
  begin
    perform public.admin_publish_bidflow(v_payload || '{"milestones":{"unknown":"2027-02-10"}}', v_revision);
    raise exception 'An unknown milestone was accepted';
  exception when invalid_parameter_value then null;
  end;
  v_revision := public.admin_publish_bidflow(v_payload, v_revision);
  if (select payload #>> '{bidflowMilestones,allocationDay}' from public.app_controls where id = 'global') is distinct from '2027-01-09' then
    raise exception 'A legacy publisher removed the optional milestones';
  end if;
  perform public.admin_publish_bidflow(v_payload || '{"milestones":{}}', v_revision);
  if (select payload -> 'bidflowMilestones' from public.app_controls where id = 'global') is distinct from '{}'::jsonb then
    raise exception 'An empty publication did not clear previous milestone dates';
  end if;
end
$$;

rollback;
