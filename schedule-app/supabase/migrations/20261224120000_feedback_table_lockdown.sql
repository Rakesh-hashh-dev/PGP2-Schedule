-- public.feedback had RLS off with full anon grants, so the public key could
-- read, change or delete every report. Student history and replies go through
-- the feedback RPCs, which are security definer and unaffected.
revoke all on public.feedback from public, anon, authenticated;
grant select, insert, update on public.feedback to authenticated;

alter table public.feedback enable row level security;

-- Text-only path used by app versions from before submit_feedback.
create policy "Students send their own feedback" on public.feedback
  for insert to authenticated
  with check (user_id = (select auth.jwt()->>'sub') and status = 'pending');

create policy "Admins read feedback" on public.feedback
  for select to authenticated using ((select public.is_admin()));

create policy "Writing admins update feedback" on public.feedback
  for update to authenticated
  using ((select public.can_write_config())) with check ((select public.can_write_config()));
