begin;
select set_config('request.jwt.claims','{"sub":"admin-one"}',true);
do $$
declare
  day text:=((now() at time zone 'Asia/Kolkata')::date+1)::text;
  cancellation uuid;
  restored record;
  result jsonb;
  trace jsonb;
begin
  insert into public.notifications(user_id,type,title,dedup_key,data)
  values('student-one','class_cancelled','Cancelled','cancel:'||day||':BMD:A@09:00',
    jsonb_build_object('code','BMD','date',day,'section','A','original_start','09:00'))
  returning id into cancellation;
  insert into public.notifications(user_id,type,title,dedup_key,data)
  values('student-one','class_cancelled','Orphan','cancel:'||day||':MISSING:A@09:00',
    jsonb_build_object('code','MISSING','date',day,'section','A','original_start','09:00'));

  update public.system_config
  set flags=jsonb_build_object('classOverrides',jsonb_build_object(day,jsonb_build_object('BMD_A@09:00',
    jsonb_build_object('type','cancelled','start','10:30','room','B203')))) where id='global';
  if public.emit_class_restored_notices()<>0 then raise exception 'Still-cancelled or missing class announced'; end if;

  update public.system_config set flags=jsonb_set(flags,array['classOverrides',day,'BMD_A@09:00']::text[],
    '{"type":"class","start":"10:30","room":"B203"}') where id='global';
  if public.emit_class_restored_notices()<>1 then raise exception 'Upcoming restoration was not queued once'; end if;
  if public.emit_class_restored_notices()<>0 then raise exception 'Restoration sweep duplicated its result'; end if;
  select * into restored from public.notifications where dedup_key='restore:'||cancellation;
  if restored.data->>'start' is distinct from '10:30' or restored.data->>'original_start' is distinct from '09:00'
    or restored.data->>'session_verified' is distinct from 'true' or position('Room B203' in restored.body)=0
  then raise exception 'Missing effective restoration context: %',restored.data; end if;

  insert into public.notifications(user_id,type,title,dedup_key,delivered_push_at,data)
    values('student-one','schedule_change','Manually published','publication:42:'||day||':BMD_A@09:00',now(),
      jsonb_build_object('date',day,'code','BMD','section','A','start','10:30','publication_revision',42,'secret_note','do not disclose'));
  result:=public.admin_notification_diagnostics(now()-interval '1 hour',now()+interval '1 minute',null,'student-one');
  select value->'schedule_trace' into trace from jsonb_array_elements(result->'rows') where value->>'title'='Manually published';
  if trace->>'source' is distinct from 'admin_publication' or trace->>'publication_revision' is distinct from '42'
    or trace->>'provider_accepted_at' is null or trace?'secret_note'
  then raise exception 'Admin trace missing publication evidence or exposed extra data: %',trace; end if;
  select value->'schedule_trace' into trace from jsonb_array_elements(result->'rows') where value->>'id'=restored.id::text;
  if trace->>'source' is distinct from 'restoration_sweep' or trace->>'cancel_notification_id' is distinct from cancellation::text
  then raise exception 'Restoration trace did not retain cancellation reference: %',trace; end if;
  if has_function_privilege('anon','public.admin_notification_diagnostics(timestamptz,timestamptz,text,text,timestamptz,uuid)','execute')
    or has_function_privilege('authenticated','public.emit_class_restored_notices()','execute')
  then raise exception 'Unexpected notification admin permission'; end if;
  perform set_config('request.jwt.claims','{"sub":"student-one"}',true);
  begin
    perform public.admin_notification_diagnostics();
    raise exception 'Student accessed diagnostic traces';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
