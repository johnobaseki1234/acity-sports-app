-- Phase CC — server-side enforcement of the basketball lineup lock (audit H12)
--
-- coach_save_lineup() (phase-u) only ever checked that the match belongs to
-- the calling team. The 15-minute pre-tipoff freeze and the "can't touch a
-- live/finished match" rule were both enforced in CoachLineupBuilder.tsx
-- React state only — a coach calling the RPC directly (or via a replayed
-- request) bypassed both. This adds the same checks inside the SECURITY
-- DEFINER function, where they can't be skipped by any caller.
--
-- Apply via the Supabase SQL Editor (direct Postgres access is blocked).

create or replace function public.coach_save_lineup(
  p_token uuid,
  p_match_id uuid,
  p_entries jsonb,
  p_submit boolean
)
returns void
language plpgsql security definer
as $$
declare
  v_team_id uuid := public.coach_team_id(p_token);
  v_submitted timestamptz;
  v_status text;
  v_scheduled_at timestamptz;
  v_sport_slug text;
begin
  if v_team_id is null then
    raise exception 'Invalid or expired coach link';
  end if;

  select m.status, m.scheduled_at, s.slug
    into v_status, v_scheduled_at, v_sport_slug
  from public.matches m
  join public.seasons se on se.id = m.season_id
  join public.sports s on s.id = se.sport_id
  where m.id = p_match_id and (m.home_team_id = v_team_id or m.away_team_id = v_team_id);

  if v_status is null then
    raise exception 'Match does not belong to this team';
  end if;

  if v_status <> 'scheduled' then
    raise exception 'Lineups can only be set on a scheduled match — this match is %', v_status;
  end if;

  -- Mirrors BASKETBALL_LOCK_MS in CoachLineupBuilder.tsx: basketball starting
  -- fives freeze 15 minutes before tipoff. Football has no equivalent freeze.
  if v_sport_slug = 'basketball' and v_scheduled_at is not null and now() >= (v_scheduled_at - interval '15 minutes') then
    raise exception 'Lineup is locked — the starting five froze 15 minutes before tip-off';
  end if;

  if p_submit then
    v_submitted := now();
  else
    select submitted_at into v_submitted
    from public.match_lineups
    where match_id = p_match_id and team_id = v_team_id and submitted_at is not null
    limit 1;
  end if;

  delete from public.match_lineups where match_id = p_match_id and team_id = v_team_id;

  insert into public.match_lineups
    (match_id, team_id, player_id, slot_id, position_in_formation, jersey_number, x, y, is_starter, submitted_at)
  select
    p_match_id,
    v_team_id,
    (e->>'player_id')::uuid,
    e->>'slot_id',
    e->>'position_in_formation',
    (e->>'jersey_number')::int,
    (e->>'x')::int,
    (e->>'y')::int,
    true,
    v_submitted
  from jsonb_array_elements(p_entries) e;
end;
$$;

grant execute on function public.coach_save_lineup(uuid, uuid, jsonb, boolean) to anon, authenticated;
