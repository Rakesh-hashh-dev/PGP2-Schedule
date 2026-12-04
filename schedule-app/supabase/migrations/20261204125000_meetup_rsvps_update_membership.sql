-- 2026-12-04 audit (low): meetup_rsvps_update only checked user_id = caller, so
-- someone removed from (or never in) a plan could still flip their old RSVP row
-- until social-lifecycle-rpc-cutover.sql revokes UPDATE. Mirror the insert
-- policy's membership check. The cutover's REVOKE stays valid and independent.
drop policy if exists meetup_rsvps_update on public.meetup_rsvps;
create policy meetup_rsvps_update on public.meetup_rsvps
  for update
  using (
    auth.jwt()->>'sub' = user_id
    and exists (
      select 1 from public.meetups m
      where m.id = meetup_id
        and (auth.jwt()->>'sub' = m.created_by or auth.jwt()->>'sub' = any(m.member_ids))
    )
  )
  with check (
    auth.jwt()->>'sub' = user_id
    and exists (
      select 1 from public.meetups m
      where m.id = meetup_id
        and (auth.jwt()->>'sub' = m.created_by or auth.jwt()->>'sub' = any(m.member_ids))
    )
  );
