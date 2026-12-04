-- 2026-12-04 audit #10: travel_listings.user_name was taken verbatim from the
-- client insert, so anyone could post a ride under someone else's name. Fill
-- it server-side from the poster's own profile instead, ignoring the client value.
-- (profiles.courses->>'_name' is the display name the app syncs for every user;
-- falls back to the email local-part, then "Student".)

create or replace function public.travel_listings_set_user_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  select coalesce(nullif(trim(p.courses ->> '_name'), ''), nullif(split_part(p.email, '@', 1), ''))
    into v_name
    from profiles p
   where p.user_id = new.user_id;
  new.user_name := left(coalesce(v_name, 'Student'), 60);
  return new;
end;
$$;

drop trigger if exists travel_listings_set_user_name on public.travel_listings;
create trigger travel_listings_set_user_name
  before insert or update of user_name, user_id on public.travel_listings
  for each row execute function public.travel_listings_set_user_name();
