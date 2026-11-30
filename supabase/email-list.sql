-- ===== email-list.sql =====
-- Who gets which emails. Run in the Supabase SQL Editor. Safe to run more than once.
--
--     weekly_wrap    the owner's Monday wrap-up (on unless they turn it off)
--     brand_offers   holiday ideas and offers from drink brands. OFF until the person
--                    says yes; brand_offers_at keeps when they did (proof of consent)
--
-- One row per person (not per place). People see and change only their own row,
-- through the two functions below. Sending waits for Agave's own email domain:
-- FIXME a scheduled server function that sends the wrap-up, with an unsubscribe link.

create table if not exists public.email_prefs (
    user_id uuid primary key references auth.users (id) on delete cascade,
    email text not null,
    weekly_wrap boolean not null default true,
    brand_offers boolean not null default false,
    brand_offers_at timestamptz,
    updated_at timestamptz not null default now()
);

alter table public.email_prefs enable row level security;
revoke all on public.email_prefs from anon, authenticated;
-- (no policies: only the functions below and the server touch it)

-- My choices (defaults if I've never set them)
create or replace function public.my_email_prefs()
returns table (weekly_wrap boolean, brand_offers boolean)
language sql stable security definer set search_path = ''
as $$
    select coalesce(p.weekly_wrap, true), coalesce(p.brand_offers, false)
    from (select auth.uid() as id) me
    left join public.email_prefs p on p.user_id = me.id
    where me.id is not null
$$;

-- Save my choices (the email comes from my sign-in, never from the app)
create or replace function public.set_email_prefs(weekly boolean, brands boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    my_email text := (select email from auth.users where id = auth.uid());
begin
    IF auth.uid() is null or my_email is null THEN
        raise exception 'Sign in first';
    END IF;
    insert into public.email_prefs (user_id, email, weekly_wrap, brand_offers, brand_offers_at, updated_at)
    values (auth.uid(), my_email, weekly, brands, case when brands then now() end, now())
    on conflict (user_id) do update set
        email = excluded.email,
        weekly_wrap = excluded.weekly_wrap,
        brand_offers = excluded.brand_offers,
        brand_offers_at = case
            when excluded.brand_offers and not public.email_prefs.brand_offers then now()
            when excluded.brand_offers then public.email_prefs.brand_offers_at
        end,
        updated_at = now();
end;
$$;

revoke execute on function public.my_email_prefs, public.set_email_prefs from public, anon;
grant execute on function public.my_email_prefs, public.set_email_prefs to authenticated;
