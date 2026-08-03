/**
 * WIN PROBABILITY is a disclosed estimate, not a fact — these tests pin the
 * mathematical properties that make it a defensible estimate rather than a
 * fabricated-looking number: it's exactly 50/50 at a level score, strictly
 * monotonic in the real margin, grows more confident (not less) as less of
 * the game remains for a fixed margin, and stays silent for any sport or
 * match state it has no honest basis to estimate.
 */

import { describe, expect, it } from "vitest";
import type { Match, Sport } from "@/lib/supabase/types";
import { computeWinProbability } from "./winProbability";

const basketball = { slug: "basketball", periods: { count: 4, name: "quarter", duration_minutes: 10 } } as Sport;
const football = { slug: "football", periods: { count: 2, name: "half", duration_minutes: 45 } } as Sport;
const volleyball = { slug: "volleyball", periods: { count: 5, name: "set", duration_minutes: null } } as Sport;

const match = (over: Partial<Match>): Match =>
  ({
    home_score: 0,
    away_score: 0,
    current_period: 1,
    status: "live",
    ...over,
  }) as Match;

describe("computeWinProbability", () => {
  it("is exactly 50/50 at a level score, at any point in the game", () => {
    for (const period of [1, 2, 3, 4]) {
      const wp = computeWinProbability({ match: match({ current_period: period }), sport: basketball });
      // toBeCloseTo(0.5, 6): the Abramowitz-Stegun normal-CDF approximation
      // this is built on has ~1.5e-7 max error — tighter than that is testing
      // floating-point noise, not the model.
      expect(wp!.home).toBeCloseTo(0.5, 6);
      expect(wp!.away).toBeCloseTo(0.5, 6);
    }
  });

  it("home + away always sum to exactly 1", () => {
    const wp = computeWinProbability({ match: match({ home_score: 11, away_score: 4, current_period: 3 }), sport: basketball });
    expect(wp!.home + wp!.away).toBeCloseTo(1, 12);
  });

  it("favors the team with the real, larger margin — never the trailing team", () => {
    const ahead = computeWinProbability({ match: match({ home_score: 20, away_score: 10, current_period: 3 }), sport: basketball });
    const behind = computeWinProbability({ match: match({ home_score: 10, away_score: 20, current_period: 3 }), sport: basketball });
    expect(ahead!.home).toBeGreaterThan(0.5);
    expect(behind!.home).toBeLessThan(0.5);
  });

  it("is strictly monotonic in the score margin at a fixed point in the game", () => {
    const margins = [0, 2, 6, 12, 20];
    const probs = margins.map(
      (m) => computeWinProbability({ match: match({ home_score: m, away_score: 0, current_period: 2 }), sport: basketball })!.home
    );
    for (let i = 1; i < probs.length; i++) expect(probs[i]).toBeGreaterThan(probs[i - 1]);
  });

  it("is symmetric: swapping the scores flips the probability", () => {
    const wp = computeWinProbability({ match: match({ home_score: 15, away_score: 9, current_period: 3 }), sport: basketball });
    const swapped = computeWinProbability({ match: match({ home_score: 9, away_score: 15, current_period: 3 }), sport: basketball });
    expect(wp!.home).toBeCloseTo(swapped!.away, 10);
    expect(wp!.away).toBeCloseTo(swapped!.home, 10);
  });

  it("grows MORE confident, not less, as less of the game remains for a fixed margin", () => {
    // Same 6-point lead, earlier vs later in the game — a real win-probability
    // curve tightens toward the eventual result as time runs out.
    const early = computeWinProbability({ match: match({ home_score: 6, away_score: 0, current_period: 1 }), sport: basketball });
    const late = computeWinProbability({ match: match({ home_score: 6, away_score: 0, current_period: 4 }), sport: basketball });
    expect(late!.home).toBeGreaterThan(early!.home);
  });

  it("never claims false certainty even deep into the final period", () => {
    const wp = computeWinProbability({ match: match({ home_score: 30, away_score: 0, current_period: 4 }), sport: basketball });
    expect(wp!.home).toBeLessThan(1);
    expect(wp!.home).toBeGreaterThan(0);
  });

  it("stays silent (null) for a sport with no disclosed model", () => {
    expect(computeWinProbability({ match: match({}), sport: football })).toBeNull();
    expect(computeWinProbability({ match: match({}), sport: volleyball })).toBeNull();
  });

  it("stays silent (null) for a match that isn't live", () => {
    expect(computeWinProbability({ match: match({ status: "scheduled" }), sport: basketball })).toBeNull();
    expect(computeWinProbability({ match: match({ status: "finished", home_score: 40, away_score: 30 }), sport: basketball })).toBeNull();
  });

  it("treats halftime as still-live (an honest in-progress state)", () => {
    expect(computeWinProbability({ match: match({ status: "halftime", home_score: 20, away_score: 15 }), sport: basketball })).not.toBeNull();
  });
});
