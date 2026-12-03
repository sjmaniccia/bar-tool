-- ===== price-alerts.sql =====
-- Managers can change menu prices (Agave doesn't change them on the POS, so the menu is
-- the record), and the GM and owners hear about it right away:
--
--     a manager changes a menu price
--         -> an alert row here (this trigger: the app can't skip it or fake it)
--         -> push-alerts (edge function) texts the phones of the owners and GM: a push notification
--         -> it also shows on their Home in Agave, push or no push
--
-- Owners and the GM changing a price themselves don't make alerts; neither do new recipes.
--
--     alerts        one row per change: what, from, to, who, when; pushed_at once it's been sent
--     push_tokens   each phone that said yes to notifications (one person can have several)
--
-- Run after gm.sql. Safe to run again.


-- ===== Alerts =====

create table if not exists public.alerts (
    id uuid primary key default gen_random_uuid(),
    bar_id uuid not null references public.bars (id) on delete cascade,
    kind text not null default 'price',
    recipe_id text not null,
    recipe_name text not null default '',
    old_price numeric,
    new_price numeric,
    by_user uuid references auth.users (id) on delete set null,
    by_name text not null default '',
    created_at timestamptz not null default now(),
    pushed_at timestamptz
);
create index if not exists alerts_bar_recent on public.alerts (bar_id, created_at desc);

-- Owners and the GM read their location's alerts; nobody writes them but the trigger below
alter table public.alerts enable row level security;
revoke all on public.alerts from anon, authenticated;
grant select on public.alerts to authenticated;
drop policy if exists "owners and GM see alerts" on public.alerts;
create policy "owners and GM see alerts" on public.alerts
    for select to authenticated using (public.can_run(bar_id));

-- A manager changed a menu price -> one alert
create or replace function public.alert_price_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
    who_name text;
begin
    IF new.kind <> 'recipes' OR tg_op <> 'UPDATE' OR coalesce(new.deleted, false)
       OR (new.data -> 'menuPrice') IS NOT DISTINCT FROM (old.data -> 'menuPrice')
       OR public.my_role(new.bar_id) IS DISTINCT FROM 'manager' OR public.i_am_gm(new.bar_id)
       OR public.is_recipes_only(new.bar_id) THEN
        return new;
    END IF;
    select coalesce(nullif(display_name, ''), split_part(email, '@', 1)) into who_name
    from public.members where bar_id = new.bar_id and user_id = auth.uid();
    insert into public.alerts (bar_id, kind, recipe_id, recipe_name, old_price, new_price, by_user, by_name)
    values (new.bar_id, 'price', new.id, coalesce(new.data ->> 'name', ''),
            nullif(old.data ->> 'menuPrice', '')::numeric, nullif(new.data ->> 'menuPrice', '')::numeric,
            auth.uid(), coalesce(who_name, 'A manager'));
    return new;
end;
$$;

drop trigger if exists alert_price_change on public.records;
create trigger alert_price_change after update on public.records
    for each row execute function public.alert_price_change();


-- ===== Phones that get notifications =====

create table if not exists public.push_tokens (
    token text primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    platform text not null default 'ios' check (platform in ('ios')),
    updated_at timestamptz not null default now()
);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- This phone said yes: remember it for me (a phone that changes hands moves to its new owner)
create or replace function public.save_push_token(new_token text, new_platform text default 'ios') returns void
language plpgsql security definer set search_path = ''
as $$
begin
    IF auth.uid() IS NULL THEN
        raise exception 'Sign in first';
    END IF;
    IF length(coalesce(new_token, '')) NOT BETWEEN 20 AND 400 THEN
        raise exception 'That isn''t a notification token';
    END IF;
    insert into public.push_tokens (token, user_id, platform, updated_at) values (new_token, auth.uid(), new_platform, now())
    on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

-- Signing out, or turning notifications off: forget this phone
create or replace function public.forget_push_token(old_token text) returns void
language sql security definer set search_path = ''
as $$
    delete from public.push_tokens where token = old_token and user_id = auth.uid()
$$;

revoke execute on function public.alert_price_change, public.save_push_token, public.forget_push_token from public, anon;
revoke execute on function public.alert_price_change from authenticated;
grant execute on function public.save_push_token, public.forget_push_token to authenticated;
