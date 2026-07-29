-- ============================================================
-- FENRIX: Phase BC — Football competition lineage (ACLF)
-- Run via: node scripts/run-sql.mjs supabase/phase-bc-football-competition-lineage.sql
-- Idempotent.
-- ============================================================
-- Links derived competitions (Agha Cup knockout, Super Cup) back to the league
-- season that spawned them, so Fenrix can answer "who won the Agha Cup for ACLF
-- Season 1", "did the league champion also win the cup", etc. Additive + nullable
-- — existing rows and every other sport are unaffected. Nothing here touches the
-- basketball series engine (phase-bb).

alter table public.seasons
  add column if not exists parent_season_id uuid references public.seasons(id) on delete set null;

-- 'league' = a regular round-robin season (default meaning when null);
-- 'cup'    = knockout spawned from a league's top finishers (e.g. Agha Cup);
-- 'super_cup' = single decider between league champion and cup champion.
alter table public.seasons
  add column if not exists competition_kind text
  check (competition_kind in ('league', 'cup', 'super_cup'));

create index if not exists idx_seasons_parent on public.seasons (parent_season_id)
  where parent_season_id is not null;

-- Verify
select count(*) as season_count from public.seasons;
