-- ===== lock_down_invites.sql =====
-- Makes staff invites safe to post on a wall: a code alone no longer gets anyone in.
--
--     PART 1  signed-out people can't call the invite functions (or a few others)
--     PART 2  a staff code makes a request, and a manager approves it
--     PART 3  staff codes stop after 7 days
--     PART 4  a new staff code turns off the old one
--     PART 5  a manager invite is for one person, once, for 24 hours
--     PART 6  ten wrong codes in 15 minutes, then wait
--
-- LEAVING A PART OUT: delete it from its header to the next one, except:
--     PART 2 out -> PART 5 has to go too (it uses the requests)
--     PART 4 out -> also delete the block marked "PART 4" inside PART 5
--
-- Run after every file in the SETUP-SUPABASE.md table. Safe to run again.
-- IF an older file is run again (team-links, team-codes, gm, invites, owner-handoff, review-fixes,
-- recipes-only, price-alerts), run this one again after it: they'd undo parts of it.


-- ============================================================
-- PART 1. Close the signed-out gap
-- ============================================================
-- Postgres lets everyone ("public") run a new function unless told otherwise, and Supabase adds
-- its own grants on top, so both have to go.

-- Called by triggers or by other functions, never by the app: nobody needs to call these directly.
-- Triggers keep firing, because Postgres checks this when a trigger is made, not when it runs.
revoke execute on function
    public.give_short_code(),
    public.new_short_code(),
    public.guard_personal_setting(),
    public.guard_tonight(),
    public.guard_training(),
    public.refuse_personal_invites(),
    public.skip_personal_members()
from public, anon, authenticated;

-- Only on projects made with "enable RLS automatically"
do $$
begin
    IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
        revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
    END IF;
end;
$$;

-- The app calls the first two once signed in. The rule for reading records uses the third.
revoke execute on function
    public.find_invite_code(text),
    public.peek_invite_link(text),
    public.hidden_from_staff(uuid, text, jsonb)
from public, anon;
grant execute on function
    public.find_invite_code(text),
    public.peek_invite_link(text),
    public.hidden_from_staff(uuid, text, jsonb)
to authenticated;

-- From now on, new functions start closed to signed-out people.
-- The "public" one can't say "in schema public": Postgres ignores a per-schema revoke of a
-- built-in grant, so it covers every function the postgres role makes from here on.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon;


-- ============================================================
-- PART 2. Staff codes ask; a manager approves
-- ============================================================
-- Requests get their own table. Every rule in the database trusts members, so someone waiting
-- must not have a row there until they're approved.

