\set ON_ERROR_STOP off
begin;
create temp table res(case_name text, got int, want int);
grant all on res to public;
do $$
declare d text:=((now() at time zone 'Asia/Kolkata')::date+2)::text;
        past text:=((now() at time zone 'Asia/Kolkata')::date-1)::text;
        fut timestamptz:=((((now() at time zone 'Asia/Kolkata')::date+2)::text||' 10:00')::timestamp at time zone 'Asia/Kolkata');
        pst timestamptz:=((((now() at time zone 'Asia/Kolkata')::date-1)::text||' 10:00')::timestamp at time zone 'Asia/Kolkata');
        n int;
begin
  -- notif helper rows
  delete from notifications where user_id like 'tu_%';
  -- A: still cancelled
  update system_config set flags=jsonb_set(coalesce(flags,'{}'),'{classOverrides}',jsonb_build_object(d,jsonb_build_object('FIN_A',jsonb_build_object('type','cancelled')))) where id='global';
  insert into notifications(user_id,type,title,dedup_key,data) values
   ('tu_1','class_cancelled','x','cancel:'||d||':FIN:A',jsonb_build_object('code','FIN','section','A','date',d,'expires_at',fut)),
   ('tu_2','class_cancelled','x','cancel:'||d||':FIN:A',jsonb_build_object('code','FIN','section','A','date',d,'expires_at',fut));
  n:=emit_class_restored_notices(); insert into res values('1a still cancelled',n,0);
  -- B: override removed
  update system_config set flags=jsonb_set(flags,'{classOverrides}','{}'::jsonb) where id='global';
  n:=emit_class_restored_notices(); insert into res values('1b restored(removed) 2 recipients',n,2);
  n:=emit_class_restored_notices(); insert into res values('1c idempotent rerun',n,0);
  -- C: restoreCancelledOverride shape (kept, type changed back to class/lecture; room edit remains)
  update system_config set flags=jsonb_set(flags,'{classOverrides}',jsonb_build_object(d,jsonb_build_object('MKT_B',jsonb_build_object('type','cancelled','cancelledType','lecture','cancellationVisibility','show')))) where id='global';
  insert into notifications(user_id,type,title,dedup_key,data) values
   ('tu_3','class_cancelled','x','cancel:'||d||':MKT:B',jsonb_build_object('code','MKT','section','B','date',d,'expires_at',fut));
  n:=emit_class_restored_notices(); insert into res values('1d still cancelled (cancelledType kept)',n,0);
  update system_config set flags=jsonb_set(flags,'{classOverrides}',jsonb_build_object(d,jsonb_build_object('MKT_B',jsonb_build_object('type','lecture','room','R9')))) where id='global';
  n:=emit_class_restored_notices(); insert into res values('1e restoreCancelledOverride shape (type lecture, room kept)',n,1);
  -- also override with NO type (restore of override w/o cancelledType but room only)
  insert into notifications(user_id,type,title,dedup_key,data) values
   ('tu_3','class_cancelled','x','cancel:'||d||':OPS:A',jsonb_build_object('code','OPS','section','A','date',d,'expires_at',fut));
  update system_config set flags=jsonb_set(flags,('{classOverrides,'||d||',OPS_A}')::text[],'{"room":"R1"}'::jsonb) where id='global';
  n:=emit_class_restored_notices(); insert into res values('1f override without type -> restored',n,1);
  -- D: session-scoped: key CODE_A@17:00 cancelled; legacy CODE_A not cancelled
  insert into notifications(user_id,type,title,dedup_key,data) values
   ('tu_4','class_cancelled','x','cancel:'||d||':BMD:A@17:00',jsonb_build_object('code','BMD','section','A','date',d,'expires_at',fut));
  update system_config set flags=jsonb_set(flags,('{classOverrides,'||d||'}')::text[],jsonb_build_object('BMD_A',jsonb_build_object('room','X'),'BMD_A@17:00',jsonb_build_object('type','cancelled'))) where id='global';
  n:=emit_class_restored_notices(); insert into res values('1g session cancelled -> 0',n,0);
  -- legacy cancelled, slot override restores (layering): slot type lecture overrides base cancelled
  update system_config set flags=jsonb_set(flags,('{classOverrides,'||d||'}')::text[],jsonb_build_object('BMD_A',jsonb_build_object('type','cancelled'),'BMD_A@17:00',jsonb_build_object('type','lecture'))) where id='global';
  n:=emit_class_restored_notices(); insert into res values('1h slot lecture layered over legacy cancelled -> 1',n,1);
  -- legacy cancel key notice, slot session cancelled but notif legacy (no slot): base only
  insert into notifications(user_id,type,title,dedup_key,data) values
   ('tu_5','class_cancelled','x','cancel:'||d||':ACC:A',jsonb_build_object('code','ACC','section','A','date',d,'expires_at',fut));
  update system_config set flags=jsonb_set(flags,('{classOverrides,'||d||'}')::text[],jsonb_build_object('ACC_A@10:00',jsonb_build_object('type','cancelled'))) where id='global';
  n:=emit_class_restored_notices(); insert into res values('1i legacy notice, only slot override cancelled, base absent -> 1 (informational)',n,1);
  -- E: class already started
  insert into notifications(user_id,type,title,dedup_key,data) values
   ('tu_6','class_cancelled','x','cancel:'||past||':OLD:A',jsonb_build_object('code','OLD','section','A','date',past,'expires_at',pst));
  n:=emit_class_restored_notices(); insert into res values('1j expired -> 0',n,0);
  -- F: publication reinstated notice
  insert into notifications(user_id,type,title,dedup_key,data) values
   ('tu_7','class_cancelled','x','cancel:'||d||':HRM:A',jsonb_build_object('code','HRM','section','A','date',d,'expires_at',fut)),
   ('tu_8','class_cancelled','x','cancel:'||d||':HRM:A',jsonb_build_object('code','HRM','section','A','date',d,'expires_at',fut));
  insert into notifications(user_id,type,title,dedup_key,data) values
   ('tu_7','schedule_update','x','publication:rev12:'||d||':HRM_A',null);
  n:=emit_class_restored_notices(); insert into res values('1k publication notice user skipped (only tu_8)',n,1);
  perform 1;
end $$;
select * from res;
select user_id,dedup_key,title,body from notifications where dedup_key like 'restore:%' order by user_id;
-- privileges
set role authenticated; select emit_class_restored_notices();
reset role;
set role anon; select emit_class_restored_notices();
reset role;
set role service_role; select emit_class_restored_notices() as svc;
rollback;
