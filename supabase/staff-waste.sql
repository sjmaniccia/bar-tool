-- ===== staff-waste.sql =====
-- The waste log: staff ADD what they wasted (a spill, a dropped bottle, a comp); changing or
-- removing an entry is for managers (shift leads, at many places) and owners, since it comes
-- out of the location's money.
--
--     staff    add a new entry                   yes
--              change or remove any entry        no  (Only a manager can change...)
--              send the same entry again         yes (the app retries; nothing changes)
-- Removing is a change too: the app never hard-deletes, it marks the row deleted.
--
-- Run after prep.sql. Safe to run again.

-- Staff can still write these kinds (the full list; it replaces the one in prep.sql)
create or replace function public.staff_can_write(kind text) returns boolean
language sql immutable set search_path = ''
as $$
    select kind in ('stockCounts', 'countLines', 'wasteEntries', 'eightySix', 'heard', 'trainingCards', 'prepCounts')
$$;

-- ...but a waste entry, once it's there, only changes for owners and managers
create or replace function public.guard_staff_waste() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF new.kind = 'wasteEntries' AND tg_op = 'UPDATE'
       AND public.my_role(new.bar_id) = 'staff'
       AND (new.data IS DISTINCT FROM old.data OR new.deleted IS DISTINCT FROM old.deleted) THEN
        raise exception 'Only a manager can change or remove what''s in the waste log';
    END IF;
    return new;
end;
$$;

drop trigger if exists guard_staff_waste on public.records;
create trigger guard_staff_waste before update on public.records
    for each row execute function public.guard_staff_waste();

revoke execute on function public.guard_staff_waste from public, anon, authenticated;
