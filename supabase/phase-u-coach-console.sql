-- Phase U: Coach console (link-only access, no login)
--
-- Deliberate tradeoff, confirmed with the user: a per-team secret token in
-- the URL instead of a real login. Anyone holding the link can manage that
-- team's roster and lineups until the token is rotated. Every write goes
-- through a SECURITY DEFINER function that re-validates the token against
-- teams.coach_access_token itself — RLS on players/match_lineups is
-- untouched, so this adds no new anon write surface on those tables directly.

alter table public.teams
  add column if not exists coach_access_token uuid unique default gen_random_uuid();

-- Resolves a token to its team id, or null if the token is invalid/rotated.
create or replace function public.coach_team_id(p_token uuid)
returns uuid
language sql stable security definer
as $$
  select id from public.teams where coach_access_token = p_token;
$$;

create or replace function public.coach_get_team(p_token uuid)
returns table(id uuid, name text, short_name text, logo_url text, primary_color text)
language sql stable security definer
as $$
  select id, name, short_name, logo_url, primary_color
  from public.teams
  where coach_access_token = p_token;
$$;

create or replace function public.coach_list_roster(p_token uuid)
returns setof public.players
language sql stable security definer
as $$
  select p.*
  from public.players p
  where p.team_id = public.coach_team_id(p_token)
  order by p.jersey_number;
$$;

-- p_player_id null => insert a new player; non-null => update an existing
-- one, but only if it already belongs to this token's team (prevents a
-- coach editing another team's player by guessing an id).
create or replace function public.coach_upsert_player(
  p_token uuid,
  p_player_id uuid,
  p_name text,
  p_jersey_number int,
  p_position text,
  p_secondary_position text,
  p_photo_url text
)
returns public.players
language plpgsql security definer
as $$
declare
  v_team_id uuid := public.coach_team_id(p_token);
  v_row public.players;
begin
  if v_team_id is null then
    raise exception 'Invalid or expired coach link';
  end if;

  if p_player_id is null then
    insert into public.players (team_id, name, jersey_number, position, secondary_position, photo_url, status)
    values (v_team_id, p_name, p_jersey_number, p_position, p_secondary_position, p_photo_url, 'active')
    returning * into v_row;
  else
    update public.players
    set name = p_name,
        jersey_number = p_jersey_number,
        position = p_position,
        secondary_position = p_secondary_position,
        photo_url = coalesce(p_photo_url, photo_url)
    where id = p_player_id and team_id = v_team_id
    returning * into v_row;

    if not found then
      raise exception 'Player not found on this team';
    end if;
  end if;

  return v_row;
end;
$$;

-- Retire rather than hard-delete, so past stats/box scores stay intact.
create or replace function public.coach_retire_player(p_token uuid, p_player_id uuid)
returns void
language plpgsql security definer
as $$
declare
  v_team_id uuid := public.coach_team_id(p_token);
begin
  if v_team_id is null then
    raise exception 'Invalid or expired coach link';
  end if;

  update public.players
  set status = 'retired', is_active = false
  where id = p_player_id and team_id = v_team_id;
end;
$$;

create or replace function public.coach_list_upcoming_matches(p_token uuid)
returns setof public.matches
language sql stable security definer
as $$
  select m.*
  from public.matches m
  where (m.home_team_id = public.coach_team_id(p_token) or m.away_team_id = public.coach_team_id(p_token))
    and m.status in ('scheduled', 'live', 'halftime')
  order by m.scheduled_at;
$$;

create or replace function public.coach_get_lineup(p_token uuid, p_match_id uuid)
returns setof public.match_lineups
language sql stable security definer
as $$
  select *
  from public.match_lineups
  where match_id = p_match_id and team_id = public.coach_team_id(p_token);
$$;

-- Replace-all write, mirroring the admin LineupBuilder's own save logic
-- (clear this team's rows for the match, then re-insert). p_entries is a
-- JSON array of {player_id, slot_id, position_in_formation, jersey_number, x, y}.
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
begin
  if v_team_id is null then
    raise exception 'Invalid or expired coach link';
  end if;

  if not exists (
    select 1 from public.matches
    where id = p_match_id and (home_team_id = v_team_id or away_team_id = v_team_id)
  ) then
    raise exception 'Match does not belong to this team';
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

grant execute on function public.coach_team_id(uuid) to anon, authenticated;
grant execute on function public.coach_get_team(uuid) to anon, authenticated;
grant execute on function public.coach_list_roster(uuid) to anon, authenticated;
grant execute on function public.coach_upsert_player(uuid, uuid, text, int, text, text, text) to anon, authenticated;
grant execute on function public.coach_retire_player(uuid, uuid) to anon, authenticated;
grant execute on function public.coach_list_upcoming_matches(uuid) to anon, authenticated;
grant execute on function public.coach_get_lineup(uuid, uuid) to anon, authenticated;
grant execute on function public.coach_save_lineup(uuid, uuid, jsonb, boolean) to anon, authenticated;
