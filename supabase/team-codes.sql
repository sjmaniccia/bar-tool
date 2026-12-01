-- ===== team-codes.sql =====
-- Two things that make getting people in (and back in) easy:
--
--   1. SHORT CODES   every invite link also gets an 8-character code, like KM7Q-2PXR, that
--                    someone can type ("What's the code?" across the bar) instead of opening
--                    the long link. No 0/O or 1/I/L, so it reads out loud without mistakes.
--                    31^8 = about 850 billion codes, and a code only works while its link does
--                    (14 days, not revoked, not used up), so guessing one isn't practical.
--
--   2. PHONE NUMBERS each person can save a phone number on their account. The owners and
--                    managers of places they're in can see it, so they can text them an invite
--                    or a way back in. Texts go from the manager's own phone (Messages), so
--                    there's no texting service and nothing to pay for.
--
-- Run after team-links.sql. Safe to run again.


-- ===== 1. Short codes =====

alter table public.invite_links add column if not exists short_code text unique;

-- A new random code: 8 characters from 31 that can't be confused
create or replace function public.new_short_code() returns text
language plpgsql volatile set search_path = ''
as $$
declare
    letters constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    bytes bytea;
    made text;
begin
    LOOP
        -- 16 random bytes; bytes 6 and 8 of a UUID are fixed (its version), so skip them
        bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
        made := '';
        FOR i IN 0..9 LOOP
            IF i NOT IN (6, 8) THEN
                made := made || substr(letters, (get_byte(bytes, i) % 31) + 1, 1);
            END IF;
        END LOOP;
        EXIT WHEN NOT EXISTS (select 1 from public.invite_links where short_code = made);
    END LOOP;
    return made;
end;
$$;

-- Every new link gets one
create or replace function public.give_short_code() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    IF new.short_code IS NULL THEN
        new.short_code := public.new_short_code();
    END IF;
    return new;
end;
$$;

drop trigger if exists give_short_code on public.invite_links;
create trigger give_short_code before insert on public.invite_links
    for each row execute function public.give_short_code();

-- Links made before this file: give them one too
update public.invite_links set short_code = public.new_short_code() where short_code is null;

-- A typed code -> its link's code, or null (wrong, expired, turned off or used up)
--     "km7q 2pxr", "KM7Q-2PXR" and "km7q2pxr" all work
create or replace function public.find_invite_code(typed text) returns text
language sql stable security definer set search_path = ''
as $$
    select code from public.invite_links
    where short_code = upper(regexp_replace(coalesce(typed, ''), '[^A-Za-z0-9]', '', 'g'))
      and not revoked and expires_at > now() and uses < max_uses
$$;

revoke execute on function public.new_short_code, public.give_short_code, public.find_invite_code from public;
grant execute on function public.find_invite_code to anon, authenticated;


-- ===== 2. Phone numbers =====

create table if not exists public.member_phones (
    user_id uuid primary key references auth.users (id) on delete cascade,
    phone text not null default '',
    updated_at timestamptz not null default now()
);

-- Nobody reads the table directly: only through the functions below
alter table public.member_phones enable row level security;
revoke all on public.member_phones from anon, authenticated;

-- Save my number (blank = remove it)
create or replace function public.set_my_phone(new_phone text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
    clean text := trim(coalesce(new_phone, ''));
begin
    IF auth.uid() IS NULL THEN
        raise exception 'Sign in first';
    END IF;
    IF length(clean) > 30 OR clean ~ '[^0-9+()\-. ]' THEN
        raise exception 'That doesn''t look like a phone number';
    END IF;
    insert into public.member_phones (user_id, phone, updated_at) values (auth.uid(), clean, now())
    on conflict (user_id) do update set phone = excluded.phone, updated_at = now();
end;
$$;

-- The numbers of the people in a place -> only for its owners and managers
create or replace function public.team_phones(target uuid) returns table (user_id uuid, phone text)
language sql stable security definer set search_path = ''
as $$
    select p.user_id, p.phone
    from public.member_phones p
    join public.members m on m.user_id = p.user_id and m.bar_id = target
    where p.phone <> '' and public.my_role(target) in ('owner', 'manager')
$$;

-- Numbers people already typed into "About you" (kept on their account): bring them over
insert into public.member_phones (user_id, phone)
select id, left(trim(raw_user_meta_data ->> 'phone'), 30)
from auth.users
where coalesce(trim(raw_user_meta_data ->> 'phone'), '') <> ''
  and trim(raw_user_meta_data ->> 'phone') !~ '[^0-9+()\-. ]'
on conflict (user_id) do nothing;

revoke execute on function public.set_my_phone, public.team_phones from public, anon;
grant execute on function public.set_my_phone, public.team_phones to authenticated;
