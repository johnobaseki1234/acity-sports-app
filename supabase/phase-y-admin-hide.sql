-- ============================================================
-- FENRIX: Phase Y — Admin Hide/Show for schools (networks)
-- Run via: node scripts/run-sql.mjs supabase/phase-y-admin-hide.sql
-- Idempotent.
-- ============================================================
-- Teams (phase-x-team-archive) and players already carry is_active as their
-- hide/archive flag. Schools (the "Network Manager" entities) did not — add it
-- so admins can hide a school from public directories/onboarding while its
-- leagues, matches, and telemetry stay intact in the ledger.

alter table public.schools
  add column if not exists is_active boolean not null default true;
