/**
 * Football match rating — pure, transparent, position-aware.
 *
 * Every rating is a baseline of 6.0 plus a list of explainable deltas, so the
 * UI can always show WHY a player scored what they scored. Only statistics
 * Fenrix actually records are used: goals, assists, shots, shots on target,
 * tackles, interceptions, saves, cards, and (for keepers and defenders) the
 * team's clean sheet / goals conceded. Clearances and blocks are deliberately
 * absent — there is no event type for them, and inventing one would fabricate
 * data rather than measure it.
 *
 * Two guards keep the number honest:
 *   • Diminishing caps on repeatable actions, so a defender cannot farm a 10
 *     out of tackles alone and a hat-trick does not run away with the scale.
 *   • A minutes-confidence dampener, so a 5-minute cameo with one good action
 *     lands near the baseline instead of topping the match.
 */

import type { PositionFamily } from "@/lib/football/position";

export type RatingContribution = {
  label: string;
  /** Signed points contributed BEFORE the minutes dampener. */
  delta: number;
};

export type FootballRating = {
  /** 0.0–10.0 to one decimal, or null when the player did not play. */
  rating: number | null;
  contributions: RatingContribution[];
  minutesPlayed: number;
  /** 0.3–1: how much the raw delta was trusted, given minutes played. */
  confidence: number;
};

export type FootballRatingInput = {
  family: PositionFamily | null;
  minutesPlayed: number;
  matchLengthMinutes: number;
  /** False for an unused substitute — no rating is produced. */
  isAppearance: boolean;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  tackles: number;
  interceptions: number;
  /** Defensive clearances. Optional so existing callers keep compiling. */
  clearances?: number;
  saves: number;
  yellowCards: number;
  redCards: number;
  ownGoals: number;
  /** Team conceded nothing and this player was involved. */
  cleanSheet: boolean;
  /** Goals the player's team conceded across the match. */
  goalsConceded: number;
};

const BASELINE = 6;

/** Per-family weights. Rarer contributions from a position are worth more:
 *  a goal means more from a centre-back than from a striker. */
const WEIGHTS: Record<PositionFamily, {
  goal: number;
  assist: number;
  shotOnTarget: number;
  shot: number;
  tackle: number;
  interception: number;
  clearance: number;
  save: number;
  cleanSheet: number;
  goalConceded: number;
}> = {
  FW: { goal: 1.0, assist: 0.7, shotOnTarget: 0.2, shot: 0.05, tackle: 0.15, interception: 0.15, clearance: 0.05, save: 0, cleanSheet: 0, goalConceded: 0 },
  MF: { goal: 1.3, assist: 0.9, shotOnTarget: 0.2, shot: 0.05, tackle: 0.3, interception: 0.3, clearance: 0.1, save: 0, cleanSheet: 0, goalConceded: 0 },
  DF: { goal: 1.8, assist: 1.0, shotOnTarget: 0.2, shot: 0.05, tackle: 0.35, interception: 0.3, clearance: 0.15, save: 0, cleanSheet: 0.7, goalConceded: 0 },
  GK: { goal: 2.5, assist: 1.3, shotOnTarget: 0.2, shot: 0.05, tackle: 0.15, interception: 0.1, clearance: 0.1, save: 0.35, cleanSheet: 1.0, goalConceded: -0.4 },
};

/** A player with no recognisable position is scored on the midfield curve —
 *  the most neutral of the four, with no keeper or defensive bonuses. */
const DEFAULT_FAMILY: PositionFamily = "MF";

const YELLOW_CARD = -0.6;
const RED_CARD = -2;
const OWN_GOAL = -1.5;
/** A sending-off caps the match rating however well the player had played. */
const RED_CARD_CEILING = 4;
/** Minimum minutes before a defender's share of the clean sheet counts. */
const CLEAN_SHEET_MIN_MINUTES = 60;

