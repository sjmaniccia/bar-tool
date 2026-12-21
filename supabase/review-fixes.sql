-- ===== review-fixes.sql =====
-- Fixes from the December 2026 code review, plus taking labor out of recipes.
-- Run in the Supabase SQL Editor after every other file (last, after try-pro.sql).
-- Safe to run more than once.
--
--     1. Managers and GMs can save location settings (details, logo, what managers are called).
--        Only what the location is FOR (Just recipes, My recipes) stays owner-only
--     2. A GM handed a location keeps no leftover GM switch once they're the owner
--     3. Locations are deleted only through delete_place(), which keeps 30 days to restore.
--        The app could still delete one outright, or change its deleted date
--     4. Removing a note takes everyone's "Heard!" with it (a manager was refused)
--     5. Removed pictures really leave storage (deleting needs permission to see the file too)
--     6. Recipes no longer carry a labor wage or time: the old ones are wiped, and new ones
--        are dropped on the way in (older copies of the app still send them)


-- ===== 1. Location settings: only what it's for is owner-only =====
--     the same check as recipes-only.sql, but only when "recipesOnly" or "personal" changes

create or replace function public.guard_place_settings() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF new.kind <> 'placeSettings' THEN
        return new;
    END IF;
    -- An upsert of a row that's already there: the update check (next) decides
    IF tg_op = 'INSERT' and exists (select 1 from public.records where bar_id = new.bar_id and kind = new.kind and id = new.id) THEN
        return new;
    END IF;
    -- What the place is for, before and after (a new or deleted row counts as off)
    IF tg_op = 'UPDATE'
        and coalesce((old.data ->> 'recipesOnly')::boolean, false) = coalesce((new.data ->> 'recipesOnly')::boolean, false)
        and coalesce((old.data ->> 'personal')::boolean, false) = coalesce((new.data ->> 'personal')::boolean, false) THEN
        return new;
    END IF;
    IF tg_op = 'INSERT'
        and not coalesce((new.data ->> 'recipesOnly')::boolean, false)
        and not coalesce((new.data ->> 'personal')::boolean, false) THEN
        return new;
    END IF;
    IF public.my_role(new.bar_id) is distinct from 'owner' THEN
        raise exception 'Only an owner can change what this place is for';
    END IF;
    return new;
end;
$$;


-- ===== 2. Handing a location over: the new owner isn't also a GM =====
-- Same as owner-handoff.sql's, except both role changes clear the GM switch

