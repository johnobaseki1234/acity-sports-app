-- ============================================================
-- FENRIX: Phase L — Transfer Market & Squad Architecture
-- Run via: node scripts/run-sql.mjs supabase/phase-l-transfer-market.sql
-- ============================================================
--
-- 1. players.height_cm     — explicit Height property for Transfer Market blocks
-- 2. seasons.squad_size    — Ambassador-provisioned football team size (9/10/11-aside);
--                            NULL = sport default (11 football / 5 basketball)
-- 3. match_lineups.slot_id — tactical slot key the LineupBuilder already reads
--                            and writes; the column was never migrated, so every
--                            lineup save has been failing silently against prod.
--
-- All changes are additive; nothing is dropped or rewritten.
-- ============================================================

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS height_cm int
  CHECK (height_cm IS NULL OR (height_cm BETWEEN 120 AND 250));

ALTER TABLE public.seasons
  ADD COLUMN IF NOT EXISTS squad_size int
  CHECK (squad_size IS NULL OR (squad_size BETWEEN 5 AND 11));

ALTER TABLE public.match_lineups
  ADD COLUMN IF NOT EXISTS slot_id text;

SELECT 'phase-l applied' AS status;
