-- ===== my-recipes.sql =====
-- "My recipes": each person's own recipe book. The recipes THEY create live here,
-- and they keep them wherever they work. A bar's recipes stay the bar's.
-- Run in the Supabase SQL Editor after recipes-only.sql. Safe to run more than once.
--
-- The app keeps the setting with the book's data, like "Just recipes":
--     kind 'placeSettings', id 'place', data { "recipesOnly": true, "personal": true }
--
--     ONLY ME        nobody else can join it: no invites, no invite links, no members
--     TURNED ON      only while I'm the only one in it
--     LEAVING A BAR  takes nothing from here (it's a separate place), and loses
--                    everything from the bar (schema.sql: no member, no rows)


-- Is this place someone's own book?
create or replace function public.is_personal(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
    select coalesce((
        select (data ->> 'personal')::boolean from public.records
        where bar_id = target and kind = 'placeSettings' and id = 'place' and not deleted
    ), false)
$$;

-- My own books (the app lists "My recipes" first)
create or replace function public.my_personal_books() returns setof uuid
language sql stable security definer set search_path = ''
as $$
    select m.bar_id from public.members m
    where m.user_id = auth.uid() and m.role = 'owner' and public.is_personal(m.bar_id)
$$;


-- ===== Nobody else gets in =====

-- Invites and invite links to a personal book are refused, with a reason the app shows
create or replace function public.refuse_personal_invites() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF public.is_personal(new.bar_id) THEN
        raise exception 'My recipes is just for you. Share a recipe instead of inviting someone.';
    END IF;
    return new;
end;
$$;

drop trigger if exists refuse_personal_invites on public.invites;
create trigger refuse_personal_invites before insert on public.invites
    for each row execute function public.refuse_personal_invites();

drop trigger if exists refuse_personal_links on public.invite_links;
create trigger refuse_personal_links before insert on public.invite_links
    for each row execute function public.refuse_personal_invites();

-- A new member (an old link, anything): quietly skipped, so accepting other invites still works
create or replace function public.skip_personal_members() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF public.is_personal(new.bar_id) THEN
        return null;
    END IF;
    return new;
end;
$$;

drop trigger if exists skip_personal_members on public.members;
create trigger skip_personal_members before insert on public.members
    for each row execute function public.skip_personal_members();

-- Turning "personal" on only works while I'm the only one in the place
create or replace function public.guard_personal_setting() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF new.kind = 'placeSettings' and coalesce((new.data ->> 'personal')::boolean, false)
        and (select count(*) from public.members where bar_id = new.bar_id) > 1 THEN
        raise exception 'Only a place with just you in it can be My recipes';
    END IF;
    return new;
end;
$$;

drop trigger if exists guard_personal_setting on public.records;
create trigger guard_personal_setting before insert or update on public.records
    for each row execute function public.guard_personal_setting();


revoke execute on function public.is_personal, public.my_personal_books from public, anon;
grant execute on function public.is_personal, public.my_personal_books to authenticated;