create table if not exists public.join_requests (
    id uuid primary key default gen_random_uuid(),
    bar_id uuid not null references public.bars (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    email text not null default '',
    display_name text not null default '',
    link_code text not null,
    role text not null default 'staff' check (role in ('staff', 'manager')),    -- 'manager' comes from PART 5
    status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
    created_at timestamptz not null default now(),
    decided_at timestamptz,
    decided_by uuid references auth.users (id) on delete set null
);

-- One waiting request per person per location (answered ones are kept)
create unique index if not exists join_requests_one_pending
    on public.join_requests (bar_id, user_id) where status = 'pending';
create index if not exists join_requests_user on public.join_requests (user_id);

-- The app can only read; the functions below do all the writing
alter table public.join_requests enable row level security;
revoke all on public.join_requests from anon, authenticated;
grant select on public.join_requests to authenticated;
drop policy if exists "see my own requests, managers see their location's" on public.join_requests;
create policy "see my own requests, managers see their location's" on public.join_requests
    for select to authenticated
    using (user_id = (select auth.uid()) or public.my_role(bar_id) in ('owner', 'manager'));

-- An alert can point at a request, so push-alerts knows who should hear about it
alter table public.alerts add column if not exists join_request uuid references public.join_requests (id) on delete cascade;

-- Owners and the GM see every alert; managers only see that someone wants to join
drop policy if exists "owners and GM see alerts" on public.alerts;
create policy "owners and GM see alerts" on public.alerts
    for select to authenticated
    using (public.can_run(bar_id) or (kind = 'join_request' and public.my_role(bar_id) = 'manager'));

-- Put the signed-in person on the waiting list. Only join_with_link calls this.
--     IF they're already waiting here -> change nothing
--     ELSE add the request, count the link as used, and make the alert
create or replace function public.ask_to_join(target_bar uuid, from_code text, wanted_role text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
    my_email text;
    my_name text;
    new_id uuid;
begin
    -- Nothing else checks these for a request (the triggers on members only see real members)
    IF EXISTS (select 1 from public.bars where id = target_bar and deleted_at is not null) OR public.is_personal(target_bar) THEN
        raise exception 'This invite link doesn''t work anymore. Ask for a new one.';
    END IF;
    select lower(coalesce(u.email, '')),
           left(trim(coalesce(nullif(trim(u.raw_user_meta_data ->> 'name'), ''), u.raw_user_meta_data ->> 'full_name', '')), 60)
        into my_email, my_name
        from auth.users u where u.id = auth.uid();

    insert into public.join_requests (bar_id, user_id, email, display_name, link_code, role)
    values (target_bar, auth.uid(), my_email, my_name, from_code, wanted_role)
    on conflict (bar_id, user_id) where status = 'pending' do nothing
    returning id into new_id;
    IF new_id IS NULL THEN
        return;
    END IF;

    update public.invite_links set uses = uses + 1 where code = from_code;
    insert into public.alerts (bar_id, kind, recipe_id, by_user, by_name, join_request)
    values (target_bar, 'join_request', '', auth.uid(),
            coalesce(nullif(my_name, ''), nullif(split_part(my_email, '@', 1), ''), 'Someone'), new_id);
end;
$$;

-- Use an invite link -> the location's id IF they're in, null IF they're waiting for approval
--     (still a uuid, so apps already on people's phones don't break)
-- Only the staff branch is new. Hand-over links work exactly as before.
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
        -- NEW: a staff code only asks
        IF link.role = 'staff' THEN
            perform public.ask_to_join(link.bar_id, link.code, 'staff');
            return null;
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

-- May the signed-in person answer this request? Only the two functions below call this.
--     a staff request    the owner, the GM or a manager
--     a manager request  the owner or the GM
--     a recipe book      the owner or the GM (it has no staff, so anyone let in becomes a manager)
create or replace function public.may_answer_request(target_bar uuid, wanted_role text) returns boolean
language sql stable security definer set search_path = ''
as $$
    select coalesce(public.can_run(target_bar), false)
        or (wanted_role = 'staff' and coalesce(public.my_role(target_bar) = 'manager', false)
            and not public.is_recipes_only(target_bar))
$$;

-- "Approve": now they're a member, and the usual member triggers run
create or replace function public.approve_join_request(request_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
    ask public.join_requests%rowtype;
begin
    select * into ask from public.join_requests where id = request_id for update;
    IF NOT found OR NOT public.may_answer_request(ask.bar_id, ask.role) THEN
        raise exception 'You can''t answer this request';
    END IF;
    IF ask.status <> 'pending' THEN
        raise exception 'Someone already answered this request';
    END IF;
    insert into public.members (bar_id, user_id, email, role)
    values (ask.bar_id, ask.user_id, ask.email, ask.role)
    on conflict (bar_id, user_id) do nothing;       -- they got in another way meanwhile (an email invite)
    update public.join_requests set status = 'approved', decided_at = now(), decided_by = auth.uid() where id = ask.id;
end;
$$;

-- "Deny": nothing changes for the location, and the person is told
create or replace function public.deny_join_request(request_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
    ask public.join_requests%rowtype;
begin
    select * into ask from public.join_requests where id = request_id for update;
    IF NOT found OR NOT public.may_answer_request(ask.bar_id, ask.role) THEN
        raise exception 'You can''t answer this request';
    END IF;
    IF ask.status <> 'pending' THEN
        raise exception 'Someone already answered this request';
    END IF;
    update public.join_requests set status = 'denied', decided_at = now(), decided_by = auth.uid() where id = ask.id;
end;
$$;

revoke execute on function
    public.ask_to_join(uuid, text, text),
    public.may_answer_request(uuid, text)
from public, anon, authenticated;
revoke execute on function
    public.join_with_link(text),
    public.approve_join_request(uuid),
    public.deny_join_request(uuid)
from public, anon;
grant execute on function
    public.join_with_link(text),
    public.approve_join_request(uuid),
    public.deny_join_request(uuid)
to authenticated;


-- ============================================================
-- PART 3. Staff codes stop after 7 days
-- ============================================================
-- make_invite_link doesn't set a date on staff links, it takes this default, so this is the
-- whole change. Hand-over links set their own 7 days.
alter table public.invite_links alter column expires_at set default (now() + interval '7 days');

-- Staff links working right now: 7 days from when they were made
update public.invite_links
set expires_at = created_at + interval '7 days'
where role = 'staff' and not hands_over
  and not revoked and expires_at > now() and uses < max_uses
  and expires_at > created_at + interval '7 days';


-- ============================================================
-- PART 4. "New link" turns off the old one right away
-- ============================================================
-- The same function as before, plus the block marked NEW. Requests already made with the old
-- code aren't touched, so they can still be approved.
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
    -- NEW
    IF link_role = 'staff' THEN
        update public.invite_links set revoked = true
        where bar_id = target_bar and role = 'staff' and not hands_over and not revoked;
    END IF;
    insert into public.invite_links (code, bar_id, role, created_by)
    values (new_code, target_bar, link_role, auth.uid());
    return new_code;
end;
$$;
revoke execute on function public.make_invite_link(uuid, text) from public, anon;
grant execute on function public.make_invite_link(uuid, text) to authenticated;


-- ============================================================
-- PART 5. Manager invites: one person, one use, 24 hours
-- ============================================================
alter table public.invite_links add column if not exists for_email text;      -- null on staff and hand-over links

-- It takes an email now. The old two-part version has to go, or Postgres can't tell which is meant.
-- Staff links are still made with just the first two.
drop function if exists public.make_invite_link(uuid, text);
create or replace function public.make_invite_link(target_bar uuid, link_role text default 'staff', person_email text default null) returns text
language plpgsql security definer set search_path = ''
as $$
declare
    new_code text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    me text := public.my_role(target_bar);
    their_email text := lower(trim(coalesce(person_email, '')));
begin
    IF link_role NOT IN ('manager', 'staff') THEN
        raise exception 'Unknown role %', link_role;
    END IF;
    IF me IS NULL OR me = 'staff' OR (link_role = 'manager' AND NOT public.can_run(target_bar)) THEN
        raise exception 'You can''t make that kind of invite link';
    END IF;

    IF link_role = 'manager' THEN
        IF their_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
            raise exception 'Add the email of the person this invite is for';
        END IF;
        insert into public.invite_links (code, bar_id, role, created_by, expires_at, max_uses, for_email)
        values (new_code, target_bar, 'manager', auth.uid(), now() + interval '24 hours', 1, their_email);
        return new_code;
    END IF;

    -- PART 4: delete this statement if PART 4 is left out
    update public.invite_links set revoked = true
    where bar_id = target_bar and role = 'staff' and not hands_over and not revoked;

    insert into public.invite_links (code, bar_id, role, created_by)
    values (new_code, target_bar, 'staff', auth.uid());
    return new_code;
end;
$$;
revoke execute on function public.make_invite_link(uuid, text, text) from public, anon;
grant execute on function public.make_invite_link(uuid, text, text) to authenticated;

-- The PART 2 version, plus the block marked NEW: a manager link only lets in the person it's for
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
        IF link.role = 'staff' THEN
            perform public.ask_to_join(link.bar_id, link.code, 'staff');
            return null;
        END IF;
        -- NEW: their confirmed email has to be the one it was made for
        --     IF it isn't (Apple's Hide My Email, or the link got passed along) -> the owner or GM decides
        --     a manager link from before this change has no email, so it asks too
        select lower(email) into my_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
        IF my_email IS NULL OR my_email IS DISTINCT FROM link.for_email THEN
            perform public.ask_to_join(link.bar_id, link.code, 'manager');
            return null;
        END IF;
        insert into public.members (bar_id, user_id, email, role)
        values (link.bar_id, auth.uid(), my_email, link.role);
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


-- ============================================================
-- PART 6. Limit wrong codes
-- ============================================================
create table if not exists public.invite_attempts (
    user_id uuid not null references auth.users (id) on delete cascade,
    tried_at timestamptz not null default now(),
    ok boolean not null
);
create index if not exists invite_attempts_recent on public.invite_attempts (user_id, tried_at);

-- No policies on purpose: only the functions below touch it
alter table public.invite_attempts enable row level security;
revoke all on public.invite_attempts from anon, authenticated;

-- Ten wrong ones in 15 minutes -> stop. Only the two functions below call this.
create or replace function public.check_invite_tries() returns void
language plpgsql security definer set search_path = ''
as $$
begin
    IF auth.uid() IS NULL THEN
        raise exception 'Sign in first';
    END IF;
    -- One at a time per person, or a hundred sent at once would all be counted as the first
    perform pg_advisory_xact_lock(hashtextextended('invite_attempts:' || auth.uid()::text, 0));
    IF (select count(*) from public.invite_attempts
        where user_id = auth.uid() and not ok and tried_at > now() - interval '15 minutes') >= 10 THEN
        raise exception 'Too many tries. Wait 15 minutes and try again.';
    END IF;
end;
$$;

-- A typed code (KM7Q-2PXR) -> the full link code, or null
--     A miss returns null instead of an error: an error would undo the row that counts it
create or replace function public.find_invite_code(typed text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
    found_code text;
begin
    perform public.check_invite_tries();
    select l.code into found_code from public.invite_links l
    where l.short_code = upper(regexp_replace(coalesce(typed, ''), '[^A-Za-z0-9]', '', 'g'))
      and not l.revoked and l.expires_at > now() and l.uses < l.max_uses;
    delete from public.invite_attempts where tried_at < now() - interval '1 day';
    insert into public.invite_attempts (user_id, ok) values (auth.uid(), found_code is not null);
    return found_code;
end;
$$;

-- What a link is for: the location, the role, and whether I'm already in it. No row = it doesn't work
create or replace function public.peek_invite_link(link_code text)
returns table (bar_name text, role text, recipe_book boolean, already_in uuid)
language plpgsql volatile security definer set search_path = ''
as $$
declare
    it_works boolean;
begin
    perform public.check_invite_tries();
    return query
        select b.name, l.role, public.is_recipes_only(b.id),
            (select m.bar_id from public.members m where m.bar_id = b.id and m.user_id = auth.uid())
        from public.invite_links l join public.bars b on b.id = l.bar_id
        where l.code = link_code and not l.revoked and l.expires_at > now() and l.uses < l.max_uses
          and b.deleted_at is null;
    it_works := found;
    delete from public.invite_attempts where tried_at < now() - interval '1 day';
    insert into public.invite_attempts (user_id, ok) values (auth.uid(), it_works);
end;
$$;

revoke execute on function public.check_invite_tries() from public, anon, authenticated;
revoke execute on function public.find_invite_code(text), public.peek_invite_link(text) from public, anon;
grant execute on function public.find_invite_code(text), public.peek_invite_link(text) to authenticated;
