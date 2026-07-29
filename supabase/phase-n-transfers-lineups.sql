-- ============================================================
-- FENRIX: Phase N — Transfer Market table, Lineup submission,
--                   position-edit fix, legacy policy cleanup
-- Run via: node scripts/run-sql.mjs supabase/phase-n-transfers-lineups.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1. players.position — the admin edit form writes NULL for an
--    empty position but the column was NOT NULL, so every edit
--    that cleared the field failed. Types already model null.
-- ------------------------------------------------------------
ALTER TABLE public.players ALTER COLUMN position DROP NOT NULL;
ALTER TABLE public.players ALTER COLUMN position SET DEFAULT NULL;

-- ------------------------------------------------------------
-- 2. transfers — the Transfer Market ledger.
--    Public read, System_Admin write.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transfers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id     uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  from_team_id  uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  to_team_id    uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  season_id     uuid REFERENCES public.seasons(id) ON DELETE SET NULL,
  transfer_type text NOT NULL DEFAULT 'permanent'
                CHECK (transfer_type IN ('loan', 'permanent', 'free')),
  transfer_date date NOT NULL DEFAULT CURRENT_DATE,
  notes         text,
  created_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS transfers_season_date_idx
  ON public.transfers (season_id, transfer_date DESC);

ALTER TABLE public.transfers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_transfers" ON public.transfers;
DROP POLICY IF EXISTS "admin_write_transfers" ON public.transfers;

CREATE POLICY "public_read_transfers" ON public.transfers
  FOR SELECT USING (true);
CREATE POLICY "admin_write_transfers" ON public.transfers
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.transfers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.transfers TO authenticated;

-- ------------------------------------------------------------
-- 3. match_lineups — the table had RLS enabled with ZERO
--    policies, so every read and write failed in production.
--    Also: role/x/y were NOT NULL but the LineupBuilder never
--    writes them, so inserts failed even ignoring RLS.
--    Adds submission gating: rows are invisible to the public
--    until submitted_at is stamped.
-- ------------------------------------------------------------
ALTER TABLE public.match_lineups ALTER COLUMN role DROP NOT NULL;
ALTER TABLE public.match_lineups ALTER COLUMN x    DROP NOT NULL;
ALTER TABLE public.match_lineups ALTER COLUMN y    DROP NOT NULL;

ALTER TABLE public.match_lineups ADD COLUMN IF NOT EXISTS position_in_formation text;
ALTER TABLE public.match_lineups ADD COLUMN IF NOT EXISTS jersey_number int;
ALTER TABLE public.match_lineups ADD COLUMN IF NOT EXISTS submitted_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS match_lineups_match_player_idx
  ON public.match_lineups (match_id, player_id);

DROP POLICY IF EXISTS "public_read_match_lineups" ON public.match_lineups;
DROP POLICY IF EXISTS "scorer_write_match_lineups" ON public.match_lineups;

-- Public sees a lineup only once it has been submitted for the match;
-- scorers/admins always see their drafts.
CREATE POLICY "public_read_match_lineups" ON public.match_lineups
  FOR SELECT USING (submitted_at IS NOT NULL OR public.is_scorer());

CREATE POLICY "scorer_write_match_lineups" ON public.match_lineups
  FOR ALL USING (public.is_scorer()) WITH CHECK (public.is_scorer());

GRANT SELECT ON public.match_lineups TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.match_lineups TO authenticated;

-- ------------------------------------------------------------
-- 4. Legacy policy cleanup — the original schema's
--    "Admin write <table>" policies used auth.role() =
--    'authenticated', which lets ANY logged-in user write.
--    Phase F added proper is_admin() policies; the old ones
--    were never dropped and policies are OR'd. Drop them.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "Admin write teams"        ON public.teams;
DROP POLICY IF EXISTS "Admin write players"      ON public.players;
DROP POLICY IF EXISTS "Admin write seasons"      ON public.seasons;
DROP POLICY IF EXISTS "Admin write season_teams" ON public.season_teams;
DROP POLICY IF EXISTS "Admin write matches"      ON public.matches;
DROP POLICY IF EXISTS "Admin insert sports"      ON public.sports;
DROP POLICY IF EXISTS "Admin update sports"      ON public.sports;

SELECT 'phase-n applied' AS status;
