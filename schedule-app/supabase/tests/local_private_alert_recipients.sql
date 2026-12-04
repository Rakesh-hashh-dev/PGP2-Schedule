begin;
delete from admins;
insert into admins(user_id,role,expires_at) values ('su','superadmin',null),('mon','monitor',null),('su_exp','superadmin',now()-interval '1 min');
create temp table r(k text, v text); grant all on r to public;
-- legacy keys stripped
update system_config set flags = flags || '{"alertRecipients":["su"],"adminRoleExpiries":{"su":"2030-01-01"},"configHistory":[{"flags":{"alertRecipients":["x"],"adminRoleExpiries":{"a":1},"keep":1}}],"zz":1}'::jsonb where id='global';
insert into r select 'legacy keys stripped', (flags ? 'alertRecipients' or flags ? 'adminRoleExpiries' or flags::text like '%alertRecipients%' or flags::text like '%adminRoleExpiries%')::text||' / hist='||(flags->'configHistory')::text||' zz='||(flags->>'zz') from system_config where id='global';
do $$ begin
  begin update system_config set flags=flags||'{"adminNotes":{"a":"b"}}' where id='global'; insert into r values('adminNotes','ACCEPTED (bad)'); exception when others then insert into r values('adminNotes rejected',sqlerrm); end;
  begin update system_config set flags=flags||'{"adminRoles":{"a":"b"}}' where id='global'; insert into r values('adminRoles','ACCEPTED (bad)'); exception when others then insert into r values('adminRoles rejected',sqlerrm); end;
  begin update system_config set flags=flags||'{"nested":{"adminNotes":1}}' where id='global'; insert into r values('nested adminNotes','ACCEPTED (bad)'); exception when others then insert into r values('nested adminNotes rejected',sqlerrm); end;
  begin update system_config set flags=flags||'{"alertRecipients":["q"],"adminNotes":1}' where id='global'; insert into r values('mixed','ACCEPTED (bad)'); exception when others then insert into r values('mixed legacy+adminNotes rejected',sqlerrm); end;
end $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub',u)::text, true) $$;
grant execute on function pg_temp.as_user(text) to public;
set local role authenticated;
do $$ declare x text[]; begin
  perform pg_temp.as_user('nobody');
  begin x:=admin_get_alert_recipients(); insert into r values('nonadmin get','ALLOWED'); exception when others then insert into r values('nonadmin get denied',sqlerrm); end;
  begin x:=admin_set_alert_recipients(array['a']); insert into r values('nonadmin set','ALLOWED'); exception when others then insert into r values('nonadmin set denied',sqlerrm); end;
  perform pg_temp.as_user('su_exp');
  begin x:=admin_get_alert_recipients(); insert into r values('expired su get','ALLOWED(bad)'); exception when others then insert into r values('expired su get denied',sqlerrm); end;
  begin x:=admin_set_alert_recipients(array['a']); insert into r values('expired su set','ALLOWED(bad)'); exception when others then insert into r values('expired su set denied',sqlerrm); end;
  perform pg_temp.as_user('mon');
  begin x:=admin_get_alert_recipients(); insert into r values('monitor get','allowed '||x::text); exception when others then insert into r values('monitor get denied',sqlerrm); end;
  begin x:=admin_set_alert_recipients(array['a']); insert into r values('monitor set','ALLOWED(bad)'); exception when others then insert into r values('monitor set denied',sqlerrm); end;
  perform pg_temp.as_user('su');
  x:=admin_set_alert_recipients(array[' u1 ','u2','u1','']); insert into r values('su set -> ',x::text);
  x:=admin_set_alert_recipients(array['u3']); insert into r values('su replace -> ',x::text);
  begin perform admin_set_alert_recipients(array(select 'u'||i from generate_series(1,101) i)); exception when others then insert into r values('101 recipients',sqlerrm); end;
  -- direct table access
  begin perform count(*) from admin_alert_recipients; insert into r values('direct select','ALLOWED(bad)'); exception when others then insert into r values('direct select denied',sqlerrm); end;
end $$;
reset role;
set local role anon;
do $$ begin begin perform admin_get_alert_recipients(); insert into r values('anon get','ALLOWED(bad)'); exception when others then insert into r values('anon get denied',sqlerrm); end; end $$;
reset role;
select * from r;
select user_id from admin_alert_recipients;
rollback;
