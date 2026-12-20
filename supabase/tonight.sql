-- ===== tonight.sql =====
-- Pre-shift notes, the 86 list, and "Heard!" (src/data/tonight.ts).
-- Run in the Supabase SQL Editor after schema.sql. Safe to run more than once.
--
--     preshiftNotes   owners and managers post them; staff only read
--     eightySix       anyone can 86 something (as themselves); staff bring back in
--                     only what they 86'd, and can't pin
--     heard           everyone marks only their own "Heard!"
-- Staff still can't change anything else (counts and waste as before).


-- Staff can now write the 86 list and their own "Heard!", besides counts and waste
create or replace function public.staff_can_write(kind text) returns boolean
language sql immutable set search_path = ''
as $$
    select kind in ('stockCounts', 'countLines', 'wasteEntries', 'eightySix', 'heard', 'trainingCards', 'prepCounts')
$$;

-- The finer rules, checked on every save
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
    IF new.kind = 'heard' THEN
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

drop trigger if exists guard_tonight on public.records;
create trigger guard_tonight before insert or update on public.records
    for each row execute function public.guard_tonight();
