-- ============================================================
-- FENRIX: Phase AB — Standalone (cross-league) tournaments
-- Run via: node scripts/run-sql.mjs supabase/phase-ab-standalone-tournaments.sql
-- Idempotent.
-- ============================================================
-- A "tournament" is still a season under the hood (this app has no separate
-- leagues table — season = league, per project convention), so the phase-aa
-- bracket tool needs no schema change. What's new: a season can be flagged as
-- a standalone knockout event rather than a real league —
--   * it can be seeded from teams across ANY school (not just its own roster)
--   * it's excluded from the public Standings tab / league picker (no
--     standings makes sense for a single-elimination event) while its games
--     still surface normally in Fixtures/home feed.
-- Defaults to false, so every existing season is completely unaffected.

alter table public.seasons
  add column if not exists is_tournament boolean not null default false;
