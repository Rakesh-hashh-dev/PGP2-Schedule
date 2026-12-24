-- Run against an isolated database with the feedback and auth fixtures.
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"alice"}',true);
do $$
declare
  ticket uuid;
  token uuid := gen_random_uuid();
begin
  ticket := public.submit_feedback(token,'Test report','/9j/AA==');
  if public.submit_feedback(token,'Test report','/9j/AA==') <> ticket or (select count(*) from public.feedback_history()) <> 1
    then raise exception 'Duplicate report'; end if;
  if public.feedback_thread(ticket)->>'image' is distinct from '/9j/AA==' then raise exception 'Missing image'; end if;
  perform public.add_feedback_message(ticket,token,'More details');
  perform public.add_feedback_message(ticket,token,'More details');
  perform set_config('request.jwt.claims','{"sub":"bob"}',true);
  if public.feedback_thread(ticket) is not null or exists(select 1 from public.feedback_history()) then raise exception 'Cross-account read'; end if;
  begin
    perform public.add_feedback_message(ticket,gen_random_uuid(),'Not mine');
    raise exception 'Cross-account write';
  exception when insufficient_privilege then null; end;
  begin
    perform public.add_feedback_message(ticket,gen_random_uuid(),'Admin',true);
    raise exception 'Student admin reply';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.feedback_receipts;
    raise exception 'Direct receipt access';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims','{"sub":"writer"}',true);
  if not exists(select 1 from public.admin_feedback_activity() where feedback_id=ticket and awaiting_reply and has_image)
    then raise exception 'Admin missing activity'; end if;
  perform public.add_feedback_message(ticket,gen_random_uuid(),'We fixed this',true);
  if exists(select 1 from public.admin_feedback_activity() where awaiting_reply)
    then raise exception 'Stale follow-up'; end if;
  if jsonb_array_length(public.feedback_thread(ticket)->'messages') <> 2 then raise exception 'Wrong thread'; end if;
  perform set_config('request.jwt.claims','{"sub":"alice"}',true);
  if public.feedback_last_reply() is null or public.feedback_thread(ticket)#>>'{messages,1,message}' <> 'We fixed this'
    then raise exception 'Missing admin response'; end if;
  perform set_config('request.jwt.claims','{"sub":"bob"}',true);
  if exists(select 1 from public.admin_feedback_activity()) then raise exception 'Leaked activity'; end if;
  if public.feedback_last_reply() is not null then raise exception 'Cross-account update'; end if;
end $$;
rollback;
