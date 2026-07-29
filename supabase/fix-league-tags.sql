-- Fix league tags: remove leftover test seasons that were shadowing ACBL,
-- and restore ACBL Season 8 to "live" status.
--
-- Context: ABA, ABL 7, and AFA were synthetic seasons created during a prior
-- debugging session to test the "two same-sport leagues" routing fix. They
-- have zero matches and zero rostered teams, but they DO satisfy
-- isSeasonLive() (future end_date), so they were showing up as real league
-- tags on Standings/Fixtures/Stats. Meanwhile ACBL Season 8 — the real
-- basketball league with 16 finished matches — has end_date 2025-12-31,
-- which is in the past relative to today, so isSeasonLive() was correctly
-- filtering it OUT per the season-auto-expiry logic. Net effect: ABL 7
-- (empty) showed instead of ACBL (populated).

-- 1. Remove the empty test seasons (verified 0 matches, 0 season_teams rows).
delete from seasons where name in ('ABA', 'ABL 7', 'AFA');

-- 2. Restore ACBL Season 8 to live status — extend end_date to match its
-- sibling league (ACFL Season 1, end_date 2026-12-31) since it's an
-- ongoing real league with active match data.
update seasons set end_date = '2026-12-31' where name = 'ACBL Season 8';
