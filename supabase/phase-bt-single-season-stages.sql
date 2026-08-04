-- ============================================================
-- FENRIX: Phase BT — one season per league, competitions as STAGES
-- Run in the Supabase SQL Editor.
-- ============================================================
-- ALREADY APPLIED to production (2026-08-04) — verified against live data:
-- ACPL Season 1 and AFA Season 1 both correctly show their cup stages folded
-- in, all 4 child season rows gone, standings_config.stages declared. Kept
-- here as the record of what ran, not something to run again.
--
-- Replaces the child-season model (Agha Cup / Super Cup / FA Cup / Champions
-- League as separate `seasons` rows linked by parent_season_id) with a single
-- physical season per league. Cup matches and bracket nodes carry a `stage`
-- tag instead of living in their own season row, so ACPL Season 1 IS the
-- league + Agha Cup + Super Cup — one record, one URL, one roster.
--
-- Wrapped in a single DO block rather than a temp table: the Supabase SQL
-- Editor does not preserve session state across statements the way `psql`
-- does, so a `create temp table ... on commit drop` created in one statement
-- is already gone by the next — a DO block is one statement, so this is
-- immune to that.

do $$
declare
  child_ids uuid[];
begin
  select coalesce(array_agg(id), '{}') into child_ids
  from public.seasons
  where parent_season_id is not null
    and competition_kind in ('cup', 'super_cup', 'fa_cup', 'champions_league');

  -- 1. Stage columns. Default 'league' means every existing row and every
  --    ordinary fixture insert is already correct without naming the column.
  alter table public.matches
    add column if not exists stage text not null default 'league';
  alter table public.matches drop constraint if exists matches_stage_check;
  alter table public.matches add constraint matches_stage_check
    check (stage in ('league', 'cup', 'super_cup', 'fa_cup', 'champions_league'));

  alter table public.tournament_nodes
    add column if not exists stage text not null default 'league';
  alter table public.tournament_nodes drop constraint if exists tournament_nodes_stage_check;
  alter table public.tournament_nodes add constraint tournament_nodes_stage_check
    check (stage in ('league', 'cup', 'super_cup', 'fa_cup', 'champions_league'));

  -- 1b. A season's cup stages normally rank teams from this same season's own
  -- league table. standings_source_season_id lets a season borrow a DIFFERENT
  -- season's final standings instead — e.g. a new term's Agha Cup still owed
  -- against last term's table. NULL (default) means "use my own."
  alter table public.seasons
    add column if not exists standings_source_season_id uuid references public.seasons(id) on delete set null;

  -- 2. Re-home cup matches and bracket nodes onto the parent league, tagged
  --    with the stage they belong to.
  update public.matches m
  set season_id = c.parent_season_id, stage = c.competition_kind
  from public.seasons c
  where m.season_id = c.id and c.id = any(child_ids);

  update public.tournament_nodes n
  set season_id = c.parent_season_id, stage = c.competition_kind
  from public.seasons c
  where n.season_id = c.id and c.id = any(child_ids);

  -- 3. FA Cup group labels move onto the parent league's registration rows
  --    (the cup pool is by definition the league's teams).
  update public.season_teams st
  set group_label = cst.group_label
  from public.season_teams cst
  join public.seasons c on cst.season_id = c.id
  where st.season_id = c.parent_season_id
    and st.team_id = cst.team_id
    and cst.group_label is not null
    and c.id = any(child_ids);

  -- 4. Child registrations are now redundant.
  delete from public.season_teams where season_id = any(child_ids);

  -- 5. Homepage flyer must not point at a season that's about to disappear.
  update public.site_settings
  set featured_tournament_id = null
  where featured_tournament_id = any(child_ids);

  -- 6. Declare each league's stages in standings_config so the app (and the
  --    auto-progression engine) knows which competitions this league runs,
  --    even before any bracket exists.
  update public.seasons s
  set standings_config = coalesce(s.standings_config, '{}'::jsonb)
    || jsonb_build_object(
         'stages',
         (select jsonb_agg(distinct c.competition_kind)
          from public.seasons c
          where c.parent_season_id = s.id and c.id = any(child_ids))
       )
  where exists (select 1 from public.seasons c where c.parent_season_id = s.id and c.id = any(child_ids));

  -- 7. Retire the child season rows entirely.
  delete from public.seasons where id = any(child_ids);
end $$;

-- Verify: expect zero child rows, and stages declared on ACPL + AFA.
select id, name, standings_config->'stages' as stages
from public.seasons
where standings_config ? 'stages';
select stage, count(*) from public.matches group by stage;
select stage, count(*) from public.tournament_nodes group by stage;
