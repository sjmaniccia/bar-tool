-- ===== ai-consent.sql =====
-- Who has allowed AI scanning. Run in the Supabase SQL Editor. Safe to run more than once.
-- Agave's scanners send photos and typed recipes to Anthropic (the company that makes Claude),
-- so each person is asked first.
--
--     ai_scan_ok_at   when they tapped Allow. Empty = not allowed, or turned off in Settings
--
-- One row per person (not per place). People see and set only their own row.
-- The scanning functions read it before anything is sent (functions/_shared/scan-server.ts).

create table if not exists public.ai_consent (
    user_id uuid primary key references auth.users (id) on delete cascade,
    ai_scan_ok_at timestamptz
);

alter table public.ai_consent enable row level security;
revoke all on public.ai_consent from anon, authenticated;
grant select, insert, update on public.ai_consent to authenticated;
grant select on public.ai_consent to service_role;      -- the scanning functions check it

drop policy if exists "see my own AI choice" on public.ai_consent;
create policy "see my own AI choice" on public.ai_consent
    for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "make my own AI choice" on public.ai_consent;
create policy "make my own AI choice" on public.ai_consent
    for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "change my own AI choice" on public.ai_consent;
create policy "change my own AI choice" on public.ai_consent
    for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
