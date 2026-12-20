-- ===== invites.sql =====
-- Invited people get in, even when two locations share a name or one was deleted.
-- Run in the Supabase SQL Editor, after security.sql. Safe to run again.
--
--     1. LINKS    a link now also says whether the person asking is ALREADY IN that exact
--                 location. Before, the app could only compare names, so someone at one
--                 "The Rooftop" could never join a different "The Rooftop".
--                 It only ever tells people about themselves, and nothing before they sign in.
--                 A link to a deleted location doesn't work until the location is restored.
--     2. EMAILS   one email invite to a deleted location used to stop ALL of that person's
--                 invites. Now that one waits (in case the location is restored) and the rest go through.
--
-- Nobody gets in anywhere they weren't invited: who can join hasn't changed.


-- ===== 1. What a link is for (replaces recipes-only.sql's) =====
--     already_in    the location's id IF the person asking is in it, ELSE null
--     (a different list of answers means the old one has to be dropped first)

drop function if exists public.peek_invite_link(text);
create function public.peek_invite_link(link_code text)
returns table (bar_name text, role text, recipe_book boolean, already_in uuid)
language sql stable security definer set search_path = ''
as $$
    select b.name, l.role, public.is_recipes_only(b.id),
        (select m.bar_id from public.members m where m.bar_id = b.id and m.user_id = auth.uid())
    from public.invite_links l join public.bars b on b.id = l.bar_id
    where l.code = link_code and not l.revoked and l.expires_at > now() and l.uses < l.max_uses
      and b.deleted_at is null
$$;

revoke execute on function public.peek_invite_link from public, anon, authenticated;
grant execute on function public.peek_invite_link to anon, authenticated;


-- ===== 2. Join every location that invited my email (replaces schema.sql's) =====
--     Only for confirmed emails, or anyone could sign up as someone else's address
--     FOR EACH invite to this email:
--         IF its location is deleted -> leave the invite waiting
--         ELSE join, and the invite is used up
--     Returns how many I joined

create or replace function public.accept_invites() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
    my_email text;
    joined integer;
begin
    select lower(email) into my_email from auth.users
        where id = auth.uid() and email_confirmed_at is not null;
    IF my_email is null THEN
        return 0;
    END IF;
    insert into public.members (bar_id, user_id, email, role)
        select i.bar_id, auth.uid(), my_email, i.role
        from public.invites i join public.bars b on b.id = i.bar_id
        where i.email = my_email and b.deleted_at is null
        on conflict (bar_id, user_id) do nothing;
    get diagnostics joined = row_count;
    delete from public.invites i using public.bars b
        where b.id = i.bar_id and i.email = my_email and b.deleted_at is null;
    return joined;
end;
$$;

revoke execute on function public.accept_invites from public, anon;
grant execute on function public.accept_invites to authenticated;
