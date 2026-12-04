begin;
insert into profiles(user_id,courses,email) values ('tp1','{"_name":"Real Name"}','tp1@iimsambalpur.ac.in'),('tp2','{}','jane.doe@x.edu'),('tp3','{"_name":"   "}',null) on conflict (user_id) do update set courses=excluded.courses,email=excluded.email;
create temp table r(k text, v text); grant all on r to public;
insert into meetups(id,created_by,title,starts_at,member_ids) values ('22222222-2222-2222-2222-222222222222','mc','Plan',now()+interval '1 day',array['mm']);
insert into meetup_rsvps(meetup_id,user_id,response) values ('22222222-2222-2222-2222-222222222222','mc','going'),('22222222-2222-2222-2222-222222222222','mm','going'),('22222222-2222-2222-2222-222222222222','removed','going'),('22222222-2222-2222-2222-222222222222','tp1','going');
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub',u)::text, true) $$;
grant execute on function pg_temp.as_user(text) to public;
set local role authenticated;
do $$ declare n int; v text; begin
  -- travel
  perform pg_temp.as_user('tp1');
  insert into travel_listings(user_id,user_name,journey_date,depart_time,origin,destination,mode,onward,seats,wa_number) values ('tp1','SPOOFED ADMIN',current_date+1,'10:00','Campus','Sambalpur','cab','Rail stn',2,'9876543210');
  select user_name into v from travel_listings where user_id='tp1'; insert into r values('travel profile name',v);
  perform pg_temp.as_user('tp2');
  insert into travel_listings(user_id,user_name,journey_date,depart_time,origin,destination,mode,onward,seats,wa_number) values ('tp2','x',current_date+1,'10:00','Campus','Sambalpur','cab','Rail stn',2,'9876543210');
  select user_name into v from travel_listings where user_id='tp2'; insert into r values('travel email-local fallback',v);
  perform pg_temp.as_user('tp3');
  insert into travel_listings(user_id,user_name,journey_date,depart_time,origin,destination,mode,onward,seats,wa_number) values ('tp3','x',current_date+1,'10:00','Campus','Sambalpur','cab','Rail stn',2,'9876543210');
  select user_name into v from travel_listings where user_id='tp3'; insert into r values('travel no email/blank name',v);
  perform pg_temp.as_user('nop');
  insert into travel_listings(user_id,user_name,journey_date,depart_time,origin,destination,mode,onward,seats,wa_number) values ('nop','x',current_date+1,'10:00','Campus','Sambalpur','cab','Rail stn',2,'9876543210');
  select user_name into v from travel_listings where user_id='nop'; insert into r values('travel no profile',v);
  begin insert into travel_listings(user_id,user_name,journey_date,depart_time,origin,destination,mode,onward,seats,wa_number) values ('tp1','x',current_date+1,'10:00','A1','B1','cab','Rail stn',2,'9876543210'); insert into r values('travel as other user','ALLOWED(bad)'); exception when others then insert into r values('travel spoof user_id denied', sqlerrm); end;
  -- hmm: insert as nop but user_id tp1 must be denied
  -- rsvp
  perform pg_temp.as_user('mm');
  update meetup_rsvps set response='declined' where meetup_id='22222222-2222-2222-2222-222222222222' and user_id='mm'; get diagnostics n=row_count; insert into r values('member updates own',n::text||' (want 1)');
  update meetup_rsvps set response='declined' where meetup_id='22222222-2222-2222-2222-222222222222' and user_id='mc'; get diagnostics n=row_count; insert into r values('member updates other',n::text||' (want 0)');
  perform pg_temp.as_user('mc');
  update meetup_rsvps set response='declined' where meetup_id='22222222-2222-2222-2222-222222222222' and user_id='mc'; get diagnostics n=row_count; insert into r values('creator updates own',n::text||' (want 1)');
  perform pg_temp.as_user('removed');
  update meetup_rsvps set response='declined' where meetup_id='22222222-2222-2222-2222-222222222222' and user_id='removed'; get diagnostics n=row_count; insert into r values('non-member own old rsvp',n::text||' (want 0)');
  perform pg_temp.as_user('mm');
  begin update meetup_rsvps set user_id='mc' where user_id='mm'; get diagnostics n=row_count; insert into r values('member reassigns user_id',n::text||' rows'); exception when others then insert into r values('member reassign user_id denied',sqlerrm); end;
end $$;
reset role;
select * from r;
select user_id,response from meetup_rsvps order by 1;
-- storage policy
select policyname,roles,cmd,qual from pg_policies where tablename='objects' and policyname='board_images_read';
rollback;
