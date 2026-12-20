-- ===== avatars.sql =====
-- Profile pictures, so people have a face instead of initials. Run once in the
-- Supabase SQL Editor. Safe to run again.
--
-- The idea:
--     a Supabase Storage "bucket" called avatars holds the pictures
--     each person has their own folder: avatars/<their account id>/<random name>.jpg
--     PUBLIC to read (the team sees them, and they load with no sign-in), but the file
--     names are random, so nobody can list or guess them
--     you can only add, replace or delete pictures in YOUR folder
--     each is at most 1 MB (the app shrinks them to 400 x 400 first), JPEG, PNG or WebP
-- The picture's address is kept on the account (user_metadata.avatar_url).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "people add their avatar" on storage.objects;
create policy "people add their avatar" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);

drop policy if exists "people change their avatar" on storage.objects;
create policy "people change their avatar" on storage.objects
    for update to authenticated
    using (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);

drop policy if exists "people delete their avatar" on storage.objects;
create policy "people delete their avatar" on storage.objects
    for delete to authenticated
    using (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);
