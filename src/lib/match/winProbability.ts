import type { Match, Sport } from "@/lib/supabase/types";

/**
 * WIN PROBABILITY — a disclosed ESTIMATE, never presented as a certainty.
 *
 * Built on the same technique public win-probability models (nflfastR, hoopR,
 * and similar) use: a team's final score margin, given the current margin and
 * how much of the game is left, is approximately normally distributed around
 * today's margin, with variance shrinking toward zero as time runs out. That
 * is genuinely how the maths works for a sport with frequent, continuous
 * scoring — it is not a trained model and does not need one.
 *
 * The one unavoidable modelling assumption is `FULL_GAME_SD` — the spread of
 * a full game's final margin. Nobody has calibrated that against real Fenrix
 * results yet (too few games have been played to fit one), so it is set from
 * a conventional value for competitive amateur basketball rather than fit to
 * this league's own data. That assumption is named here, in one place, so it
 * can be replaced with a real calibration the moment Fenrix has enough
 * finished games to compute one — and the UI caption discloses that this is
 * an estimate rather than implying a precision the data doesn't support.
 *
 * Deliberately basketball-only. Frequent, continuous scoring is what makes a
 * margin/time normal-approximation reasonable; football's rare, discrete
 * goals need a different (Poisson-based) model this does not attempt, and
 * volleyball's live surface isn't built out enough yet to be worth it either.
 */

/** Full-game standard deviation of the final margin, in the sport's own
 *  scoring units. A sport with no entry here has no disclosed model. */
const FULL_GAME_SD: Record<string, number> = {
  basketball: 12, // points
};

export type WinProbability = {
  /** Home team's probability of winning, 0..1. */
  home: number;
  /** Always `1 - home` — kept as a field so callers never have to compute it. */
  away: number;
};

/**
 * Standard normal CDF via the Abramowitz & Stegun 7.1.26 approximation
 * (max error ~1.5e-7). Kept dependency-free rather than pulling in a stats
 * library for one function.
 */
function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const y = 1 - poly * Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

/**
 * `null` return means "say nothing" — no disclosed model for this sport, or
 * the match isn't live, so there is nothing honest to estimate.
 */
export function computeWinProbability({
  match,
  sport,
}: {
  match: Pick<Match, "home_score" | "away_score" | "current_period" | "status">;
  sport: Pick<Sport, "slug" | "periods">;
}): WinProbability | null {
  const sd = FULL_GAME_SD[sport.slug];
  if (!sd) return null;
  if (match.status !== "live" && match.status !== "halftime") return null;

  const periodCount = sport.periods?.count ?? 4;
  const period = Math.min(Math.max(match.current_period, 1), periodCount);
  // Coarse by design: Fenrix deliberately doesn't expose a live game clock to
  // fans (see MatchHeader — "a wall-time counter drifts from real game time
  // and misleads"), so "time remaining" only has quarter-level resolution
  // here, not minutes. A floor keeps the estimate from collapsing to a false
  // certainty in the closing seconds of the last period, where the true
  // outcome is still genuinely uncertain at a few points' margin.
  const fractionRemaining = Math.max((periodCount - period + 1) / periodCount, 0.05);

  const margin = match.home_score - match.away_score;
  const z = margin / (sd * Math.sqrt(fractionRemaining));
  const home = normalCdf(z);

  return { home, away: 1 - home };
}
