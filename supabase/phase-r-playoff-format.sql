-- Phase R: Playoff series format
--
-- Admin can now set how many games a post-season series runs (best of 3/5/7)
-- when creating or editing a league/season. Purely a data field for now —
-- match-generation logic will read it in a later phase.

alter table public.seasons
  add column if not exists playoff_format text not null default 'best_of_3'
  check (playoff_format in ('best_of_3', 'best_of_5', 'best_of_7'));
