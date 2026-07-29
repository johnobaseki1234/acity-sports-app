-- Phase S: Regular-season matchweek count
--
-- Distinct from playoff_format (phase-r), which sets post-season series
-- length. This sets how many matchdays the regular season itself runs for.
-- Data field only for now — fixture-generation logic will read it later.

alter table public.seasons
  add column if not exists regular_season_matchweeks int;
