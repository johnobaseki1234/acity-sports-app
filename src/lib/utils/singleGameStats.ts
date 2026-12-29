import type { MatchEvent, Sport } from "@/lib/supabase/types";
import { ZONE_COUNT } from "@/lib/utils/courtZones";
import { isShootoutKick } from "@/lib/football/matchPhases";

export type SingleGameStats = {
  score: number;
  assists: number;
  blocks: number;
  steals: number;
  saves: number;
  fouls: number;
  // NCAA shooting splits — derived from the made/missed event pairs the
  // scorer console already logs (points_2/missed_2pt, points_3/missed_3pt,
  // free_throw_made/free_throw_missed). No schema change required.
  fgMade: number;
  fgAttempted: number;
  threeMade: number;
  threeAttempted: number;
  ftMade: number;
  ftAttempted: number;
  reboundsOff: number;
  reboundsDef: number;
  reboundsUnclassified: number; // legacy "rebound" events logged before the O/D split
  turnovers: number;
  // Football (ACFL) box-score telemetry.
  shots: number;
  shotsOnTarget: number;
  /** Attempts stopped by an outfield defender before reaching the keeper.
   *  Counted as a shot, but NOT as a shot on target. */
  shotsBlocked: number;
  shotsOffTarget: number;
  tackles: number;
  interceptions: number;
  clearances: number;
  // Card counts kept separate from `fouls`, which pools basketball's foul
  // events with football's cards — the rating engine weights them differently.
  yellowCards: number;
  redCards: number;
};

export const FOUL_EVENT_TYPES = ["foul", "technical_foul", "yellow_card", "red_card"];

/**
 * The authoritative points value for a scoring event. `event_types[].score_value`
 * is the primary source, but falls back to `sport.scoring_rules` — the same
 * column the DB trigger uses to compute match totals — for datasets where
 * the event_types config was edited without also setting score_value.
 */
export function scoreValueFor(sport: Sport, eventType: string): number {
  const config = sport.event_types.find((e) => e.type === eventType);
  if (config?.score_value) return config.score_value;
  if (!config?.affects_score) return 0;
  return sport.scoring_rules?.[eventType] ?? 0;
}

export const EMPTY_GAME_STATS: SingleGameStats = {
  score: 0,
  assists: 0,
  blocks: 0,
  steals: 0,
  saves: 0,
  fouls: 0,
  fgMade: 0,
  fgAttempted: 0,
  threeMade: 0,
  threeAttempted: 0,
  ftMade: 0,
  ftAttempted: 0,
  reboundsOff: 0,
  reboundsDef: 0,
  reboundsUnclassified: 0,
  turnovers: 0,
  shots: 0,
  shotsOnTarget: 0,
  shotsBlocked: 0,
  shotsOffTarget: 0,
  tackles: 0,
  interceptions: 0,
  clearances: 0,
  yellowCards: 0,
  redCards: 0,
};

export function computeSingleGameStats(
  playerId: string,
  events: MatchEvent[],
  sport: Sport
): SingleGameStats {
  const stats: SingleGameStats = { ...EMPTY_GAME_STATS };

  for (const ev of events) {
    if (ev.voided_at) continue; // voided ledger rows never count
    if (sport.slug === "football" && isShootoutKick(ev)) continue;
    if (ev.assist_player_id === playerId) stats.assists++;
    if (ev.player_id !== playerId) continue;

    // Own goals put the ball in the scorer's own net — the point goes to the
    // opponent's total, so it's never counted as this player's personal goal.
    if (ev.event_type !== "own_goal") stats.score += scoreValueFor(sport, ev.event_type);
    if (ev.event_type === "assist") stats.assists++;
    if (ev.event_type === "block") stats.blocks++;
    if (ev.event_type === "steal") stats.steals++;
    if (ev.event_type === "save") stats.saves++;
    if (ev.event_type === "turnover") stats.turnovers++;
    if (FOUL_EVENT_TYPES.includes(ev.event_type)) stats.fouls++;

    switch (ev.event_type) {
      case "points_2":
        stats.fgMade++;
        stats.fgAttempted++;
        break;
      case "missed_2pt":
        stats.fgAttempted++;
        break;
      case "points_3":
        stats.fgMade++;
        stats.fgAttempted++;
        stats.threeMade++;
        stats.threeAttempted++;
        break;
      case "missed_3pt":
        stats.fgAttempted++;
        stats.threeAttempted++;
        break;
      case "free_throw_made":
        stats.ftMade++;
        stats.ftAttempted++;
        break;
      case "free_throw_missed":
        stats.ftAttempted++;
        break;
      case "rebound_offensive":
        stats.reboundsOff++;
        break;
      case "rebound_defensive":
        stats.reboundsDef++;
        break;
      case "rebound":
        stats.reboundsUnclassified++;
        break;
      // A converted chance is itself a shot that hit the target, so a goal
      // counts toward Shots and Shots on Target as well as the goal tally.
      // `own_goal` is deliberately absent — it is never the scorer's attempt.
      case "goal":
      case "penalty_scored":
        stats.shots++;
        stats.shotsOnTarget++;
        break;
      case "shot_on_target":
        stats.shots++;
        stats.shotsOnTarget++;
        break;
      // "shot" is legacy; the console now logs shot_missed for off-target.
      case "shot":
      case "shot_missed":
      case "penalty_miss":
      case "penalty_missed":
        stats.shots++;
        stats.shotsOffTarget++;
        break;
      // Stopped by an outfield defender: a shot, but it never tested the
      // keeper, so by convention it is NOT a shot on target. Recorded against
      // the SHOOTER — the blocking defender is not credited here, and this is
      // never a tackle or an interception.
      case "shot_blocked":
        stats.shots++;
        stats.shotsBlocked++;
        break;
      // "tackle_won" is legacy; the live event config writes "tackle".
      case "tackle":
      case "tackle_won":
        stats.tackles++;
        break;
      case "interception":
        stats.interceptions++;
        break;
      case "clearance":
        stats.clearances++;
        break;
      case "yellow_card":
        stats.yellowCards++;
        break;
      case "red_card":
        stats.redCards++;
        break;
    }
  }

  return stats;
}

