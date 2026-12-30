-- ===== free-scans.sql =====
-- Free locations scan 30 recipe pages a month. Agave Pro (the 30-day trial too) keeps 150 a day,
-- 600 a month. Run in the Supabase SQL Editor, after server-limits.sql and try-pro.sql, and BEFORE
-- deploying scan-recipes. Safe to run more than once.
--
--     RECIPE PAGES     photos. FREE: 30 a month, all in one day if they like. PRO: 150 a day, 600 a month
--     TYPED RECIPES    their own allowance now, 150 a day and 600 a month on every plan: typed recipes,
--                      "Make a grid", and small edits put in English. Before, they used up recipe pages,
--                      so someone using Agave in Spanish could have run out just by editing
--     INVOICES, WASTE  the same as before (Agave Pro only, checked by the scanning functions)
--
-- A location with its own row in scan_limits keeps those numbers on any plan (its recipe numbers
-- count for typed recipes too).

alter table public.invoice_scans drop constraint if exists invoice_scans_kind_check;
alter table public.invoice_scans add constraint invoice_scans_kind_check check (kind in ('invoice', 'recipe', 'waste', 'typed'));

-- Same as server-limits.sql's, plus typed recipes, and fewer recipe pages on Free
create or replace function public.scan_counts(target_bar uuid, scan_kind text default 'invoice')
returns table (today_count int, month_count int, daily_limit int, monthly_limit int)
language sql stable security definer set search_path = ''
as $$
    select
        (select count(*)::int from public.invoice_scans s
            where s.bar_id = target_bar and s.kind = scan_kind and s.scanned_at > now() - interval '24 hours'),
        (select count(*)::int from public.invoice_scans s
            where s.bar_id = target_bar and s.kind = scan_kind and s.scanned_at >= date_trunc('month', now())),
        coalesce((select case when scan_kind in ('recipe', 'typed') then l.recipe_daily_limit when scan_kind = 'waste' then l.waste_daily_limit else l.daily_limit end
            from public.scan_limits l where l.bar_id = target_bar),
            case scan_kind when 'recipe' then case when public.bar_is_pro(target_bar) then 150 else 30 end
                when 'typed' then 150 when 'waste' then 5 else 20 end),
        coalesce((select case when scan_kind in ('recipe', 'typed') then l.recipe_monthly_limit when scan_kind = 'waste' then l.waste_monthly_limit else l.monthly_limit end
            from public.scan_limits l where l.bar_id = target_bar),
            case scan_kind when 'recipe' then case when public.bar_is_pro(target_bar) then 600 else 30 end
                when 'typed' then 600 when 'waste' then 60 else 300 end)
$$;

-- Same as server-limits.sql's, plus typed recipes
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
    IF scan_kind NOT IN ('invoice', 'recipe', 'waste', 'typed') THEN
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
