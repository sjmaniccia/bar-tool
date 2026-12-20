-- ===== place-delete.sql =====
-- Deleting a place, with 30 days to change your mind. Run once in the Supabase SQL Editor,
-- after schema.sql and my-recipes.sql. Safe to run again.
--
-- The idea:
--     DELETE    an owner deletes a place: it's only MARKED deleted (deleted_at), with a
--               random restore code. my_role() treats a deleted place like one you're not in,
--               so every rule in every file hides it from everyone at once: its data, its team,
--               the place itself. Nothing is actually gone yet.
--     EMAIL     the app asks the place-deleted function to email the owner a restore link
--     RESTORE   within 30 days, an owner of the place (signed in) uses the link, or taps
--               Restore under "Recently deleted" in Account -> it's back for everyone
--     PURGE     every night, places deleted more than 30 days ago are deleted for real
--               (with all their data: "on delete cascade")
--     JOINING   nobody can join a deleted place (old invites and invite links stop working)
--
-- Leaving a place needs nothing new: remove_member() in schema.sql already lets anyone
-- leave, and stops the last owner.

alter table public.bars add column if not exists deleted_at timestamptz;
alter table public.bars add column if not exists deleted_by uuid references auth.users (id) on delete set null;
alter table public.bars add column if not exists restore_code text unique;

-- How long a deleted place can be brought back
create or replace function public.restore_days() returns int
language sql immutable set search_path = ''
as $$ select 30 $$;


-- ===== Who am I in this bar? (now: nobody, if it's deleted) =====

create or replace function public.my_role(target uuid) returns text
language sql stable security definer set search_path = ''
as $$
    select m.role from public.members m
    join public.bars b on b.id = m.bar_id
    where m.bar_id = target and m.user_id = (select auth.uid()) and b.deleted_at is null
$$;


-- ===== Delete =====

-- Owners only, and never someone's own "My recipes" book (that goes with the account)
create or replace function public.delete_place(target uuid) returns void
language plpgsql security definer set search_path = ''
as $$
BEGIN
    IF public.my_role(target) IS DISTINCT FROM 'owner' THEN
        RAISE EXCEPTION 'Only an owner can delete this place.';
    END IF;
    IF public.is_personal(target) THEN
        RAISE EXCEPTION 'My recipes can''t be deleted on its own. It goes if you delete your account.';
    END IF;
    -- A random code for the restore link: two random ids, 64 letters and numbers
    UPDATE public.bars
    SET deleted_at = now(),
        deleted_by = auth.uid(),
        restore_code = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
    WHERE id = target;
END;
$$;


-- ===== Restore =====

-- The places I can still bring back: I'm an owner, deleted in the last 30 days
create or replace function public.my_deleted_places()
returns table (bar_id uuid, bar_name text, deleted_at timestamptz, restore_until timestamptz)
language sql stable security definer set search_path = ''
as $$
    select b.id, b.name, b.deleted_at, b.deleted_at + make_interval(days => public.restore_days())
    from public.bars b
    join public.members m on m.bar_id = b.id
    where m.user_id = auth.uid() and m.role = 'owner'
      and b.deleted_at is not null
      and b.deleted_at > now() - make_interval(days => public.restore_days())
    order by b.deleted_at desc
$$;

-- Bring one back. Called with the code from the email, or the place's id from the app.
--     FIND    the deleted place (by code, or by id)
--     CHECK   still inside the 30 days, and I'm one of its owners
--     UNDO    clear the delete -> everyone in it sees it again
create or replace function public.restore_place(code text default null, target uuid default null)
returns table (bar_id uuid, bar_name text)
language plpgsql security definer set search_path = ''
as $$
DECLARE
    found_bar public.bars%ROWTYPE;
BEGIN
    IF code IS NOT NULL THEN
        SELECT * INTO found_bar FROM public.bars b WHERE b.restore_code = code;
    ELSE
        SELECT * INTO found_bar FROM public.bars b WHERE b.id = target;
    END IF;
    IF found_bar.id IS NULL OR found_bar.deleted_at IS NULL THEN
        RAISE EXCEPTION 'This place isn''t deleted, or the link is from an older delete.';
    END IF;
    IF found_bar.deleted_at <= now() - make_interval(days => public.restore_days()) THEN
        RAISE EXCEPTION 'It''s been more than 30 days, so this place is gone for good.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.members m WHERE m.bar_id = found_bar.id AND m.user_id = auth.uid() AND m.role = 'owner') THEN
        RAISE EXCEPTION 'Sign in as an owner of % to restore it.', found_bar.name;
    END IF;
    UPDATE public.bars SET deleted_at = NULL, deleted_by = NULL, restore_code = NULL WHERE id = found_bar.id;
    RETURN QUERY SELECT found_bar.id, found_bar.name;
END;
$$;


-- ===== Nobody joins a deleted place =====

create or replace function public.refuse_deleted_place() returns trigger
language plpgsql security definer set search_path = ''
as $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.bars WHERE id = new.bar_id AND deleted_at IS NOT NULL) THEN
        RAISE EXCEPTION 'This place was deleted.';
    END IF;
    RETURN new;
END;
$$;

drop trigger if exists refuse_deleted_place on public.members;
create trigger refuse_deleted_place before insert on public.members
    for each row execute function public.refuse_deleted_place();


-- ===== Purge: gone for good after 30 days =====

create or replace function public.purge_deleted_places() returns int
language plpgsql security definer set search_path = ''
as $$
DECLARE
    gone int;
BEGIN
    DELETE FROM public.bars WHERE deleted_at < now() - make_interval(days => public.restore_days());
    GET DIAGNOSTICS gone = ROW_COUNT;
    RETURN gone;
END;
$$;
-- FIXME: recipe photos in Storage don't cascade; the purge leaves a deleted place's photos
--        behind. Clean them with a scheduled function if storage ever gets big.

-- Every night at 3:17am Eastern (8:17 UTC), using Supabase's built-in scheduler (pg_cron).
-- IF the scheduler can't be turned on here -> say so, and everything else above still works.
do $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.schedule('purge-deleted-places', '17 8 * * *', 'select public.purge_deleted_places()');
EXCEPTION WHEN others THEN
    RAISE NOTICE 'Couldn''t schedule the nightly purge (%). Turn on pg_cron in Database > Extensions and run this file again.', SQLERRM;
END;
$$;


-- ===== Permissions =====

revoke execute on function public.delete_place, public.my_deleted_places, public.restore_place,
    public.purge_deleted_places, public.refuse_deleted_place, public.restore_days from public, anon;
grant execute on function public.delete_place, public.my_deleted_places, public.restore_place to authenticated;
grant execute on function public.purge_deleted_places to service_role;
