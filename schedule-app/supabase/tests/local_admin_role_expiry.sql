begin;
delete from admins;
insert into admins(user_id,role,expires_at) values
 ('a_perm','superadmin',null),
 ('a_exp_se','schedule_editor', now()-interval '1 minute'),
 ('a_exp_mod','moderator', now()-interval '1 minute'),
 ('a_live_mod','moderator', now()+interval '1 day'),
 ('a_exp_su','superadmin', now()-interval '1 minute');
insert into admin_content_reports(id,target_type,target_id,reporter_id,reason,evidence) values ('11111111-1111-1111-1111-111111111111','board_post',gen_random_uuid(),'x','spam','{}');
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub',u)::text, true) $$;
grant execute on function pg_temp.as_user(text) to public;
-- service-side direct publish by expired actor (scheduled job path)
set local role service_role;
savepoint a;
select admin_internal.publish_domain('schedule','{"flags":{}}'::jsonb,1,'a_exp_se');
rollback to a;
reset role;
set local role authenticated;
select pg_temp.as_user('a_perm');
savepoint b;
select admin_moderate_content('11111111-1111-1111-1111-111111111111','assign','test','a_exp_mod');
rollback to b;
select 'assign live moderator', admin_moderate_content('11111111-1111-1111-1111-111111111111','assign','test','a_live_mod');
savepoint c; select pg_temp.as_user('a_exp_mod'); select admin_moderate_content('11111111-1111-1111-1111-111111111111','dismiss','test'); rollback to c;
-- guards
select pg_temp.as_user('a_perm');
savepoint d; select admin_set_role('a_perm','monitor'); rollback to d;
savepoint e; select admin_set_role('a_perm','superadmin', now()+interval '1 day'); rollback to e;
savepoint f; select admin_set_role('a_x','monitor', now()-interval '1 day'); rollback to f;
savepoint g; select admin_remove_role('a_perm'); rollback to g;
select 'add 2nd permanent', admin_set_role('a_su2','superadmin');
select 'now demote a_perm ok', admin_set_role('a_perm','monitor');
select 'time-limit a_su2 now blocked? (a_perm demoted, a_su2 only permanent)';
savepoint h; select admin_set_role('a_su2','superadmin', now()+interval '1 day'); rollback to h;
-- expired superadmin cannot manage roles
select pg_temp.as_user('a_exp_su');
savepoint i; select admin_set_role('a_y','monitor'); rollback to i;
select pg_temp.as_user('a_su2');
select 'set with expiry', admin_set_role('a_z','monitor', now()+interval '1 hour');
select user_id,role,expires_at is not null as limited from admin_list_roles() order by 1;
rollback;
