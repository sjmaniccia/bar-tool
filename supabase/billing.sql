-- ===== billing.sql =====
-- Free and Pro (Agave Pro: $29.99 a month, or $24.99 a month paid yearly). Run once in the Supabase
-- SQL Editor, after schema.sql. Safe to run again.
--
-- The idea:
--     PLAN      one row per place: is it on a trial, paying, behind on a payment, or free
--     TRIAL     every new place gets 30 days of Pro, no card needed; places that already
--               exist when this file is first run get 30 days from then (a launch gift)
--     PRO?      paying (or a payment being retried), or still inside the trial
--     WHO       Stripe tells the stripe-webhook function about payments, and only that
--               function (the service role) changes plans. The app can only READ its own
--               place's plan, through my_plan(). Stripe ids never reach the app.
--     FREE      when a trial ends or a subscription is cancelled, nothing is deleted:
--               the Pro screens just lock again (see src/data/plans.ts for the list)

create table if not exists public.bar_plans (
    bar_id uuid primary key references public.bars (id) on delete cascade,
    status text not null default 'trialing'
        check (status in ('trialing', 'active', 'past_due', 'canceled')),
    trial_ends_at timestamptz,
    period_end timestamptz,                    -- when a paid month or year renews (or ends)
    billing_interval text check (billing_interval in ('month', 'year')),
    cancel_at_period_end boolean not null default false,
    stripe_customer_id text,
    stripe_subscription_id text,
    updated_at timestamptz not null default now()
);

-- Nobody reads or writes the table directly: only the functions below, and the webhook
alter table public.bar_plans enable row level security;
revoke all on public.bar_plans from anon, authenticated;

-- How long a new place's trial lasts
create or replace function public.trial_days() returns int
language sql immutable set search_path = ''
as $$ select 30 $$;

-- Is this plan Pro right now?
create or replace function public.plan_is_pro(p public.bar_plans) returns boolean
language sql stable set search_path = ''
as $$
    select p.status in ('active', 'past_due')
        or (p.status = 'trialing' and p.trial_ends_at > now())
$$;


-- ===== Every new place starts a trial =====

create or replace function public.start_trial() returns trigger
language plpgsql security definer set search_path = ''
as $$
BEGIN
    INSERT INTO public.bar_plans (bar_id, status, trial_ends_at)
    VALUES (new.id, 'trialing', now() + make_interval(days => public.trial_days()))
    ON CONFLICT (bar_id) DO NOTHING;
    RETURN new;
END;
$$;

drop trigger if exists start_trial on public.bars;
create trigger start_trial after insert on public.bars
    for each row execute function public.start_trial();

-- Places made before this file: 30 days from now
insert into public.bar_plans (bar_id, status, trial_ends_at)
select id, 'trialing', now() + make_interval(days => public.trial_days()) from public.bars
on conflict (bar_id) do nothing;


-- ===== What the app can ask =====

-- My place's plan (any member can see it; only owners can change it, through Stripe)
create or replace function public.my_plan(target uuid)
returns table (status text, is_pro boolean, trial_ends_at timestamptz, period_end timestamptz,
               billing_interval text, cancel_at_period_end boolean, has_billing boolean)
language sql stable security definer set search_path = ''
as $$
    select p.status, public.plan_is_pro(p), p.trial_ends_at, p.period_end,
           p.billing_interval, p.cancel_at_period_end, p.stripe_customer_id is not null
    from public.bar_plans p
    where p.bar_id = target and public.my_role(target) is not null
$$;

-- For server functions (scanning, sales): is this place Pro? (no plan row = not yet set up = Pro,
-- so nothing breaks before this file has been run everywhere)
create or replace function public.bar_is_pro(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
    select coalesce((select public.plan_is_pro(p) from public.bar_plans p where p.bar_id = target), true)
$$;


-- ===== Permissions =====

revoke execute on function public.my_plan, public.bar_is_pro, public.start_trial, public.plan_is_pro, public.trial_days from public, anon;
grant execute on function public.my_plan to authenticated;
grant execute on function public.bar_is_pro to service_role;
grant all on public.bar_plans to service_role;
