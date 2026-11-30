-- ===== training.sql =====
-- Training that remembers (src/data/practice.ts). Run in the Supabase SQL Editor after
-- tonight.sql. Safe to run more than once.
--
--     trainingCards   where each person stands on each recipe. Everyone writes ONLY their own
--                     (staff included); nobody edits someone else's progress
--     signOffs        a manager watched someone make the drinks. Owners and managers only
--                     (staff can't write them: they're not in staff_can_write)


-- Staff can also write their own training cards
create or replace function public.staff_can_write(kind text) returns boolean
language sql immutable set search_path = ''
as $$
    select kind in ('stockCounts', 'countLines', 'wasteEntries', 'eightySix', 'heard', 'trainingCards', 'prepCounts')
$$;

create or replace function public.guard_training() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
    me text := auth.uid()::text;
begin
    IF new.kind <> 'trainingCards' THEN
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
    IF (tg_op = 'UPDATE' and old.data ->> 'userId' is distinct from me)
        or (new.data is not null and new.data ->> 'userId' is distinct from me) THEN
        raise exception 'You can only change your own training';
    END IF;
    return new;
end;
$$;

drop trigger if exists guard_training on public.records;
create trigger guard_training before insert or update on public.records
    for each row execute function public.guard_training();
