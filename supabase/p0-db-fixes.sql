-- ============================================================
-- FENRIX — P0 DB fixes from the full-stack audit
-- Run this entire file, top to bottom, in the Supabase Dashboard → SQL
-- Editor. Direct Postgres access from this workstation is blocked
-- (IPv6-unreachable) — see project memory [[project_db_access_blocked]].
--
-- Every block is idempotent (IF NOT EXISTS / CREATE OR REPLACE / DROP-then-
-- CREATE) and safe to re-run, including re-running this whole file again if
-- it fails partway through.
-- ============================================================


-- ============================================================
-- 1. SECURITY — drop permissive "Dev write" policies + revoke anon writes
--
-- `supabase-schema.sql` (the base schema, meant to be re-run on a fresh
-- database) ends with a block that grants INSERT/UPDATE/DELETE on every
-- public table to `anon` and creates a `using (true) with check (true)`
-- "Dev write <table>" policy for sports/teams/seasons/season_teams/players/
-- matches/match_events. `anon` is the key shipped in every visitor's
-- browser bundle — this combination lets anyone who opens DevTools DELETE
-- any match, rewrite any score, or edit any roster. phase-f-auth-rls.sql
-- later added correct per-table admin/scorer policies, but Postgres
-- evaluates RLS policies with OR: one permissive `using (true)` policy
-- defeats every strict policy sitting beside it, and re-running the base
-- schema (e.g. after a DB reset) silently reintroduces the dev policies.
-- This block removes them for good, wherever they've landed.
-- ============================================================

-- 1a. Drop every permissive dev policy, on every table, regardless of name
-- drift ("Dev write X" vs "Dev X").
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and (policyname ilike 'Dev write%' or policyname ilike 'Dev %')
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    raise notice 'dropped permissive policy % on %', r.policyname, r.tablename;
  end loop;
end $$;

-- 1b. anon must never write directly. Every legitimate anonymous write path
-- in Fenrix goes through a SECURITY DEFINER function (scorer-token RPCs,
-- coach-token RPCs), which needs no table grant. The one exception is
-- demo_requests: the public "Bring Fenrix to your school" form inserts
-- directly, so its INSERT is re-granted right after the blanket revoke.
revoke insert, update, delete on all tables in schema public from anon;

do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'public' and table_name = 'demo_requests') then
    execute 'grant insert on public.demo_requests to anon';
  end if;
end $$;

-- 1c. Stop new tables from inheriting anonymous write access — the original
-- `alter default privileges` grant is why the hole kept coming back on every
-- table added after the fact.
alter default privileges in schema public
  revoke insert, update, delete on tables from anon;

-- `authenticated` deliberately keeps its table grants — RLS (phase-f's real
-- policies) is what gates those writes, and removing the grant would break
-- every admin/scorer action.

-- Verify: expect zero permissive dev policies, and no anon write grants
-- other than demo_requests INSERT.
select 'permissive dev policies remaining' as check, count(*)::text as value
from pg_policies where schemaname = 'public' and policyname ilike 'Dev %'
union all
select 'anon write grants remaining (want only demo_requests)',
       coalesce(string_agg(distinct table_name || ':' || privilege_type, ', '), 'none')
from information_schema.role_table_grants
where grantee = 'anon'
  and table_schema = 'public'
  and privilege_type in ('INSERT', 'UPDATE', 'DELETE');


-- ============================================================
-- 2. Fix `admins` table RLS self-recursion
--
-- supabase-schema.sql's "Super admin read all" policy on `admins` queries
-- the `admins` table from inside its own USING clause:
--
--   create policy "Super admin read all" on admins for select using (
--     exists (select 1 from admins a where a.user_id = auth.uid() and a.role = 'super_admin')
--   );
--
-- Postgres has to evaluate the policy to read the table, but evaluating the
-- policy requires reading the table — infinite recursion. (The active
-- role/admin system today is `user_roles` + `is_admin()`, added by
-- phase-f-auth-rls.sql, which already avoids this via a SECURITY DEFINER
-- function; `admins` is a legacy table with zero live callers in the
-- codebase, but the recursive policy is still a landmine on a table with
-- RLS enabled, so it's fixed here the same way.)
-- ============================================================

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins where user_id = auth.uid() and role = 'super_admin'
  );
$$;

grant execute on function public.is_super_admin() to anon, authenticated;

drop policy if exists "Super admin read all" on public.admins;
create policy "Super admin read all" on public.admins
  for select using (public.is_super_admin());

-- "Read own admin row" (user_id = auth.uid()) is not recursive — it never
-- re-queries admins from inside its own check — so it's left as-is.


