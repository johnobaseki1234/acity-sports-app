-- Phase CD — match status state machine (audit H2)
--
-- The `matches.status` column accepted any string transition: scheduled could
-- jump straight to finished (skipping live), a finished match could be
-- silently reverted outside the audited reopenMatch() path, etc. This adds a
-- BEFORE UPDATE trigger enforcing the transitions the app actually performs
-- (scorer engine start/half/finish, bulkSetMatchStatus postpone/cancel,
-- reopenMatch's finished→live correction, recordForfeit's cancelled/
-- postponed→finished award) and rejects everything else.
--
-- halftime→cancelled is included because MatchForm's "Cancel Match" button is
-- reachable from scheduled/live/halftime alike (a match abandoned at the
-- break still needs a path to cancelled).
--
-- Deliberately permissive within each status's legitimate next-states rather
-- than a strict linear chain — postponed/cancelled/scheduled interlink freely
-- (that's exactly what bulkSetMatchStatus already does) and finished→live
-- stays open because reopenMatch is the audited, admin-gated door back in;
-- this trigger blocks nonsensical jumps, not who's allowed to make a valid one
-- (that's still RLS's job via can_score_match/can_amend_match).
--
-- Apply via the Supabase SQL Editor (direct Postgres access is blocked).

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

  v_allowed := case old.status
    when 'scheduled' then array['live', 'postponed', 'cancelled']
    when 'live'      then array['halftime', 'finished', 'postponed', 'cancelled']
    when 'halftime'  then array['live', 'finished', 'cancelled']
    when 'postponed' then array['scheduled', 'live', 'cancelled', 'finished']
    when 'cancelled' then array['scheduled', 'postponed', 'finished']
    when 'finished'  then array['live']
    else array[]::text[]
  end;

  if not (new.status = any(v_allowed)) then
    raise exception 'Invalid match status transition: % → %', old.status, new.status;
  end if;

  return new;
end;
$$;

drop trigger if exists match_status_transition_guard on public.matches;
create trigger match_status_transition_guard
  before update of status on public.matches
  for each row
  execute function public.enforce_match_status_transition();
