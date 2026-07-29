-- ============================================================
-- FENRIX: Phase BH — AFA (Ashesi) engine capabilities
--   1. New competition_kind values: 'fa_cup', 'champions_league'
--   2. Group-stage support (2 groups of 3, single round-robin)
--   3. Two-legged aggregate knockout ties (Champions League semifinals)
-- Run in the Supabase SQL Editor (direct Postgres is unreachable from the
-- workstation — see the DB-access-blocked note). Idempotent.
-- ============================================================
-- Ashesi's AFA needs two things the engine has never had. Everything else in
-- its lifecycle reuses what already exists: the double round-robin generator
-- (League) and the single-elimination tournament_nodes tree (FA Cup knockout,
-- CL final, league qualifier play-offs).
--
-- Deliberately NOT touched: the basketball best-of-N playoff_series engine.
-- A two-legged tie is a THIRD pattern — it is not a best-of-N series (no
-- "first to N wins"; both legs are always played and the scores are summed)
-- and not a single-match node. It gets its own columns rather than being
-- forced into either existing model.

begin;

-- ── 1. Competition kinds ────────────────────────────────────
-- The AFA runs FA Cup → League → Champions League. 'cup' already exists but
-- carries ACPL's Agha-Cup semantics (top-4 single-elim off a parent league);
-- the AFA's cup is a group-stage competition and its CL is a separate
-- knockout, so both get their own kind rather than overloading 'cup'.
alter table public.seasons drop constraint if exists seasons_competition_kind_check;
alter table public.seasons
  add constraint seasons_competition_kind_check
  check (competition_kind in ('league', 'cup', 'super_cup', 'fa_cup', 'champions_league'));

-- ── 2. Group stage ──────────────────────────────────────────
-- A group is just a label on a team's registration in a season. Group
-- standings are then the existing computeStandings() run over the subset of
-- matches whose both teams share a label — no new standings engine, no new
-- table, and a null label (every existing season) behaves exactly as today.
alter table public.season_teams
  add column if not exists group_label text;

comment on column public.season_teams.group_label is
  'Group-stage label (e.g. A, B) within a season. NULL = no group stage (normal league).';

create index if not exists idx_season_teams_group
  on public.season_teams (season_id, group_label)
  where group_label is not null;

-- ── 3. Two-legged aggregate ties ────────────────────────────
-- A node normally owns one fixture (match_id). A two-legged tie owns two, and
-- only resolves once BOTH are finished, on aggregate across the pair.
alter table public.tournament_nodes
  add column if not exists two_legged boolean not null default false;
alter table public.tournament_nodes
  add column if not exists leg2_match_id uuid references public.matches(id) on delete set null;

comment on column public.tournament_nodes.two_legged is
  'When true this node is decided on aggregate over match_id (leg 1) + leg2_match_id (leg 2).';

create index if not exists idx_tournament_nodes_leg2
  on public.tournament_nodes (leg2_match_id) where leg2_match_id is not null;

-- ── Winner progression, aggregate-aware ─────────────────────
-- Extends phase-AA's trigger. Single-match nodes behave EXACTLY as before;
-- only nodes flagged two_legged take the aggregate path. Still idempotent:
-- re-finishing after a score correction recomputes and overwrites the slot,
-- so corrections self-heal the same way the rest of the system does.
create or replace function public.advance_bracket_winner()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  node    record;
  leg1    record;
  leg2    record;
  winner  uuid;
  winner_seed int;
  agg_a   int;
  agg_b   int;
begin
  if new.status <> 'finished' then
    return new;
  end if;

  -- A match can be either leg of a two-legged tie.
  select * into node from tournament_nodes
    where match_id = new.id or leg2_match_id = new.id;
  if node is null or node.parent_node_id is null then
    return new;
  end if;

  if node.two_legged then
    -- Both legs must be on the board before anything advances.
    if node.match_id is null or node.leg2_match_id is null then
      return new;
    end if;
    select * into leg1 from matches where id = node.match_id;
    select * into leg2 from matches where id = node.leg2_match_id;
    if leg1 is null or leg2 is null
       or leg1.status <> 'finished' or leg2.status <> 'finished' then
      return new;
    end if;

    -- Sum each side's goals across both legs. Home/away flips between legs,
    -- so read each leg from the perspective of the node's fixed team slots.
    agg_a :=
      (case when leg1.home_team_id = node.team_a_id then coalesce(leg1.home_score, 0)
            when leg1.away_team_id = node.team_a_id then coalesce(leg1.away_score, 0)
            else 0 end)
    + (case when leg2.home_team_id = node.team_a_id then coalesce(leg2.home_score, 0)
            when leg2.away_team_id = node.team_a_id then coalesce(leg2.away_score, 0)
            else 0 end);
    agg_b :=
      (case when leg1.home_team_id = node.team_b_id then coalesce(leg1.home_score, 0)
            when leg1.away_team_id = node.team_b_id then coalesce(leg1.away_score, 0)
            else 0 end)
    + (case when leg2.home_team_id = node.team_b_id then coalesce(leg2.home_score, 0)
            when leg2.away_team_id = node.team_b_id then coalesce(leg2.away_score, 0)
            else 0 end);

    if agg_a > agg_b then
      winner := node.team_a_id;
    elsif agg_b > agg_a then
      winner := node.team_b_id;
    else
      return new; -- level on aggregate: admin resolves, same as a drawn node
    end if;
  else
    -- Unchanged single-match path.
    if coalesce(new.home_score, 0) > coalesce(new.away_score, 0) then
      winner := new.home_team_id;
    elsif coalesce(new.away_score, 0) > coalesce(new.home_score, 0) then
      winner := new.away_team_id;
    else
      return new;
    end if;
  end if;

  winner_seed := case when winner = node.team_a_id then node.seed_a else node.seed_b end;

  if node."position" % 2 = 0 then
    update tournament_nodes
      set team_a_id = winner, seed_a = winner_seed
      where id = node.parent_node_id;
  else
    update tournament_nodes
      set team_b_id = winner, seed_b = winner_seed
      where id = node.parent_node_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_advance_bracket_winner on public.matches;
create trigger trg_advance_bracket_winner
  after update of status on public.matches
  for each row execute function public.advance_bracket_winner();

commit;

-- Verify
select conname, pg_get_constraintdef(oid) as def
  from pg_constraint where conname = 'seasons_competition_kind_check';
select column_name from information_schema.columns
  where table_name = 'tournament_nodes' and column_name in ('two_legged', 'leg2_match_id');
select column_name from information_schema.columns
  where table_name = 'season_teams' and column_name = 'group_label';
