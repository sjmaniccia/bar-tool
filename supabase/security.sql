-- ===== security.sql =====
-- Five places where someone could see or do more than they should, closed.
-- Run in the Supabase SQL Editor, after price-alerts.sql. Safe to run again.
--
--     1. OWNER LINKS     only an owner can see a "hand this over" link. Before, a manager could
--                        read one, open it, and become the owner.
--     2. OLD LINKS       when someone is removed, leaves or is moved down, the location's open
--                        invite links stop working, so they can't come back in with an old one
--     3. STAY PUT        a saved record can't be switched to another kind, id or location. Before,
--                        staff could "remove" a waste entry by turning it into something else.
--     4. STAFF READ LESS the database stops sending staff prices, sales, invoices, orders and
--                        vendors. The screens never showed them, but they were on the phone.
--     5. SCAN CAPS       limits per PERSON and for ALL of Agave, on top of the ones per location,
--                        so making lots of locations doesn't make lots of free scans


-- ===== 1. Who sees which invite links =====
--     owner    all of them
--     GM       manager and staff links
--     manager  staff links (the only kind they can make)

drop policy if exists "managers see links" on public.invite_links;
create policy "managers see links" on public.invite_links
    for select to authenticated using (
        public.my_role(bar_id) = 'owner'
        or (role <> 'owner' and public.can_run(bar_id))
        or (role = 'staff' and public.my_role(bar_id) = 'manager')
    );


-- ===== 2. Old links stop working =====

-- How high up someone is, to tell moving down from moving up
create or replace function public.member_level(role text, gm boolean) returns int
language sql immutable set search_path = ''
as $$
    select case WHEN role = 'owner' THEN 4 WHEN role = 'manager' AND gm THEN 3 WHEN role = 'manager' THEN 2 ELSE 1 end
$$;

-- IF someone is gone (removed or left), or moved down
--     turn off the location's open staff and manager links (the next invite makes a fresh one)
--     turn off a hand-over link too, unless they were staff (staff never saw it)
--     take back an email invite still waiting for that same person
create or replace function public.close_old_links() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF tg_op = 'UPDATE' THEN
        IF public.member_level(new.role, new.gm) >= public.member_level(old.role, old.gm) THEN
            return null;
        END IF;
    END IF;
    update public.invite_links set revoked = true
    where bar_id = old.bar_id and not revoked and (role <> 'owner' or old.role <> 'staff');
    delete from public.invites
    where bar_id = old.bar_id
      and (email = lower(old.email) or email = (select lower(u.email) from auth.users u where u.id = old.user_id));
    return null;
end;
$$;

drop trigger if exists close_old_links on public.members;
create trigger close_old_links after delete or update of role, gm on public.members
    for each row execute function public.close_old_links();


-- ===== 3. Records stay put =====
-- The other rules look at a record's kind ("wasteEntries", "orders"), so changing the kind
-- was a way around them. The app never does this: it changes what's IN a record.

create or replace function public.guard_record_identity() returns trigger
language plpgsql set search_path = ''
as $$
begin
    IF new.bar_id IS DISTINCT FROM old.bar_id OR new.kind IS DISTINCT FROM old.kind OR new.id IS DISTINCT FROM old.id THEN
        raise exception 'A saved record can''t be turned into a different one';
    END IF;
    return new;
end;
$$;

drop trigger if exists guard_record_identity on public.records;
create trigger guard_record_identity before update on public.records
    for each row execute function public.guard_record_identity();


-- ===== 4. What staff's phones get =====
-- A list of what staff CAN read, so anything added later stays private until it's put here.
-- "Restrictive" = this has to pass AS WELL AS the rule in staff-visibility.sql, so running
-- that file again doesn't undo it.
-- FIXME: a recipe's labor wage is inside the recipe itself, so staff's phones still get it.

create or replace function public.staff_can_read(kind text) returns boolean
language sql immutable set search_path = ''
as $$
    select kind in (
        -- recipes, menus, and what they're made of
        'recipes', 'recipeLines', 'ingredients', 'ingredientConversions', 'products', 'formats', 'purchaseUnits', 'menus', 'menuItems',
        -- the shift: notes, 86s, prep, events, waste
        'preshiftNotes', 'eightySix', 'heard', 'prepCounts', 'events', 'wasteEntries',
        -- training
        'trainingCards', 'signOffs',
        -- counting (how many, never what it cost)
        'areas', 'stockCounts', 'countLines',
        -- the location's name, color and logo
        'placeSettings')
$$;

drop policy if exists "staff read only what they use" on public.records;
create policy "staff read only what they use" on public.records
    as restrictive for select to authenticated using (
        public.staff_can_read(kind) or public.my_role(bar_id) is distinct from 'staff'
    );


