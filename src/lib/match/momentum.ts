import { isShootoutKick } from "@/lib/football/matchPhases";
import type { MatchEvent, Sport } from "@/lib/supabase/types";
import { scoreValueFor } from "@/lib/utils/singleGameStats";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";

/**
 * MOMENTUM / RUN-OF-PLAY
 *
 * A single honest question — "who was in control, and when did that change?" —
 * answered purely from the scoring events already in the ledger. Nothing here
 * is modelled, predicted or invented: every point on the curve is the real
 * cumulative scoreline after an actual scoring event, and the plotted value is
 * simply (home points − away points) at that moment.
 *
 * This is the data the match report already implies (quarter scores, largest
 * lead, lead changes) expressed as a shape instead of a table, so a fan can see
 * a 12–0 run or a late collapse at a glance rather than reconstructing it from
 * cells.
 *
 * Scoring and ordering mirror `computeLeadProgression` in `teamStats.ts`
 * exactly (same `scoreValueFor`, same own-goal credit flip, same
 * `reconcileMatchEvents` chronology) — the curve is a different projection of
 * the same walk, not a second implementation that could quietly disagree with
 * the real scoreboard.
 */

export type MomentumPoint = {
  /** 0 for the 0–0 origin, then 1..n for each scoring event in order. */
  index: number;
  /** The period this scoring event fell in (quarter / half / set). */
  period: number;
  /** Cumulative team scores after this event. */
  home: number;
  away: number;
  /** home − away. Positive = home in front, negative = away in front. */
  diff: number;
};

export type PeriodBoundary = { period: number; index: number };

export type Momentum = {
  /** The running scoreline, starting at a 0–0 origin. Length 1 when no scoring
   *  has happened yet (just the origin) — callers should treat that as "empty". */
  points: MomentumPoint[];
  /** Largest absolute lead either team held — the natural vertical scale. */
  maxAbsDiff: number;
  /** Final differential (home − away). */
  finalDiff: number;
  /** Index at which each period's first scoring event lands, for gridlines. */
  periodBoundaries: PeriodBoundary[];
};

export function computeMomentum({
  events,
  sport,
  homeTeamId,
  awayTeamId,
}: {
  events: MatchEvent[];
  sport: Sport;
  homeTeamId: string;
  awayTeamId: string;
}): Momentum {
  const chronological = reconcileMatchEvents(events, "asc").filter(
    e => !e.voided_at && !(sport.slug === "football" && isShootoutKick(e))
  );

  const points: MomentumPoint[] = [{ index: 0, period: 1, home: 0, away: 0, diff: 0 }];
  const periodBoundaries: PeriodBoundary[] = [];
  const seenPeriods = new Set<number>();

  let home = 0;
  let away = 0;
  let maxAbsDiff = 0;
  let i = 0;

  for (const e of chronological) {
    const value = scoreValueFor(sport, e.event_type);
    if (value === 0 || !e.team_id) continue;

    // Own goals are logged against the conceding side but credit the
    // opponent on the real scoreboard — matches computeLeadProgression.
    const isHome = e.team_id === homeTeamId;
    const isAway = e.team_id === awayTeamId;
    const creditsHome = e.event_type === "own_goal" ? isAway : isHome;
    const creditsAway = e.event_type === "own_goal" ? isHome : isAway;
    if (creditsHome) home += value;
    else if (creditsAway) away += value;
    else continue; // scored by a team not in this fixture — never happens, but never trusted either

    i += 1;
    const period = e.period ?? 1;
    if (!seenPeriods.has(period)) {
      seenPeriods.add(period);
      periodBoundaries.push({ period, index: i });
    }

    const diff = home - away;
    if (Math.abs(diff) > maxAbsDiff) maxAbsDiff = Math.abs(diff);
    points.push({ index: i, period, home, away, diff });
  }

  // The origin's displayed period should match the first real scoring period,
  // not default to 1 when the match actually opened mid-period-1 anyway — cheap
  // to backfill once the loop above knows it.
  if (points.length > 1) points[0].period = points[1].period;

  return {
    points,
    maxAbsDiff,
    finalDiff: home - away,
    periodBoundaries,
  };
}

/** True when there is at least one scoring event to draw — i.e. more than the
 *  bare 0–0 origin. Keeps the "should I render the chart" test in one place. */
export function hasMomentum(m: Momentum): boolean {
  return m.points.length > 1;
}
