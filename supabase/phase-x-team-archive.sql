-- Phase X: Archive teams instead of hard-deleting ones with match history
--
-- Deleting a team that has played matches violates matches_home/away_team_id_fkey
-- (by design — hard-deleting would silently corrupt match/box-score history).
-- Follow the same pattern seasons already use (is_active + "End Now" instead
-- of deletion): teams with no match history can still be hard-deleted;
-- teams with history get archived (is_active = false) so their historical
-- pages keep working but they stop showing up as options for new matches.

alter table public.teams
  add column if not exists is_active boolean not null default true;
