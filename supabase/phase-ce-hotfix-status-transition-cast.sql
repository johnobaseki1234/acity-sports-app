-- ============================================================
-- HOTFIX — phase-cd's enforce_match_status_transition() is broken in prod
-- Run in: Supabase Dashboard -> SQL Editor, IMMEDIATELY
-- ============================================================
-- Live error, reported from the scorer console: clicking "Start Match"
-- (a scheduled -> live transition) fails with:
--
--   operator does not exist: match_status = text
--
-- `matches.status` is the custom enum type `match_status`. The trigger
-- compares it against `v_allowed`, declared as `text[]` — Postgres has no
-- `match_status = text` equality operator for `= ANY(text[])`, so EVERY
-- status transition on the whole platform is currently failing this trigger,
-- not just Start Match: postpone, cancel, finish, reopen, forfeit — all of
-- it. This is a full outage of match lifecycle actions until fixed.
--
-- Fix: cast both sides to text before comparing, which is what should have
-- shipped originally.
-- ============================================================

create or replace function public.enforce_match_status_transition()
returns trigger
language plpgsql
as $$
declare
  v_allowed text[];
begin
  if new.status = old.status then
    return new;
  end if;

  v_allowed := case old.status::text
    when 'scheduled' then array['live', 'postponed', 'cancelled']
    when 'live'      then array['halftime', 'finished', 'postponed', 'cancelled']
    when 'halftime'  then array['live', 'finished', 'cancelled']
    when 'postponed' then array['scheduled', 'live', 'cancelled', 'finished']
    when 'cancelled' then array['scheduled', 'postponed', 'finished']
    when 'finished'  then array['live']
    else array[]::text[]
  end;

  if not (new.status::text = any(v_allowed)) then
    raise exception 'Invalid match status transition: % → %', old.status, new.status;
  end if;

  return new;
end;
$$;

-- Verify: this should now succeed with no error (a genuine no-op update,
-- since new.status = old.status short-circuits before the cast logic runs).
do $$
declare
  v_id uuid;
begin
  select id into v_id from public.matches limit 1;
  if v_id is not null then
    update public.matches set status = status where id = v_id;
  end if;
end $$;

select 'phase-ce hotfix applied' as status;