create or replace function public.join_with_link(link_code text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
    link public.invite_links%rowtype;
    my_email text;
    already text;
begin
    if auth.uid() is null then
        raise exception 'Sign in first';
    end if;
    select * into link from public.invite_links where code = link_code for update;
    if not found or link.revoked or link.expires_at <= now() or link.uses >= link.max_uses then
        raise exception 'This invite link doesn''t work anymore. Ask for a new one.';
    end if;
    select role into already from public.members where bar_id = link.bar_id and user_id = auth.uid();

    IF link.role <> 'owner' THEN
        IF already is not null THEN
            return link.bar_id;
        END IF;
        select lower(email) into my_email from auth.users where id = auth.uid();
        insert into public.members (bar_id, user_id, email, role)
        values (link.bar_id, auth.uid(), coalesce(my_email, ''), link.role);
        update public.invite_links set uses = uses + 1 where code = link_code;
        return link.bar_id;
    END IF;

    -- A hand-over: the one who made it can't use it on themselves
    IF link.created_by = auth.uid() THEN
        raise exception 'Send this link to the real owner. It''s for them, not you.';
    END IF;
    IF already is null THEN
        select lower(email) into my_email from auth.users where id = auth.uid();
        insert into public.members (bar_id, user_id, email, role)
        values (link.bar_id, auth.uid(), coalesce(my_email, ''), 'owner');
    ELSE
        update public.members set role = 'owner', gm = false where bar_id = link.bar_id and user_id = auth.uid();
    END IF;
    IF link.hands_over and link.created_by is not null THEN
        update public.members set role = 'manager', gm = false
        where bar_id = link.bar_id and user_id = link.created_by and role = 'owner';
    END IF;
    update public.invite_links set uses = uses + 1, revoked = true where code = link_code;
    return link.bar_id;
end;
$$;

-- Anyone it already happened to (nobody, when this was written)
update public.members set gm = false where role = 'owner' and gm;


-- ===== 3. Deleting a location only goes through delete_place() =====
--     the app renames a location (its name) and nothing else; delete_place() and
--     restore_place() run as the database, so they still work

drop policy if exists "owner deletes bar" on public.bars;
revoke delete, truncate on public.bars from authenticated;
revoke update on public.bars from authenticated;
grant update (name) on public.bars to authenticated;


-- ===== 4. Removing a note takes everyone's "Heard!" with it =====
-- Same as tonight.sql's, except owners and managers may delete anyone's Heard!

create or replace function public.guard_tonight() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
    me text := auth.uid()::text;
    role text := public.my_role(new.bar_id);
begin
    IF new.kind not in ('eightySix', 'heard') THEN
        return new;
    END IF;
    -- An upsert of a row that's already there: the update check (next) decides
    IF tg_op = 'INSERT' and exists (select 1 from public.records where bar_id = new.bar_id and kind = new.kind and id = new.id) THEN
        return new;
    END IF;
    -- Re-sending the same data (a device catching up) is fine
    IF tg_op = 'UPDATE' and old.data is not distinct from new.data and old.deleted = new.deleted THEN
        return new;
    END IF;

    -- HEARD: only your own, for everyone
    --     except: a manager removing a note removes everyone's Heard! for it
    IF new.kind = 'heard' THEN
        IF role in ('owner', 'manager') and (new.deleted or new.data is null) THEN
            return new;
        END IF;
        IF (tg_op = 'UPDATE' and old.data ->> 'userId' is distinct from me)
            or (new.data is not null and new.data ->> 'userId' is distinct from me) THEN
            raise exception 'You can only say Heard for yourself';
        END IF;
        return new;
    END IF;

    -- 86 LIST: owners and managers do anything
    IF role in ('owner', 'manager') THEN
        return new;
    END IF;
    IF tg_op = 'INSERT' THEN
        IF new.data ->> 'createdBy' is distinct from me or coalesce((new.data ->> 'pinned')::boolean, false) THEN
            raise exception 'Staff 86 things as themselves, and only managers pin them';
        END IF;
    ELSE
        IF old.data ->> 'createdBy' is distinct from me
            or new.data ->> 'createdBy' is distinct from me
            or coalesce((new.data ->> 'pinned')::boolean, false) THEN
            raise exception 'Only a manager, or whoever 86''d it, can bring it back';
        END IF;
    END IF;
    return new;
end;
$$;


-- ===== 5. Removed pictures really go =====
-- Storage deletes a file only if you can also "see" it in the list of files. These match
-- the delete rules exactly (recipe-photos.sql, avatars.sql). The pictures stay public to
-- look at through their links, as before.

drop policy if exists "managers see recipe photos" on storage.objects;
create policy "managers see recipe photos" on storage.objects
    for select to authenticated
    using (bucket_id = 'recipe-photos' and public.my_role(public.photo_place(name)) in ('owner', 'manager'));

drop policy if exists "people see their avatar" on storage.objects;
create policy "people see their avatar" on storage.objects
    for select to authenticated
    using (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);


-- ===== 6. No labor on recipes =====
-- Staff phones get recipes, so a wage kept in one reached them. Agave doesn't use it anymore.
--     named "aa_..." so it runs before the other checks, which then never see it

create or replace function public.drop_recipe_labor() returns trigger
language plpgsql set search_path = ''
as $$
begin
    IF new.kind = 'recipes' and new.data is not null and (new.data ? 'laborWage' or new.data ? 'laborMinutes') THEN
        new.data := new.data - 'laborWage' - 'laborMinutes';
    END IF;
    return new;
end;
$$;

drop trigger if exists aa_drop_recipe_labor on public.records;
create trigger aa_drop_recipe_labor before insert or update on public.records
    for each row execute function public.drop_recipe_labor();

-- The ones already saved. The other checks are paused for this one change, because they
-- ask who's making it, and here nobody is signed in (it's you, in the SQL Editor).
-- Everyone's devices get the change, so the time is updated too.
alter table public.records disable trigger user;
update public.records
set data = data - 'laborWage' - 'laborMinutes', updated_at = now()
where kind = 'recipes' and data is not null and (data ? 'laborWage' or data ? 'laborMinutes');
alter table public.records enable trigger user;
