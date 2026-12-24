-- Profiles (emails, courses, friends, last seen) were readable with only the
-- public key. Signed-in students still need them for friends, groups, compare,
-- share codes and matching, so reading now requires a login. Edge functions
-- use the service role and are unaffected.
alter policy "Anyone can read profiles" on public.profiles to authenticated;
alter policy "Anyone can read profiles" on public.profiles rename to "Signed-in users read profiles";
revoke all on public.profiles from anon;
