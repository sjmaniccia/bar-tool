-- ===== toast.sql =====
-- Toast sales (see SETUP-TOAST.md). Run in the Supabase SQL Editor after pos.sql.
-- Safe to run more than once.
--
-- Toast has no "approve Agave" page like Square. The owner makes read-only keys in
-- Toast Web (Standard API access: orders:read and menus:read, nothing else) and
-- pastes them into Agave once. They're kept here, in the same locked table as Square's:
-- Row Level Security on, no policies, so only the server function can read them.
--
--     client_id, client_secret   the keys from Toast Web
--     api_host                   which Toast server (https://ws-api.toasttab.com)
--     merchant_id                the Toast location's ID (its GUID)
--     access_token, expires_at   the day-long login the function gets with the keys
--
-- FIXME: encrypt client_secret with Supabase Vault for extra protection (same as Square's tokens).

alter table public.pos_connections add column if not exists client_id text;
alter table public.pos_connections add column if not exists client_secret text;
alter table public.pos_connections add column if not exists api_host text;
