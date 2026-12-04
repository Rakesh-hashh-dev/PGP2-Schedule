-- 2026-12-04 audit (low): board_images_read let anyone (anon included) LIST the
-- whole board-images bucket. The bucket is `public`, so object URLs
-- (getPublicUrl) are served without consulting storage.objects RLS — dropping
-- the broad SELECT policy keeps every existing image URL working while
-- removing enumeration. Listing is kept for admins with data.read, which is
-- what AdminMediaManager uses.
drop policy if exists board_images_read on storage.objects;
create policy board_images_read on storage.objects
  for select to authenticated
  using (bucket_id = 'board-images' and public.admin_has_capability('data.read'));
