-- ===== prep.sql =====
-- The prep list, shared (src/data/prep.ts). Run in the Supabase SQL Editor. Safe to run more than once.
--
--     prepCounts   what's on hand and what's been made today, one row per prep recipe per day.
--                  Prep cooks are staff, so staff can write these.
--
-- This is the full list of what staff can change; it replaces the one in tonight.sql and training.sql.

create or replace function public.staff_can_write(kind text) returns boolean
language sql immutable set search_path = ''
as $$
    select kind in ('stockCounts', 'countLines', 'wasteEntries', 'eightySix', 'heard', 'trainingCards', 'prepCounts')
$$;