-- ============================================================
-- 3. Add missing FK indexes
--
-- The base schema never indexed its foreign key columns (only
-- match_events.match_id picked up coverage later, via phase-i's partial
-- index and phase-j's (match_id, sequence) composite). Every one of these
-- FKs is walked constantly: team pages, match pages, roster pages, the
-- event ledger.
-- ============================================================

create index if not exists idx_seasons_sport            on public.seasons (sport_id);
create index if not exists idx_season_teams_season       on public.season_teams (season_id);
create index if not exists idx_season_teams_team         on public.season_teams (team_id);
create index if not exists idx_players_team              on public.players (team_id);
create index if not exists idx_matches_season            on public.matches (season_id);
create index if not exists idx_matches_home_team         on public.matches (home_team_id);
create index if not exists idx_matches_away_team         on public.matches (away_team_id);
create index if not exists idx_matches_scorer            on public.matches (scorer_id) where scorer_id is not null;
create index if not exists idx_match_events_team         on public.match_events (team_id);
create index if not exists idx_match_events_player       on public.match_events (player_id) where player_id is not null;
create index if not exists idx_match_events_assist       on public.match_events (assist_player_id) where assist_player_id is not null;
create index if not exists idx_match_events_created_by   on public.match_events (created_by) where created_by is not null;
create index if not exists idx_match_events_voided_by    on public.match_events (voided_by) where voided_by is not null;

-- Not indexed here: match_events.match_id (already covered by
-- idx_match_events_active and idx_match_events_seq) and
-- matches.playoff_series_id (already covered by idx_matches_playoff_series
-- from phase-bb). admins.user_id is `unique`, which already carries an
-- implicit index.


-- ============================================================
-- 4. Fix own-goal score_value sign in `sports.event_types`
--
-- Two separate configs govern own-goal scoring, and they disagree:
--   - `sports.scoring_rules` (flat {type: int} map, read by the
--     update_match_score() trigger from phase-p) has `own_goal: 1` — the
--     DB-side recompute is already correct: an own_goal event credits only
--     the opposing team's tally, +1, and contributes nothing to the scoring
--     team's own tally. Confirmed correct in the trigger and in every
--     client-side stat helper (teamStats.ts, playByPlay.ts, momentum.ts,
--     matchPhases.ts, useScorerEngine.ts all flip credit to the opponent).
--   - `sports.event_types` (the JSON array the scorer console reads client-
--     side for optimistic UI) has `own_goal.score_value: -1`. The console's
--     optimistic score bump does `credited_side.score += eventType.score_value`
--     — with score_value negative, the credited (opposing) side's displayed
--     score goes DOWN by 1 instead of up, immediately after the tap. It
--     self-corrects once the DB recompute round-trips back over realtime,
--     but produces a visibly wrong score for that window.
--
-- Convention: own_goal.score_value should be +1, matching scoring_rules,
-- since it is added to the opposing side only (no negative arithmetic
-- needed — the scoring team's own tally already excludes the event).
-- ============================================================

update public.sports
set event_types = (
  select jsonb_agg(
    case when elem->>'type' = 'own_goal'
      then jsonb_set(elem, '{score_value}', '1'::jsonb)
      else elem
    end
  )
  from jsonb_array_elements(event_types) as elem
)
where slug = 'football'
  and event_types @> '[{"type":"own_goal","score_value":-1}]'::jsonb;

-- Verify: expect own_goal's score_value to now read 1.
select slug, elem->>'type' as type, elem->>'score_value' as score_value
from public.sports, jsonb_array_elements(event_types) as elem
where slug = 'football' and elem->>'type' = 'own_goal';


-- ============================================================
-- 5. Delete leftover volleyball test data ("[VB TEST] DELETE ME")
--
-- `matches` has no `title` column, so the literal DELETE the audit
-- describes (`WHERE title ILIKE '%VB TEST%'`) doesn't apply to this schema
-- — and no match currently links these teams. What actually exists: two
-- fully-fleshed-out placeholder teams from testing the volleyball scorer
-- console, with sentinel UUIDs and 8 fake players each, not enrolled in any
-- season and not attached to any match:
--   - "VB Test A"  (aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa)  — A. Player 1-8
--   - "VB Test B"  (bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb)  — B. Player 1-8
-- `players.team_id` is `on delete cascade`, so deleting the teams alone
-- would remove the players too — but they're deleted explicitly first
-- below for an auditable trail of exactly what's being removed.
-- ============================================================

delete from public.players where id in (
  '4248854e-522a-47eb-a421-9d128772e021', -- A. Player 1
  'f0187e1b-27ce-4202-805d-69928f467a60', -- A. Player 2
  '090119f5-fdab-4659-a242-a59d40ea8e97', -- A. Player 3
  '6738b86e-048a-475b-914e-a633b684ab84', -- A. Player 4
  '14ac6790-eb09-4978-8e6f-f49b4b9fb4e3', -- A. Player 5
  '14a31efc-5b5f-407c-b732-cbc5a30156e9', -- A. Player 6
  '5a769ec8-1515-4589-894c-b9cd564d473c', -- A. Player 7
  'c50b1d47-39c8-40f4-abe9-059ac6396d3e', -- A. Player 8
  '0d9fbf82-cca4-489e-aa82-e5d9a26c1893', -- B. Player 1
  'd8b84a52-ab8f-45aa-bfa8-1f9e7c58a2f2', -- B. Player 2
  '10779d41-40cb-4df5-b851-bba9b3821450', -- B. Player 3
  'c07a0481-4938-4bfe-ae07-6435b0abc9f7', -- B. Player 4
  'f2c72d5a-51b2-452a-9fa8-82353a83123a', -- B. Player 5
  '9a474f3a-e28d-4798-bda2-1075a4effe18', -- B. Player 6
  'c9692d69-870e-4eea-b4ac-5065f7cd0120', -- B. Player 7
  '87e24e0d-eda1-4657-a607-5d6a298bc4dc'  -- B. Player 8
);

delete from public.teams where id in (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', -- VB Test A
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'  -- VB Test B
);

-- Belt-and-suspenders: also catch anything named/labelled this way under a
-- different id by the time this runs (players cascade with the team).
delete from public.teams where name ilike '%VB Test%' or name ilike '%DELETE ME%';


select 'p0-db-fixes applied' as status;
