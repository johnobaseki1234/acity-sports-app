-- ============================================================
-- FENRIX: Phase BT — one season per league, competitions as STAGES
-- Run in the Supabase SQL Editor. Idempotent (safe to re-run).
-- ============================================================
-- Replaces the child-season model (Agha Cup / Super Cup / FA Cup / Champions
-- League as separate `seasons` rows linked by parent_season_id) with a single
-- physical season per league. Cup matches and bracket nodes carry a `stage`
-- tag instead of living in their own season row, so ACPL Season 1 IS the
-- league + Agha Cup + Super Cup — one record, one URL, one roster.
--
-- Safe to run right now because every cup/CL match in production is still
-- 'scheduled' — no results move, only container rows.
--
-- Basketball is untouched: its post-season runs on playoff_series, and every
-- existing basketball match simply gets the default stage 'league'.

begin;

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

-- 1b. A season's cup stages (Agha Cup, Super Cup, ...) normally rank teams
-- from this same season's own league table. When a league is rolling into a
-- new term but the previous term's cup/super cup haven't been played yet
-- (Fenrix's real ACPL situation right now), this lets the NEW season's cup
-- stages be seeded from the OLD season's final standings instead — the cup
-- still lives on the new season's row (one record, played this term), it
-- just reads a different season's table to determine who's in it.
-- NULL (the default) means "use my own standings," unchanged behaviour.
alter table public.seasons
  add column if not exists standings_source_season_id uuid references public.seasons(id) on delete set null;

-- 2. Collect the child competitions being folded into their parent leagues.
create temp table _stage_children on commit drop as
  select id, parent_season_id, competition_kind
  from public.seasons
  where parent_season_id is not null
    and competition_kind in ('cup', 'super_cup', 'fa_cup', 'champions_league');

-- 3. Re-home their matches and bracket nodes onto the parent league,
--    tagged with the stage they belong to.
update public.matches m
set season_id = c.parent_season_id, stage = c.competition_kind
from _stage_children c
where m.season_id = c.id;

update public.tournament_nodes n
set season_id = c.parent_season_id, stage = c.competition_kind
from _stage_children c
where n.season_id = c.id;

-- 4. FA Cup group labels move onto the parent league's registration rows
--    (the cup pool is by definition the league's teams).
update public.season_teams st
set group_label = cst.group_label
from public.season_teams cst
join _stage_children c on cst.season_id = c.id
where st.season_id = c.parent_season_id
  and st.team_id = cst.team_id
  and cst.group_label is not null;

-- 5. Child registrations are now redundant.
delete from public.season_teams
  where season_id in (select id from _stage_children);

-- 6. Homepage flyer must not point at a season that's about to disappear.
update public.site_settings
set featured_tournament_id = null
where featured_tournament_id in (select id from _stage_children);

-- 7. Declare each league's stages in standings_config so the app (and the
--    auto-progression engine) knows which competitions this league runs,
--    even before any bracket exists.
update public.seasons s
set standings_config = coalesce(s.standings_config, '{}'::jsonb)
  || jsonb_build_object(
       'stages',
       (select jsonb_agg(distinct c.competition_kind)
        from _stage_children c
        where c.parent_season_id = s.id)
     )
where exists (select 1 from _stage_children c where c.parent_season_id = s.id);

-- 8. Retire the child season rows entirely.
delete from public.seasons where id in (select id from _stage_children);

commit;

-- Verify: expect zero child rows, and stages declared on ACPL + AFA.
select id, name, standings_config->'stages' as stages
from public.seasons
where standings_config ? 'stages';
select stage, count(*) from public.matches group by stage;
select stage, count(*) from public.tournament_nodes group by stage;