const CAP_SHOTS_ON_TARGET = 0.6;
const CAP_SHOTS = 0.3;
const CAP_TACKLES = 2.1;
const CAP_INTERCEPTIONS = 1.8;
const CAP_CLEARANCES = 1.2;
const CAP_SAVES = 2.5;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function computeFootballRating(input: FootballRatingInput): FootballRating {
  const family = input.family ?? DEFAULT_FAMILY;
  const w = WEIGHTS[family];

  if (!input.isAppearance || input.minutesPlayed <= 0) {
    return { rating: null, contributions: [], minutesPlayed: 0, confidence: 0 };
  }

  const contributions: RatingContribution[] = [];
  const add = (label: string, delta: number) => {
    if (delta !== 0) contributions.push({ label, delta: round1(delta) });
  };

  // Goals: the third and subsequent goals count half, so a rout doesn't
  // swamp every other part of the performance.
  if (input.goals > 0) {
    const full = Math.min(input.goals, 2);
    const extra = Math.max(0, input.goals - 2);
    add(input.goals === 1 ? "Goal" : `Goals (${input.goals})`, (full + extra * 0.5) * w.goal);
  }

  add(input.assists === 1 ? "Assist" : `Assists (${input.assists})`, input.assists * w.assist);

  // Shots that did NOT score — goals are already rewarded above, so counting
  // their shot too would pay twice for the same action.
  const nonScoringOnTarget = Math.max(0, input.shotsOnTarget - input.goals);
  const otherAttempts = Math.max(0, input.shots - input.shotsOnTarget);
  add(
    `Shots on target (${nonScoringOnTarget})`,
    Math.min(nonScoringOnTarget * w.shotOnTarget, CAP_SHOTS_ON_TARGET)
  );
  add(`Shots (${otherAttempts})`, Math.min(otherAttempts * w.shot, CAP_SHOTS));

  add(`Tackles (${input.tackles})`, Math.min(input.tackles * w.tackle, CAP_TACKLES));
  add(
    `Interceptions (${input.interceptions})`,
    Math.min(input.interceptions * w.interception, CAP_INTERCEPTIONS)
  );

  const clearances = input.clearances ?? 0;
  add(`Clearances (${clearances})`, Math.min(clearances * w.clearance, CAP_CLEARANCES));

  if (w.save > 0) {
    add(`Saves (${input.saves})`, Math.min(input.saves * w.save, CAP_SAVES));
  }

  if (input.cleanSheet && w.cleanSheet > 0) {
    const qualifies = family === "GK" || input.minutesPlayed >= CLEAN_SHEET_MIN_MINUTES;
    if (qualifies) add("Clean sheet", w.cleanSheet);
  }

  if (w.goalConceded < 0 && input.goalsConceded > 0) {
    add(`Goals conceded (${input.goalsConceded})`, input.goalsConceded * w.goalConceded);
  }

  add(`Yellow card${input.yellowCards > 1 ? `s (${input.yellowCards})` : ""}`, input.yellowCards * YELLOW_CARD);
  add(`Red card${input.redCards > 1 ? `s (${input.redCards})` : ""}`, input.redCards * RED_CARD);
  add(`Own goal${input.ownGoals > 1 ? `s (${input.ownGoals})` : ""}`, input.ownGoals * OWN_GOAL);

  const rawDelta = contributions.reduce((sum, c) => sum + c.delta, 0);

  // Credibility of the sample. sqrt keeps a half-match meaningful (~0.71)
  // while a brief cameo is heavily discounted; the 0.3 floor means a red card
  // in the 2nd minute still hurts.
  const confidence = clamp(
    Math.sqrt(input.minutesPlayed / Math.max(1, input.matchLengthMinutes)),
    0.3,
    1
  );

  let rating = clamp(BASELINE + rawDelta * confidence, 0, 10);
  if (input.redCards > 0) rating = Math.min(rating, RED_CARD_CEILING);

  return {
    rating: round1(rating),
    contributions,
    minutesPlayed: input.minutesPlayed,
    confidence: Math.round(confidence * 100) / 100,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Display tone for a rating badge, matching Fenrix's stat-cell conventions. */
export function ratingTone(rating: number): "elite" | "good" | "average" | "poor" {
  if (rating >= 8) return "elite";
  if (rating >= 7) return "good";
  if (rating >= 5.5) return "average";
  return "poor";
}