export function totalRebounds(stats: SingleGameStats): number {
  return stats.reboundsOff + stats.reboundsDef + stats.reboundsUnclassified;
}

export function pct(made: number, attempted: number): number {
  if (!attempted) return 0;
  return Math.round((made / attempted) * 1000) / 10;
}

/**
 * Effective field goal % — standard shooting-efficiency metric that credits a
 * three-pointer with the extra point it is worth: (FGM + 0.5·3PM) / FGA.
 *
 * Pure derivation from the made/missed shot pairs already in the ledger; no
 * new event type is needed. Returns `null` (not 0) when the team took no field
 * goal attempt, so the Match Centre can drop the row rather than show a fake 0%.
 */
export function effectiveFgPct(stats: SingleGameStats): number | null {
  if (stats.fgAttempted <= 0) return null;
  return Math.round(((stats.fgMade + 0.5 * stats.threeMade) / stats.fgAttempted) * 1000) / 10;
}

/**
 * True shooting % — points per scoring possession, the metric that folds free
 * throws and threes into one efficiency number: PTS / (2·(FGA + 0.44·FTA)).
 * 0.44 is the league-standard estimate of the share of FTAs that end a
 * possession. Null when there were no shot or free-throw attempts at all.
 */
export function trueShootingPct(stats: SingleGameStats): number | null {
  const denom = 2 * (stats.fgAttempted + 0.44 * stats.ftAttempted);
  if (denom <= 0) return null;
  return Math.round((stats.score / denom) * 1000) / 10;
}

/**
 * Real shot-zone telemetry for a player, aggregated from match_events whose
 * `details.zone` was captured live in the scorer console. Only counts shots
 * that carry real zone data — never fabricates a distribution.
 */
export type ZoneTally = { made: number; attempts: number };

/** Minimal event shape the zone reader needs — works for live match rows and season history alike. */
export type ZoneEvent = Pick<MatchEvent, "player_id" | "event_type" | "details" | "voided_at">;

export function computeZoneTelemetry(
  playerId: string,
  events: readonly ZoneEvent[]
): ZoneTally[] {
  const tallies: ZoneTally[] = Array.from({ length: ZONE_COUNT }, () => ({ made: 0, attempts: 0 }));

  for (const ev of events) {
    if (ev.voided_at) continue;
    if (ev.player_id !== playerId) continue;
    const zone = (ev.details as { zone?: number } | null)?.zone;
    if (zone === undefined || zone === null || zone < 0 || zone >= ZONE_COUNT) continue;

    if (ev.event_type === "points_2" || ev.event_type === "points_3") {
      tallies[zone].made++;
      tallies[zone].attempts++;
    } else if (ev.event_type === "missed_2pt" || ev.event_type === "missed_3pt") {
      tallies[zone].attempts++;
    }
  }

  return tallies;
}

export function hasRealZoneData(tallies: ZoneTally[]): boolean {
  return tallies.some((t) => t.attempts > 0);
}
