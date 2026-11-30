-- ===== schedule.sql =====
-- 7shifts scheduling (see SETUP-7SHIFTS.md). Run in the Supabase SQL Editor. Safe to run more than once.
--
-- An admin makes an access token in 7shifts (Company Settings → Developer Tools) and pastes it
-- into Agave once. It's kept here: Row Level Security on, no policies, so only the server
-- function can read it. The app learns "connected or not" through schedule_status(),
-- which never returns the token.
--
-- FIXME: encrypt access_token with Supabase Vault for extra protection (same as the POS keys).

create table if not exists public.schedule_connections (
    bar_id uuid not null references public.bars (id) on delete cascade,
    provider text not null check (provider in ('7shifts')),
    access_token text not null,
    company_id bigint not null,
    location_id bigint not null,
    location_name text not null default '',
    time_zone text not null default 'America/New_York',
    connected_by uuid references auth.users (id) on delete set null,
    connected_at timestamptz not null default now(),
    last_error text,
    primary key (bar_id, provider)
);

alter table public.schedule_connections enable row level security;
-- (no policies on purpose: nobody can read or write it from the app)
revoke all on public.schedule_connections from anon, authenticated;

create or replace function public.schedule_status(target_bar uuid)
returns table (provider text, location_name text, connected_at timestamptz, last_error text)
language sql stable security definer set search_path = ''
as $$
    select provider, location_name, connected_at, last_error
    from public.schedule_connections
    where bar_id = target_bar and public.my_role(target_bar) is not null
$$;

revoke execute on function public.schedule_status from public, anon;
grant execute on function public.schedule_status to authenticated;
