-- ===== nickname.sql =====
-- An optional nickname, shown instead of the name everywhere the team sees it
-- ("Added by Jess"). The Team page shows both: Jess (Jessica Moreno).
--
--     ONE PER PERSON    the same nickname in every location they're in
--     JOINING A PLACE   it comes along, like the name does
--     PRICE ALERTS      say the nickname too
--
-- Run after price-alerts.sql. Safe to run again.

alter table public.members add column if not exists nickname text not null default '';

-- Set my nickname everywhere I'm a member (blank = go by my name)
create or replace function public.set_my_nickname(new_nickname text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
    IF auth.uid() IS NULL THEN
        raise exception 'Sign in first';
    END IF;
    IF length(trim(coalesce(new_nickname, ''))) > 30 THEN
        raise exception 'Keep your nickname under 30 characters';
    END IF;
    update public.members set nickname = trim(coalesce(new_nickname, '')) where user_id = auth.uid();
end;
$$;

-- Joining a place: bring my nickname along (it's kept on the account)
create or replace function public.fill_member_nickname() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    new.nickname := coalesce((select left(trim(raw_user_meta_data ->> 'nickname'), 30) from auth.users where id = new.user_id), '');
    return new;
end;
$$;

drop trigger if exists fill_member_nickname on public.members;
create trigger fill_member_nickname before insert on public.members
    for each row execute function public.fill_member_nickname();

-- A price alert says who by their nickname, if they have one
create or replace function public.alert_by_nickname() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    new.by_name := coalesce((select nullif(nickname, '') from public.members where bar_id = new.bar_id and user_id = new.by_user), new.by_name);
    return new;
end;
$$;

drop trigger if exists alert_by_nickname on public.alerts;
create trigger alert_by_nickname before insert on public.alerts
    for each row execute function public.alert_by_nickname();

-- Anyone who already typed a nickname in the app before this was run
update public.members m set nickname = left(trim(u.raw_user_meta_data ->> 'nickname'), 30)
from auth.users u
where u.id = m.user_id and m.nickname = '' and coalesce(trim(u.raw_user_meta_data ->> 'nickname'), '') <> '';

revoke execute on function public.set_my_nickname, public.fill_member_nickname, public.alert_by_nickname from public, anon;
revoke execute on function public.fill_member_nickname, public.alert_by_nickname from authenticated;
grant execute on function public.set_my_nickname to authenticated;
