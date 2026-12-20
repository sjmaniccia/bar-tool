-- ===== social-login.sql =====
-- Accounts made with Apple, Google or Facebook bring a name along, but some send it
-- as "full_name" instead of "name". Use either when someone joins a place.
-- Run after recipes-only.sql. Safe to run more than once.

create or replace function public.fill_member_name() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF new.display_name = '' THEN
        new.display_name := coalesce(
            (select display_name from public.members where user_id = new.user_id and display_name <> '' limit 1),
            (select left(trim(coalesce(nullif(trim(raw_user_meta_data ->> 'name'), ''), raw_user_meta_data ->> 'full_name')), 60)
                from auth.users where id = new.user_id),     -- from sign-up, or from Apple / Google / Facebook
            '');
    END IF;
    return new;
end;
$$;

-- Anyone already in a place whose account only has a full_name: fill it in
update public.members m set display_name = left(trim(u.raw_user_meta_data ->> 'full_name'), 60)
from auth.users u
where u.id = m.user_id and m.display_name = ''
  and coalesce(trim(u.raw_user_meta_data ->> 'name'), '') = ''
  and coalesce(trim(u.raw_user_meta_data ->> 'full_name'), '') <> '';

revoke execute on function public.fill_member_name from public, anon;
