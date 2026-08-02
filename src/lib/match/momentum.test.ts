/**
 * MOMENTUM is a pure re-expression of the scoreline — never a model.
 *
 * These tests pin the contract that makes the chart trustworthy: it counts
 * exactly what the score counts (voided rows and non-scoring events leave no
 * trace, own goals credit the opponent exactly as `computeLeadProgression`
 * does), it orders by the same reconciled chronology the rest of the app
 * trusts, and the final point on the curve always equals the real final
 * differential.
 */

import { describe, expect, it } from "vitest";
import type { MatchEvent, Sport } from "@/lib/supabase/types";
import { computeMomentum, hasMomentum } from "./momentum";

const HOME = "team-home";
const AWAY = "team-away";

// Basketball-shaped sport: a made 2 is worth 2, a 3 worth 3, a free throw 1;
// misses/rebounds/fouls affect nothing.
const basketball = {
  slug: "basketball",
  scoring_rules: { two_points: 2, three_points: 3, free_throw: 1 },
  event_types: [
    { type: "two_points", label: "2PT", affects_score: true, requires_player: true, color: "green" },
    { type: "three_points", label: "3PT", affects_score: true, requires_player: true, color: "green" },
    { type: "free_throw", label: "FT", affects_score: true, requires_player: true, color: "green" },
    { type: "rebound", label: "Rebound", affects_score: false, requires_player: true, color: "gray" },
    { type: "foul", label: "Foul", affects_score: false, requires_player: true, color: "yellow" },
    { type: "missed_2pt", label: "Missed 2PT", affects_score: false, requires_player: true, color: "gray" },
  ],
} as unknown as Sport;

// Football-shaped sport, own_goal included — the case that actually broke a
// naive "credit event.team_id" implementation.
const football = {
  slug: "football",
  scoring_rules: { goal: 1, own_goal: 1 },
  event_types: [
    { type: "goal", label: "Goal", affects_score: true, requires_player: true, color: "green" },
    { type: "own_goal", label: "Own Goal", affects_score: true, requires_player: true, color: "red" },
  ],
} as unknown as Sport;

let seq = 0;
const ev = (over: Partial<MatchEvent>): MatchEvent =>
  ({
    id: `e${String(seq).padStart(3, "0")}`,
    match_id: "m1",
    sequence: ++seq,
    event_type: "two_points",
    team_id: HOME,
    player_id: null,
    assist_player_id: null,
    period: 1,
    match_minute: null,
    voided_at: null,
    details: null,
    created_at: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
    ...over,
  }) as unknown as MatchEvent;

const run = (events: MatchEvent[], sport: Sport = basketball) =>
  computeMomentum({ events, sport, homeTeamId: HOME, awayTeamId: AWAY });

describe("computeMomentum", () => {
  it("starts at a 0–0 origin and is empty with no scoring", () => {
    const m = run([]);
    expect(m.points).toEqual([{ index: 0, period: 1, home: 0, away: 0, diff: 0 }]);
    expect(hasMomentum(m)).toBe(false);
    expect(m.finalDiff).toBe(0);
    expect(m.maxAbsDiff).toBe(0);
  });

  it("plots the running differential after each scoring event", () => {
    const m = run([
      ev({ event_type: "three_points", team_id: HOME }), // 3–0
      ev({ event_type: "two_points", team_id: AWAY }), //   3–2
      ev({ event_type: "two_points", team_id: AWAY }), //   3–4
    ]);
    expect(m.points.map((p) => p.diff)).toEqual([0, 3, 1, -1]);
    expect(m.points.at(-1)).toMatchObject({ home: 3, away: 4, diff: -1 });
    expect(m.finalDiff).toBe(-1);
    expect(hasMomentum(m)).toBe(true);
  });

  it("tracks the largest lead either team held as maxAbsDiff", () => {
    const m = run([
      ev({ event_type: "three_points", team_id: HOME }), //  +3
      ev({ event_type: "three_points", team_id: HOME }), //  +6  (peak home)
      ev({ event_type: "two_points", team_id: AWAY }), //    +4
      ev({ event_type: "three_points", team_id: AWAY }), //  +1
      ev({ event_type: "three_points", team_id: AWAY }), //  -2
    ]);
    expect(m.maxAbsDiff).toBe(6);
    expect(m.finalDiff).toBe(-2);
  });

  it("ignores voided rows exactly as the scoreline does", () => {
    const clean = run([
      ev({ event_type: "two_points", team_id: HOME }),
      ev({ event_type: "three_points", team_id: AWAY }),
    ]);
    const withVoid = run([
      ev({ event_type: "two_points", team_id: HOME }),
      ev({ event_type: "three_points", team_id: AWAY }),
      ev({ event_type: "three_points", team_id: HOME, voided_at: new Date().toISOString() }),
    ]);
    expect(withVoid.points).toEqual(clean.points);
    expect(withVoid.finalDiff).toBe(clean.finalDiff);
  });

  it("ignores non-scoring events (misses, rebounds, fouls)", () => {
    const m = run([
      ev({ event_type: "two_points", team_id: HOME }),
      ev({ event_type: "rebound", team_id: AWAY }),
      ev({ event_type: "foul", team_id: HOME }),
      ev({ event_type: "missed_2pt", team_id: AWAY }),
    ]);
    expect(m.points).toHaveLength(2); // origin + the one make
    expect(m.finalDiff).toBe(2);
  });

  it("ignores points scored by a team not in the match", () => {
    const m = run([
      ev({ event_type: "two_points", team_id: HOME }),
      ev({ event_type: "two_points", team_id: "team-elsewhere" }),
    ]);
    expect(m.finalDiff).toBe(2);
    expect(m.points).toHaveLength(2);
  });

  it("orders by reconciled chronology, not fetch order", () => {
    const first = ev({ event_type: "three_points", team_id: HOME, sequence: 1 });
    const second = ev({ event_type: "two_points", team_id: AWAY, sequence: 2 });
    const third = ev({ event_type: "two_points", team_id: AWAY, sequence: 3 });
    // Deliberately shuffled input.
    const m = run([third, first, second]);
    expect(m.points.map((p) => p.diff)).toEqual([0, 3, 1, -1]);
  });

  it("records the index at which each period first scores, for gridlines", () => {
    const m = run([
      ev({ event_type: "two_points", team_id: HOME, period: 1 }),
      ev({ event_type: "two_points", team_id: AWAY, period: 1 }),
      ev({ event_type: "three_points", team_id: HOME, period: 2 }),
    ]);
    expect(m.periodBoundaries).toEqual([
      { period: 1, index: 1 },
      { period: 2, index: 3 },
    ]);
  });

  it("credits an own goal to the OPPONENT, matching the real scoreboard", () => {
    // Away concedes an own goal — this must count for HOME, not AWAY, exactly
    // like computeLeadProgression. A naive "credit event.team_id" reading
    // would silently draw a curve that disagrees with the scoreline.
    const m = run(
      [
        ev({ event_type: "goal", team_id: HOME, period: 1 }), // 1–0
        ev({ event_type: "own_goal", team_id: AWAY, period: 1 }), // scored by AWAY's own player, credits HOME: 2–0
      ],
      football
    );
    expect(m.points.at(-1)).toMatchObject({ home: 2, away: 0, diff: 2 });
    expect(m.finalDiff).toBe(2);
  });
});