-- ===== 5. Scan caps =====
-- Counted in PAGES, because pages are what cost money (about a tenth of a cent each).
--     a person   300 a day, 1,500 a month, across every location they're in
--     all of Agave   2,000 a day, 10,000 a month (about $10)
-- To change them, in the SQL Editor:
--     update public.scan_caps set app_daily = 5000, app_monthly = 40000;
-- A location you gave its own limits (scan_limits) isn't held to the per-person cap.

create table if not exists public.scan_caps (
    only_row boolean primary key default true check (only_row),
    person_daily int not null default 300 check (person_daily >= 0),
    person_monthly int not null default 1500 check (person_monthly >= 0),
    app_daily int not null default 2000 check (app_daily >= 0),
    app_monthly int not null default 10000 check (app_monthly >= 0)
);
insert into public.scan_caps default values on conflict do nothing;

-- Nobody reads or changes this from the app (no policies on purpose)
alter table public.scan_caps enable row level security;
revoke all on public.scan_caps from anon, authenticated;

-- Deleting a location keeps its scan history (without saying which location it was), or
-- scan, delete, start over would be a way around the caps
alter table public.invoice_scans alter column bar_id drop not null;
alter table public.invoice_scans drop constraint if exists invoice_scans_bar_id_fkey;
alter table public.invoice_scans add constraint invoice_scans_bar_id_fkey
    foreign key (bar_id) references public.bars (id) on delete set null;

create index if not exists invoice_scans_time on public.invoice_scans (scanned_at);
create index if not exists invoice_scans_user_time on public.invoice_scans (user_id, scanned_at);

-- Take a scan (replaces recipe-scanning.sql's; same inputs and answer)
--     IF all of Agave is at its cap, or this person is -> refuse, saying which
--     IF the location is at its limit -> no scan, with the counts (as before)
--     ELSE write it down and go ahead
create or replace function public.claim_scan(target_bar uuid, who uuid, page_count int, scan_kind text default 'invoice')
returns table (scan_id bigint, today_count int, month_count int, daily_limit int, monthly_limit int)
language plpgsql security definer set search_path = ''
as $$
declare
    c record;
    caps public.scan_caps%rowtype;
    today_pages bigint;
    month_pages bigint;
    new_id bigint;
    month_start constant timestamptz := date_trunc('month', now());
    day_start constant timestamptz := now() - interval '24 hours';
begin
    IF scan_kind NOT IN ('invoice', 'recipe') THEN
        raise exception 'unknown scan kind %', scan_kind;
    END IF;
    -- One scan decision at a time (it takes a moment), so two at once can't both sneak past
    perform pg_advisory_xact_lock(hashtext('scan:everyone'));
    select * into caps from public.scan_caps;

    select coalesce(sum(s.pages) filter (where s.scanned_at > day_start), 0),
           coalesce(sum(s.pages) filter (where s.scanned_at >= month_start), 0)
    into today_pages, month_pages
    from public.invoice_scans s where s.scanned_at >= least(day_start, month_start);
    IF today_pages + page_count > caps.app_daily OR month_pages + page_count > caps.app_monthly THEN
        raise exception 'Scanning is taking a break because it''s been so busy. Type it in for now, or try again tomorrow.';
    END IF;

    IF NOT EXISTS (select 1 from public.scan_limits l where l.bar_id = target_bar) THEN
        select coalesce(sum(s.pages) filter (where s.scanned_at > day_start), 0),
               coalesce(sum(s.pages) filter (where s.scanned_at >= month_start), 0)
        into today_pages, month_pages
        from public.invoice_scans s where s.user_id = who and s.scanned_at >= least(day_start, month_start);
        IF today_pages + page_count > caps.person_daily THEN
            raise exception 'You''ve reached the % pages one person can scan in a day. Try again tomorrow.', caps.person_daily;
        END IF;
        IF month_pages + page_count > caps.person_monthly THEN
            raise exception 'You''ve reached the % pages one person can scan in a month. They reset on the 1st.', caps.person_monthly;
        END IF;
    END IF;

    select * into c from public.scan_counts(target_bar, scan_kind);
    IF c.today_count >= c.daily_limit OR c.month_count >= c.monthly_limit THEN
        return query select null::bigint, c.today_count, c.month_count, c.daily_limit, c.monthly_limit;
        return;
    END IF;
    insert into public.invoice_scans (bar_id, user_id, pages, kind)
    values (target_bar, who, page_count, scan_kind)
    returning id into new_id;
    return query select new_id, c.today_count + 1, c.month_count + 1, c.daily_limit, c.monthly_limit;
end;
$$;


-- ===== Permissions =====

revoke execute on function public.member_level, public.close_old_links, public.guard_record_identity,
    public.staff_can_read, public.claim_scan from public, anon, authenticated;
grant execute on function public.staff_can_read to authenticated;
grant execute on function public.claim_scan to service_role;
