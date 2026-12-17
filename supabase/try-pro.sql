-- ===== try-pro.sql =====
-- A new location starts on Free. Its 30 days of Pro start when the owner taps "Try Pro",
-- not by themselves on the day it's made.
--
--     NEW LOCATION       status 'free', no end date
--     start_pro_trial    owners only, once per location: 'free' -> 'trialing' for trial_days()
--                        IF it has already tried, paid or cancelled -> refused
--     ALREADY ON TRIAL   left alone: those locations keep the days they have
--
-- Run after billing.sql (and place-delete.sql). Safe to run again. IF you run billing.sql again,
-- run this one after it: that file has the older start_trial, which starts the trial by itself.

alter table public.bar_plans drop constraint if exists bar_plans_status_check;
alter table public.bar_plans add constraint bar_plans_status_check
    check (status in ('free', 'trialing', 'active', 'past_due', 'canceled'));
alter table public.bar_plans alter column status set default 'free';

-- Runs for every new location (the trigger in billing.sql calls it)
create or replace function public.start_trial() returns trigger
language plpgsql security definer set search_path = ''
as $$
BEGIN
    INSERT INTO public.bar_plans (bar_id, status)
    VALUES (new.id, 'free')
    ON CONFLICT (bar_id) DO NOTHING;
    RETURN new;
END;
$$;

-- "Try Pro": two taps at once start one trial, because only a 'free' plan can change
create or replace function public.start_pro_trial(target uuid) returns void
language plpgsql security definer set search_path = ''
as $$
BEGIN
    IF public.my_role(target) IS DISTINCT FROM 'owner' THEN
        raise exception 'Only the owner can turn on Pro.';
    END IF;
    UPDATE public.bar_plans
    SET status = 'trialing', trial_ends_at = now() + make_interval(days => public.trial_days()), updated_at = now()
    WHERE bar_id = target AND status = 'free';
    IF NOT FOUND THEN
        raise exception 'This location already used its free trial.';
    END IF;
END;
$$;

revoke execute on function public.start_trial, public.start_pro_trial from public, anon, authenticated;
grant execute on function public.start_pro_trial to authenticated;
