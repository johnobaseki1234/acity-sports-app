-- Fix: live match scores never update without a manual page refresh.
--
-- Root cause (verified live 2026-08-06): the app subscribes to Postgres
-- `postgres_changes` events on `matches` in two places — LiveMatchView (the
-- match detail page) and LiveDataRefresher (a global listener that drives
-- home/standings/fixtures/team/player pages via router.refresh()). Both
-- channels report SUBSCRIBED successfully, but a real UPDATE to a `matches`
-- row on prod never reached either listener across two separate live tests.
-- supabase-schema.sql already contains `alter publication supabase_realtime
-- add table matches;`, but the live database evidently never picked it up
-- (or it drifted since). Since `matches` was never in the publication, this
-- has likely been broken since launch, not a recent regression.
--
-- match_lineups already has this guard (see phase-o-visual-lineups.sql) and
-- appears to work; match_events is included for safety since LiveMatchView
-- also subscribes to it for the play-by-play feed.
--
-- Run once in the Supabase SQL Editor. Safe to re-run — each block is a
-- no-op if the table is already in the publication.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'matches'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE matches;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'match_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE match_events;
  END IF;
END $$;

-- Sanity check — run after the above and confirm all three rows come back.
-- select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('matches', 'match_events', 'match_lineups');
