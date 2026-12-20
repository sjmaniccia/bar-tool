-- ===== sent-order-notes.sql =====
-- A manager can change an order that was already sent (its note, or what came in). Before this,
-- the rule "only the GM or an owner sends orders" refused those changes too, and the app undid them.
-- Sending one is still for the GM or an owner.
--
-- Run after gm.sql (a fresh gm.sql already has this). Safe to run again.

create or replace function public.guard_manager_limits() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF new.kind <> 'orders' OR public.my_role(new.bar_id) IS DISTINCT FROM 'manager'
       OR public.i_am_gm(new.bar_id) OR public.is_recipes_only(new.bar_id) THEN
        return new;
    END IF;
    -- An upsert tries INSERT first, even for an order that's already there: the UPDATE check (next) decides
    IF tg_op = 'INSERT' AND EXISTS (select 1 from public.records where bar_id = new.bar_id and kind = new.kind and id = new.id) THEN
        return new;
    END IF;
    IF new.kind = 'orders' AND new.data ->> 'status' = 'sent' AND NOT coalesce(new.deleted, false)
       AND (tg_op = 'INSERT' OR old.data ->> 'status' IS DISTINCT FROM 'sent') THEN
        raise exception 'Only the GM or an owner can send an order. Save it as a draft for them.';
    END IF;
    return new;
end;
$$;

revoke execute on function public.guard_manager_limits from public, anon, authenticated;
