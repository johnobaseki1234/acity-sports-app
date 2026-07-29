-- Phase O: Visual lineup display — realtime support
--
-- The public match page now renders lineups on a tactical pitch/court and
-- must react live when a team submits (or re-submits) its lineup. The
-- match_lineups table was never added to the realtime publication, so no
-- postgres_changes events ever fired for it.
--
-- REPLICA IDENTITY FULL is required because lineup saves are replace-all
-- (DELETE then INSERT): without it, DELETE payloads carry only the PK and
-- never match the client's match_id filter.

ALTER TABLE match_lineups REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'match_lineups'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE match_lineups;
  END IF;
END $$;
