/** Shared constants/types for the season reset. Kept out of the "use server"
 *  module because a server-actions file may only export async functions. */

export const RESET_CONFIRMATION_PHRASE = "RESET COMPETITION DATA";

/** Tables cleared by the reset, in FK-safe order. */
export const WIPE_ORDER = [
  "match_events",
  "match_lineups",
  "playoff_series",
  "tournament_nodes",
  "matches",
] as const;

/** Tables the reset must NEVER touch — surfaced in the UI for auditability. */
export const PRESERVED_TABLES = [
  "teams",
  "players",
  "season_teams",
  "seasons",
  "sports",
  "schools",
  "user_roles",
  "site_settings",
  "transfers",
] as const;

export type ResetPreview = {
  counts: Record<string, number>;
  total: number;
  preserved: Record<string, number>;
};
