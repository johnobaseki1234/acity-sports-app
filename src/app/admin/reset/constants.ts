/** Shared constants/types for the season reset. Kept out of the "use server"
 *  module because a server-actions file may only export async functions. */

/**
 * Competition tables cleared by the reset, in FK-safe order.
 *
 * Every one of these is scoped to the selected season (and its child stages)
 * before a single row is touched — see `actions.ts`. The reset is a SEASON
 * operation, never a database operation: another league's fixtures, results
 * and brackets must survive it untouched.
 */
export const WIPE_ORDER = [
  "match_events",
  "match_lineups",
  "playoff_series",
  "tournament_nodes",
  "matches",
] as const;

export type WipeTable = (typeof WIPE_ORDER)[number];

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

/** A season in scope for a reset — the target plus any child stage it spawned. */
export type ResetScopeSeason = {
  id: string;
  name: string;
  /** True for a cup / super-cup / Champions League stage pulled in as a child. */
  isChild: boolean;
};

export type ResetPreview = {
  /** The exact string the admin must type — the target season's own name, so
   *  the confirmation cannot be muscle-memoried across different seasons. */
  confirmationPhrase: string;
  /** Every season this reset would clear: the target, then its stages. */
  scope: ResetScopeSeason[];
  /** Per-table row counts, already scoped to `scope`. */
  counts: Record<string, number>;
  total: number;
  /** Platform-wide counts of the identity records the reset never touches. */
  preserved: Record<string, number>;
  /** Fixtures in OTHER seasons that this reset deliberately leaves alone. */
  untouchedMatchesElsewhere: number;
};
