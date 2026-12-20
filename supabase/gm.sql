-- ===== gm.sql =====
-- A fourth level, the GM, the way bars and restaurants actually run:
--
--     OWNER     everything: billing, deleting or handing over the location, making owners and GMs
--     GM        what an owner sees and does, minus those: sends orders,
--               hires and removes managers and staff, connects Toast / Square / 7shifts
--     MANAGER   (or "Shift lead", the location picks the word) runs the shift: costs, counts,
--               invoices, waste, recipes; drafts orders for the GM to send; invites and removes staff
--     STAFF     recipes and specs, training, the prep list, logging waste
--
-- A GM is a manager with members.gm = true. So everything a manager can already do (every rule
-- that says "owner or manager"), a GM can too, and only the differences are written here:
--     can_run(place)       owner or GM: orders, people and connections
--     guard_manager_limits a manager (not GM) can't send an order
-- (Managers CAN change menu prices; the GM and owners get a heads-up: price-alerts.sql.)
--
-- Nobody is invited straight in as a GM: invite them as a manager, then the owner makes them GM
-- on the Team page (set_gm). It's a promotion, and it keeps every invite link and code as it was.
--
-- Run after staff-waste.sql. Safe to run again.


-- ===== Who's the GM =====

alter table public.members add column if not exists gm boolean not null default false;

-- Am I a GM here?
create or replace function public.i_am_gm(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
    select coalesce((select m.gm from public.members m join public.bars b on b.id = m.bar_id
                     where m.bar_id = target and m.user_id = (select auth.uid()) and m.role = 'manager' and b.deleted_at is null), false)
$$;

-- Owner or GM: orders, managers, connections
create or replace function public.can_run(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
    select public.my_role(target) = 'owner' or public.i_am_gm(target)
$$;


-- ===== Inviting =====
--     owner   anyone (manager or staff; GMs are promoted afterward)
--     GM      managers and staff
--     manager staff only

drop policy if exists "managers invite" on public.invites;
create policy "managers invite" on public.invites
    for insert to authenticated with check (
        public.can_run(bar_id)
        or (public.my_role(bar_id) = 'manager' and role = 'staff')
    );

create or replace function public.make_invite_link(target_bar uuid, link_role text default 'staff') returns text
language plpgsql security definer set search_path = ''
as $$
declare
    new_code text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    me text := public.my_role(target_bar);
begin
    IF link_role NOT IN ('manager', 'staff') THEN
        raise exception 'Unknown role %', link_role;
    END IF;
    IF me IS NULL OR me = 'staff' OR (link_role = 'manager' AND NOT public.can_run(target_bar)) THEN
        raise exception 'You can''t make that kind of invite link';
    END IF;
    insert into public.invite_links (code, bar_id, role, created_by)
    values (new_code, target_bar, link_role, auth.uid());
    return new_code;
end;
$$;


-- ===== Changing roles =====
--     owner   anyone to anything (a location always keeps one owner)
--     GM      managers and staff, between manager and staff; never owners or other GMs
-- Moving someone off manager also takes away GM.

create or replace function public.set_member_role(target_bar uuid, target_user uuid, new_role text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
    me text := public.my_role(target_bar);
    them public.members%rowtype;
begin
    IF new_role NOT IN ('owner', 'manager', 'staff') THEN
        raise exception 'Unknown role %', new_role;
    END IF;
    select * into them from public.members where bar_id = target_bar and user_id = target_user;
    IF NOT found THEN
        raise exception 'They''re not part of this location';
    END IF;
    IF me = 'owner' THEN
        null;       -- anything
    ELSIF public.i_am_gm(target_bar) THEN
        IF new_role = 'owner' OR them.role = 'owner' OR them.gm THEN
            raise exception 'Only an owner can change an owner or a GM';
        END IF;
    ELSE
        raise exception 'Only an owner or the GM can change roles';
    END IF;
    IF new_role <> 'owner' AND them.role = 'owner'
        AND (select count(*) from public.members where bar_id = target_bar and role = 'owner') = 1 THEN
        raise exception 'A bar needs at least one owner';
    END IF;
    update public.members set role = new_role, gm = (new_role = 'manager' and gm)
    where bar_id = target_bar and user_id = target_user;
end;
$$;

-- Make someone the GM (or take it back): owners only. They become a manager if they weren't.
create or replace function public.set_gm(target_bar uuid, target_user uuid, is_gm boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
    them public.members%rowtype;
begin
    IF public.my_role(target_bar) IS DISTINCT FROM 'owner' THEN
        raise exception 'Only an owner can make someone the GM';
    END IF;
    select * into them from public.members where bar_id = target_bar and user_id = target_user;
    IF NOT found THEN
        raise exception 'They''re not part of this location';
    END IF;
    IF them.role = 'owner' THEN
        raise exception 'Owners can already do everything a GM can';
    END IF;
    update public.members set role = CASE WHEN is_gm THEN 'manager' ELSE role END, gm = is_gm
    where bar_id = target_bar and user_id = target_user;
end;
$$;


-- ===== Removing people =====
--     owner   anyone (but the last owner)
--     GM      managers and staff
--     manager staff
--     anyone  themselves (leaving)

create or replace function public.remove_member(target_bar uuid, target_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
    me text := public.my_role(target_bar);
    them public.members%rowtype;
begin
    select * into them from public.members where bar_id = target_bar and user_id = target_user;
    IF NOT found THEN
        return;
    END IF;
    IF target_user <> auth.uid() THEN
        IF me = 'owner' THEN
            null;
        ELSIF public.i_am_gm(target_bar) THEN
            IF them.role = 'owner' OR them.gm THEN
                raise exception 'Only an owner can remove an owner or a GM';
            END IF;
        ELSIF me = 'manager' THEN
            IF them.role <> 'staff' THEN
                raise exception 'Managers can only remove staff';
            END IF;
        ELSE
            raise exception 'Only an owner can remove people';
        END IF;
    END IF;
    IF them.role = 'owner'
        AND (select count(*) from public.members where bar_id = target_bar and role = 'owner') = 1 THEN
        raise exception 'A bar needs at least one owner';
    END IF;
    delete from public.members where bar_id = target_bar and user_id = target_user;
end;
$$;


-- ===== What only the GM or an owner can do with the data =====
--     orders    sending one to the vendor (status -> "sent"); managers build the draft
-- Old shared recipe books have no orders, so they're left alone.
-- The app sending the same thing again changes nothing, so it's never refused.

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

drop trigger if exists guard_manager_limits on public.records;
create trigger guard_manager_limits before insert or update on public.records
    for each row execute function public.guard_manager_limits();


-- ===== Permissions =====

revoke execute on function public.i_am_gm, public.can_run, public.set_gm, public.guard_manager_limits from public, anon;
grant execute on function public.i_am_gm, public.can_run, public.set_gm to authenticated;
revoke execute on function public.guard_manager_limits from authenticated;
