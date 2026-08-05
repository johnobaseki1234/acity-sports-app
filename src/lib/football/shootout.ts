// ============================================================
// Football penalty shootout — pure state machine.
// ============================================================
// Knockout ties that finish level (and, for two-legged ties, level on
// aggregate) are decided from the spot. Before this existed, a drawn cup tie
// simply stopped and waited for an admin to resolve it by hand — the bracket
// trigger returns without advancing anyone when scores are equal.
//
// Every kick is an ordinary ledger event (`shootout_goal` / `shootout_miss`),
// so a shootout inherits void/restore/undo for free and the tally is derived,
// never stored by the client. Deliberately NOT in `scoring_rules`: a shootout
// does not change the match score (a 1-1 draw won 4-2 on penalties is still
// recorded as 1-1), and shootout conversions are not career goals — that is
// the universal football convention, and both fall out automatically because
// the score trigger and `player_stats` only count the types they know.
// ============================================================

export type ShootoutSide = "home" | "away";

export type ShootoutKick = {
  side: ShootoutSide;
  scored: boolean;
};

/** FIFA: five kicks each before sudden death. */
export const REGULATION_KICKS = 5;

export type ShootoutState = {
  homeScore: number;
  awayScore: number;
  homeKicks: number;
  awayKicks: number;
  /** Which side takes the next kick, or null once the shootout is decided. */
  nextKicker: ShootoutSide | null;
  /** True once both sides have used their five regulation kicks and are level. */
  inSuddenDeath: boolean;
  isComplete: boolean;
  winner: ShootoutSide | null;
};

/**
 * Replays a shootout's kick stream into its current state.
 *
 * `kicks` must be in the order they were taken. Sides strictly alternate, so
 * the caller only supplies who kicked first (the coin toss) — the next kicker
 * is derived, never trusted from input, which keeps a void/restore of a
 * mid-shootout kick from desynchronising whose turn it is.
 */
export function computeShootoutState(
  kicks: ShootoutKick[],
  firstKicker: ShootoutSide = "home"
): ShootoutState {
  const second: ShootoutSide = firstKicker === "home" ? "away" : "home";

  let homeScore = 0;
  let awayScore = 0;
  let homeKicks = 0;
  let awayKicks = 0;

  for (const kick of kicks) {
    if (kick.side === "home") {
      homeKicks += 1;
      if (kick.scored) homeScore += 1;
    } else {
      awayKicks += 1;
      if (kick.scored) awayScore += 1;
    }

    const decided = decide(homeScore, awayScore, homeKicks, awayKicks);
    if (decided) {
      return {
        homeScore,
        awayScore,
        homeKicks,
        awayKicks,
        nextKicker: null,
        inSuddenDeath: bothPastRegulation(homeKicks, awayKicks),
        isComplete: true,
        winner: decided,
      };
    }
  }

  const totalKicks = homeKicks + awayKicks;
  const nextKicker: ShootoutSide = totalKicks % 2 === 0 ? firstKicker : second;

  return {
    homeScore,
    awayScore,
    homeKicks,
    awayKicks,
    nextKicker,
    inSuddenDeath: bothPastRegulation(homeKicks, awayKicks),
    isComplete: false,
    winner: null,
  };
}

function bothPastRegulation(homeKicks: number, awayKicks: number): boolean {
  return homeKicks >= REGULATION_KICKS && awayKicks >= REGULATION_KICKS;
}

/**
 * Winner if the shootout is mathematically over after this kick, else null.
 *
 * Two ways to finish:
 *  • During the first five, one side's lead exceeds what the other can still
 *    reach with its remaining kicks (the "3-0 after three, it's over" case) —
 *    this is why a shootout rarely runs the full ten kicks.
 *  • In sudden death, both sides have taken the same number of kicks (>=5)
 *    and one is ahead.
 */
function decide(
  homeScore: number,
  awayScore: number,
  homeKicks: number,
  awayKicks: number
): ShootoutSide | null {
  if (bothPastRegulation(homeKicks, awayKicks)) {
    if (homeKicks !== awayKicks) return null; // mid-pair, the round isn't over
    if (homeScore > awayScore) return "home";
    if (awayScore > homeScore) return "away";
    return null;
  }

  const homeRemaining = Math.max(0, REGULATION_KICKS - homeKicks);
  const awayRemaining = Math.max(0, REGULATION_KICKS - awayKicks);

  if (homeScore > awayScore + awayRemaining) return "home";
  if (awayScore > homeScore + homeRemaining) return "away";
  return null;
}

/** Short scoreline for display, e.g. "4-2". */
export function shootoutScoreline(state: Pick<ShootoutState, "homeScore" | "awayScore">): string {
  return `${state.homeScore}-${state.awayScore}`;
}
