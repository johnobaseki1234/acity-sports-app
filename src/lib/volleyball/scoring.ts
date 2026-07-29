// ============================================================
// Volleyball scoring rules + rally classification — pure.
// ============================================================
// Every rally ends in exactly one point. The dedicated console stamps each
// rally event with `details.point_to` ("home"|"away") so the set score is an
// unambiguous tally, independent of how the point was won. This module holds
// the rules that decide, for a given quick-event, which side that point goes
// to (positive skills → the acting team; faults/errors → the opponent).
// ============================================================

import type { Side } from "./rotation";

export const POINTS_TO_WIN_SET = 25;
export const POINTS_TO_WIN_DECIDER = 15; // deciding 5th set is to 15
export const WIN_MARGIN = 2;
export const SETS_TO_WIN_MATCH = 3; // best of 5
export const MAX_SETS = 5;
export const TIMEOUTS_PER_SET = 2; // FIVB
export const SUBS_PER_SET = 6; // FIVB indoor

/** Terminal skills that score for the team performing them. */
export const POINT_FOR_ACTING = new Set(["ace", "kill", "block", "point"]);

/** Faults/errors that hand the point to the opponent. */
export const POINT_FOR_OPPONENT = new Set([
  "attack_error",
  "service_error",
  "reception_error",
  "ball_handling_error",
  "net_fault",
  "foot_fault",
  "rotation_fault",
  "double_contact",
]);

export type ScoringClass = "acting" | "opponent" | "none";

export function scoringClass(eventType: string): ScoringClass {
  if (POINT_FOR_ACTING.has(eventType)) return "acting";
  if (POINT_FOR_OPPONENT.has(eventType)) return "opponent";
  return "none";
}

/** Which side receives the point for an event performed by `actingSide`. */
export function pointToFor(eventType: string, actingSide: Side): Side | null {
  const cls = scoringClass(eventType);
  if (cls === "acting") return actingSide;
  if (cls === "opponent") return actingSide === "home" ? "away" : "home";
  return null;
}

export type SetScore = { home: number; away: number };

/** Tally a set's point stream into a running score. */
export function computeSetScore(points: Side[]): SetScore {
  let home = 0;
  let away = 0;
  for (const p of points) {
    if (p === "home") home++;
    else away++;
  }
  return { home, away };
}

/** Winner of a set given its final points, or null if still in progress. */
export function setResult(home: number, away: number, isDecider: boolean): Side | null {
  const target = isDecider ? POINTS_TO_WIN_DECIDER : POINTS_TO_WIN_SET;
  if (home >= target && home - away >= WIN_MARGIN) return "home";
  if (away >= target && away - home >= WIN_MARGIN) return "away";
  return null;
}

/** True when this set is the deciding set (both teams already won 2). */
export function isDecidingSet(homeSetsWon: number, awaySetsWon: number): boolean {
  return homeSetsWon === SETS_TO_WIN_MATCH - 1 && awaySetsWon === SETS_TO_WIN_MATCH - 1;
}

/** Match winner given sets won, or null if the match is still live. */
export function matchWinner(homeSetsWon: number, awaySetsWon: number): Side | null {
  if (homeSetsWon >= SETS_TO_WIN_MATCH) return "home";
  if (awaySetsWon >= SETS_TO_WIN_MATCH) return "away";
  return null;
}

/** At set/deciding point? (one point away from taking the set). */
export function isSetPoint(home: number, away: number, isDecider: boolean): Side | null {
  const target = isDecider ? POINTS_TO_WIN_DECIDER : POINTS_TO_WIN_SET;
  if (home + 1 >= target && home + 1 - away >= WIN_MARGIN) return "home";
  if (away + 1 >= target && away + 1 - home >= WIN_MARGIN) return "away";
  return null;
}
