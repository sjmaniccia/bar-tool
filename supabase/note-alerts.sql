-- ===== note-alerts.sql =====
-- A manager posts a note for tonight, and everyone else there who turned notifications on
-- gets one on their iPhone: "Dana posted a note for tonight" (push-alerts sends it).
--
--     note_pushes           which notes were already sent, so nobody's phone buzzes twice
--     claim_tonight_notes   the notes to send now, marked as sent in the same step
--                           (only the server can call it)
--     push_tokens.language  each phone's language, so it's in English or Spanish
--
-- Run after price-alerts.sql. Safe to run again.

create table if not exists public.note_pushes (
    bar_id uuid not null references public.bars (id) on delete cascade,
    note_id text not null,
    pushed_at timestamptz not null default now(),
    primary key (bar_id, note_id)
);

-- Nobody in the app reads or writes it: only the server
alter table public.note_pushes enable row level security;
revoke all on public.note_pushes from anon, authenticated;

-- The notes nobody's been told about yet
--     only ones saved in the last hour, for a recent day: an old note that syncs late stays quiet
--     two phones asking at once: each note goes to only one of them
create or replace function public.claim_tonight_notes(target uuid) returns table (note_id text, posted_by text)
language sql security definer set search_path = ''
as $$
    with claimed as (
        insert into public.note_pushes (bar_id, note_id)
        select r.bar_id, r.id from public.records r
        where r.bar_id = target and r.kind = 'preshiftNotes' and not r.deleted
          and r.updated_at > now() - interval '1 hour'
          and r.data ->> 'day' >= (now() - interval '36 hours')::date::text
        on conflict do nothing
        returning note_pushes.note_id
    )
    select c.note_id, r.data ->> 'createdBy'
    from claimed c
    join public.records r on r.bar_id = target and r.kind = 'preshiftNotes' and r.id = c.note_id
$$;

-- Each phone's language
alter table public.push_tokens add column if not exists language text not null default 'en';

create or replace function public.set_push_language(my_token text, new_language text) returns void
language sql security definer set search_path = ''
as $$
    update public.push_tokens set language = case when new_language = 'es' then 'es' else 'en' end
    where token = my_token and user_id = auth.uid()
$$;

revoke execute on function public.claim_tonight_notes, public.set_push_language from public, anon, authenticated;
grant execute on function public.claim_tonight_notes to service_role;
grant execute on function public.set_push_language to authenticated;
