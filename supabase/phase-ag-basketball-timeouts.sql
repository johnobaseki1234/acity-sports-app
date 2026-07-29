-- ============================================================
-- FENRIX: Phase AG — Basketball timeout tracker
-- Run via: node scripts/run-sql.mjs supabase/phase-ag-basketball-timeouts.sql
-- Idempotent.
-- ============================================================
-- The scorer's timeout counter needs to persist and sync to every device +
-- the public match center. Two columns on matches do that — realtime already
-- broadcasts matches-row UPDATEs to the scorer console and public match view.
-- Only basketball reads them; other sports ignore them.
--
-- (Ejections are NOT a column: they're derived from technical_foul events in
-- match_events — 2 in a match = ejected — so they stay match-scoped and
-- auditable, matching the rest of the event-sourced model.)

alter table public.matches
  add column if not exists home_timeouts_left int not null default 5,
  add column if not exists away_timeouts_left int not null default 5;

select 'phase-ag applied' as status;
