-- ===== server-limits.sql =====
-- Two limits the December 2026 review of the server functions asked for.
-- Run in the Supabase SQL Editor, last (after review-fixes.sql). Safe to run more than once.
--
--     1. EMAILS       invoice copies and "location deleted" emails are counted, with a daily
--                     limit per person, per location and for all of Agave. Before, someone could
--                     send them over and over
--     2. WASTE LOGS   scanning a paper waste log has its own allowance: 5 a day, 60 a month per
--                     location. Staff can scan those, and they used up the managers' invoice scans


-- ===== 1. Emails =====
-- One row per send. Only the server reads or writes it (no policies on purpose).

create table if not exists public.email_sends (
    id bigint generated always as identity primary key,
    kind text not null check (kind in ('invoice', 'deleted')),
    bar_id uuid references public.bars (id) on delete set null,      -- kept after a location is gone,
    user_id uuid references auth.users (id) on delete set null,      -- or deleting it would reset the count
    emails int not null check (emails > 0),
    sent_at timestamptz not null default now()
);
create index if not exists email_sends_time on public.email_sends (sent_at);

alter table public.email_sends enable row level security;
revoke all on public.email_sends from anon, authenticated;

-- May these emails go out? Counts the last 24 hours, and writes them down IF so
--     a location      60 invoice copies (20 invoices to 3 owners), 5 "location deleted"
--     a person        100 invoice copies, 10 "location deleted", across all their locations
--     all of Agave    1,000 of everything
create or replace function public.claim_emails(email_kind text, target_bar uuid, who uuid, how_many int) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
    place_limit constant int := case email_kind when 'invoice' then 60 else 5 end;
    person_limit constant int := case email_kind when 'invoice' then 100 else 10 end;
    app_limit constant int := 1000;
    by_place bigint;
    by_person bigint;
    by_all bigint;
begin
    IF email_kind NOT IN ('invoice', 'deleted') OR how_many IS NULL OR how_many < 1 THEN
        raise exception 'unknown email';
    END IF;
    -- One decision at a time (it takes a moment), so two at once can't both sneak past
    perform pg_advisory_xact_lock(hashtext('emails:everyone'));
    select coalesce(sum(e.emails) filter (where e.kind = email_kind and e.bar_id = target_bar), 0),
           coalesce(sum(e.emails) filter (where e.kind = email_kind and e.user_id = who), 0),
           coalesce(sum(e.emails), 0)
    into by_place, by_person, by_all
    from public.email_sends e where e.sent_at > now() - interval '24 hours';
    IF by_place + how_many > place_limit OR by_person + how_many > person_limit OR by_all + how_many > app_limit THEN
        return false;
    END IF;
    insert into public.email_sends (kind, bar_id, user_id, emails) values (email_kind, target_bar, who, how_many);
    return true;
end;
$$;

revoke execute on function public.claim_emails from public, anon, authenticated;
grant execute on function public.claim_emails to service_role;


-- ===== 2. Waste logs have their own allowance =====
-- To give one location more:
--     insert into public.scan_limits (bar_id, waste_daily_limit, waste_monthly_limit)
--     values ('THE-LOCATION-ID', 20, 200)
--     on conflict (bar_id) do update set waste_daily_limit = excluded.waste_daily_limit,
--         waste_monthly_limit = excluded.waste_monthly_limit;

alter table public.invoice_scans drop constraint if exists invoice_scans_kind_check;
alter table public.invoice_scans add constraint invoice_scans_kind_check check (kind in ('invoice', 'recipe', 'waste', 'typed'));     -- typed: free-scans.sql

alter table public.scan_limits add column if not exists waste_daily_limit int check (waste_daily_limit >= 0);
alter table public.scan_limits add column if not exists waste_monthly_limit int check (waste_monthly_limit >= 0);

-- Same as recipe-scanning.sql's, plus waste logs
create or replace function public.scan_counts(target_bar uuid, scan_kind text default 'invoice')
returns table (today_count int, month_count int, daily_limit int, monthly_limit int)
language sql stable security definer set search_path = ''
as $$
    select
        (select count(*)::int from public.invoice_scans s
            where s.bar_id = target_bar and s.kind = scan_kind and s.scanned_at > now() - interval '24 hours'),
        (select count(*)::int from public.invoice_scans s
            where s.bar_id = target_bar and s.kind = scan_kind and s.scanned_at >= date_trunc('month', now())),
        coalesce((select case scan_kind when 'recipe' then l.recipe_daily_limit when 'waste' then l.waste_daily_limit else l.daily_limit end
            from public.scan_limits l where l.bar_id = target_bar),
            case scan_kind when 'recipe' then 150 when 'waste' then 5 else 20 end),
        coalesce((select case scan_kind when 'recipe' then l.recipe_monthly_limit when 'waste' then l.waste_monthly_limit else l.monthly_limit end
            from public.scan_limits l where l.bar_id = target_bar),
            case scan_kind when 'recipe' then 600 when 'waste' then 60 else 300 end)
$$;

-- Same as security.sql's, plus waste logs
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
    IF scan_kind NOT IN ('invoice', 'recipe', 'waste') THEN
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

revoke execute on function public.scan_counts, public.claim_scan from public, anon, authenticated;
grant execute on function public.claim_scan to service_role;
