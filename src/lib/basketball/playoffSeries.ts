/**
 * Basketball playoff SERIES engine — pure functions, no I/O.
 *
 * A playoff matchup is a best-of-N SERIES; each game is one real `matches` row.
 * The series winner is whoever first reaches `requiredWins`. Everything here is
 * derived from the stored win tallies — nothing about a series outcome is ever
 * hardcoded, so a corrected or reversed game recomputes cleanly.
 *
 * Basketball only. Football/volleyball brackets keep the single-match model.
 */

export const BEST_OF_OPTIONS = [1, 3, 5, 7] as const;
export type BestOf = (typeof BEST_OF_OPTIONS)[number];

export function isBestOf(n: number): n is BestOf {
  return (BEST_OF_OPTIONS as readonly number[]).includes(n);
}

/** Maps a series row's `winner_team_id` to "a"/"b" for `seriesView`'s `dbWinner`. */
export function dbWinnerSide(
  series: { winner_team_id?: string | null; team_a_id?: string | null; team_b_id?: string | null }
): "a" | "b" | null {
  if (!series.winner_team_id) return null;
  if (series.winner_team_id === series.team_a_id) return "a";
  if (series.winner_team_id === series.team_b_id) return "b";
  return null;
}

/** Best of 1 → 1, 3 → 2, 5 → 3, 7 → 4. */
export function requiredWins(bestOf: number): number {
  return Math.ceil(bestOf / 2);
}

/** How the series card should read at a glance. */
export type SeriesPhase =
  | "awaiting" // teams not both known yet
  | "upcoming" // both known, no games played (0–0)
  | "in_progress"
  | "tied"
  | "complete";

export type SeriesView = {
  bestOf: number;
  required: number;
  teamAWins: number;
  teamBWins: number;
  /** "a" | "b" | null — which side currently leads (null when tied). */
  leader: "a" | "b" | null;
  /** "a" | "b" | null — the series winner, only once required wins reached. */
  winner: "a" | "b" | null;
  complete: boolean;
  phase: SeriesPhase;
  /** Games remaining that could still be needed (for scheduling gating). */
  gamesRemaining: number;
};

export function seriesView(input: {
  bestOf: number;
  teamAWins: number;
  teamBWins: number;
  teamAKnown: boolean;
  teamBKnown: boolean;
  /**
   * Authoritative winner from the DB (`playoff_series.winner_team_id`,
   * mapped to "a"/"b"), when the caller has it. The DB's
   * `recompute_playoff_series()` also completes a series when one side is
   * mathematically uncatchable on points (ACWPL, phase-bz) — a football
   * series can draw its way through every game and never reach
   * `requiredWins`, so win-count alone can under-report completion. When
   * omitted, falls back to the pure win-count check below (basketball,
   * which never draws, always agrees with the DB either way).
   */
  dbWinner?: "a" | "b" | null;
}): SeriesView {
  const { bestOf, teamAWins, teamBWins, teamAKnown, teamBKnown, dbWinner } = input;
  const required = requiredWins(bestOf);

  const winnerFromWins: "a" | "b" | null =
    teamAWins >= required ? "a" : teamBWins >= required ? "b" : null;
  const winner: "a" | "b" | null = dbWinner !== undefined ? dbWinner : winnerFromWins;
  const complete = winner !== null;
  const leader: "a" | "b" | null =
    teamAWins > teamBWins ? "a" : teamBWins > teamAWins ? "b" : null;

  let phase: SeriesPhase;
  if (!teamAKnown || !teamBKnown) phase = "awaiting";
  else if (complete) phase = "complete";
  else if (teamAWins === 0 && teamBWins === 0) phase = "upcoming";
  else if (teamAWins === teamBWins) phase = "tied";
  else phase = "in_progress";

  const gamesRemaining = complete
    ? 0
    : bestOf - (teamAWins + teamBWins);

  return {
    bestOf,
    required,
    teamAWins,
    teamBWins,
    leader,
    winner,
    complete,
    phase,
    gamesRemaining,
  };
}

/**
 * Status headline for a series card, given the two team names.
 * e.g. "REAPERS LEAD SERIES", "SERIES TIED", "REAPERS WIN SERIES".
 */
export function seriesStatusLabel(view: SeriesView, teamAName: string, teamBName: string): string {
  if (view.phase === "awaiting") return "AWAITING QUALIFIERS";
  if (view.phase === "upcoming") return "SERIES NOT STARTED";
  if (view.complete) {
    const name = view.winner === "a" ? teamAName : teamBName;
    return `${name.toUpperCase()} WIN SERIES`;
  }
  if (view.leader === null) return "SERIES TIED";
  const name = view.leader === "a" ? teamAName : teamBName;
  return `${name.toUpperCase()} LEAD SERIES`;
}

export function bestOfLabel(bestOf: number): string {
  return bestOf === 1 ? "Single Game" : `Best of ${bestOf}`;
}

/**
 * The game number that should be scheduled next, or null when the series is
 * complete or not ready. Games are numbered from 1; the next required game is
 * simply (games played so far) + 1, capped so a decided series schedules no more.
 */
export function nextGameNumber(view: SeriesView, gamesPlayed: number, gamesScheduled: number): number | null {
  if (view.complete) return null;
  if (view.phase === "awaiting") return null;
  // Don't let the admin queue ahead of an unfinished game.
  if (gamesScheduled > gamesPlayed) return null;
  // Never schedule beyond the format length.
  if (gamesScheduled >= view.bestOf) return null;
  return gamesScheduled + 1;
}

/** Whether the admin may schedule the next game right now. */
export function canScheduleNextGame(view: SeriesView, gamesPlayed: number, gamesScheduled: number): boolean {
  return nextGameNumber(view, gamesPlayed, gamesScheduled) !== null;
}
