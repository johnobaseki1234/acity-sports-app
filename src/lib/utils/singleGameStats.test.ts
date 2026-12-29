import { describe, expect, it } from "vitest";
import {
  computeSingleGameStats,
  effectiveFgPct,
  trueShootingPct,
  EMPTY_GAME_STATS,
  type SingleGameStats,
} from "./singleGameStats";
import type { MatchEvent, Sport } from "@/lib/supabase/types";

const football = {
  slug: "football",
  scoring_rules: { goal: 1, own_goal: 1, penalty_scored: 1 },
  event_types: [
    { type: "goal", label: "Goal", affects_score: true, color: "green" },
    { type: "own_goal", label: "Own Goal", affects_score: true, color: "red" },
    { type: "penalty_scored", label: "Penalty Goal", affects_score: true, color: "green" },
  ],
} as unknown as Sport;

let seq = 0;
const ev = (over: Partial<MatchEvent>): MatchEvent =>
  ({
    id: `e${seq++}`,
    event_type: "goal",
    player_id: "p1",
    assist_player_id: null,
    voided_at: null,
    details: null,
    ...over,
  }) as MatchEvent;

const stats = (events: MatchEvent[]) => computeSingleGameStats("p1", events, football);

describe("shots", () => {
  it("keeps extra-time penalties but separates shootout kicks from match stats", () => {
    const extraTime = ev({ event_type: "penalty_scored", period: 4 });
    expect(stats([
      extraTime,
      ev({ event_type: "penalty_scored", period: 5, assist_player_id: "p1" }),
      ev({ event_type: "penalty_miss", period: 5 }),
      ev({ event_type: "penalty_missed", period: 6 }),
    ])).toEqual({ ...EMPTY_GAME_STATS, score: 1, shots: 1, shotsOnTarget: 1 });
  });

  it("retains disciplinary events during the shootout", () => {
    expect(stats([ev({ event_type: "yellow_card", period: 5 })]).yellowCards).toBe(1);
  });

  it("counts a goal as a shot and a shot on target", () => {
    const s = stats([ev({ event_type: "goal" })]);
    expect(s.score).toBe(1);
    expect(s.shots).toBe(1);
    expect(s.shotsOnTarget).toBe(1);
  });

  it("counts a scored penalty as a shot on target", () => {
    const s = stats([ev({ event_type: "penalty_scored" })]);
    expect(s.shots).toBe(1);
    expect(s.shotsOnTarget).toBe(1);
  });

  it("counts an on-target attempt that did not score", () => {
    const s = stats([ev({ event_type: "shot_on_target" })]);
    expect(s.shots).toBe(1);
    expect(s.shotsOnTarget).toBe(1);
    expect(s.score).toBe(0);
  });

  it("counts an off-target attempt as a shot only", () => {
    const s = stats([ev({ event_type: "shot_missed" })]);
    expect(s.shots).toBe(1);
    expect(s.shotsOnTarget).toBe(0);
  });

  it("counts a missed penalty as a shot only", () => {
    const s = stats([ev({ event_type: "penalty_miss" })]);
    expect(s.shots).toBe(1);
    expect(s.shotsOnTarget).toBe(0);
  });

  it("never counts an own goal as the scorer's goal or shot", () => {
    const s = stats([ev({ event_type: "own_goal" })]);
    expect(s.score).toBe(0);
    expect(s.shots).toBe(0);
  });
});

describe("defensive actions", () => {
  it("counts the live 'tackle' event type", () => {
    expect(stats([ev({ event_type: "tackle" })]).tackles).toBe(1);
  });

  it("still counts legacy 'tackle_won' rows", () => {
    expect(stats([ev({ event_type: "tackle_won" })]).tackles).toBe(1);
  });

  it("counts interceptions", () => {
    expect(stats([ev({ event_type: "interception" })]).interceptions).toBe(1);
  });

  it("counts saves", () => {
    expect(stats([ev({ event_type: "save" })]).saves).toBe(1);
  });

  it("counts clearances", () => {
    expect(stats([ev({ event_type: "clearance" })]).clearances).toBe(1);
  });

  // The headline data-integrity rule: a blocked shot is its own action and
  // must never leak into the tackle or interception tallies.
  it("keeps a blocked shot separate from tackles and interceptions", () => {
    const s = stats([ev({ event_type: "shot_blocked" })]);
    expect(s.shotsBlocked).toBe(1);
    expect(s.shots).toBe(1);
    expect(s.tackles).toBe(0);
    expect(s.interceptions).toBe(0);
    expect(s.clearances).toBe(0);
  });

  it("does not count a blocked shot as on target", () => {
    expect(stats([ev({ event_type: "shot_blocked" })]).shotsOnTarget).toBe(0);
  });

  it("keeps a tackle from counting as an interception or a block", () => {
    const s = stats([ev({ event_type: "tackle" })]);
    expect(s.tackles).toBe(1);
    expect(s.interceptions).toBe(0);
    expect(s.shotsBlocked).toBe(0);
  });
});

describe("shot outcome breakdown", () => {
  it("splits attempts into on target, off target and blocked", () => {
    const s = stats([
      ev({ event_type: "goal" }),
      ev({ event_type: "shot_on_target" }),
      ev({ event_type: "shot_missed" }),
      ev({ event_type: "shot_blocked" }),
    ]);
    expect(s.shots).toBe(4);
    expect(s.shotsOnTarget).toBe(2); // goal + saved attempt
    expect(s.shotsOffTarget).toBe(1);
    expect(s.shotsBlocked).toBe(1);
  });
});

describe("cards", () => {
  it("tracks yellow and red cards separately from fouls", () => {
    const s = stats([ev({ event_type: "yellow_card" }), ev({ event_type: "red_card" })]);
    expect(s.yellowCards).toBe(1);
    expect(s.redCards).toBe(1);
    expect(s.fouls).toBe(2);
  });
});

describe("ledger integrity", () => {
  it("ignores voided events", () => {
    const s = stats([ev({ event_type: "goal", voided_at: "2026-01-01T00:00:00Z" })]);
    expect(s.score).toBe(0);
    expect(s.shots).toBe(0);
  });

  it("ignores another player's events but credits their assists", () => {
    const s = stats([ev({ event_type: "goal", player_id: "p2", assist_player_id: "p1" })]);
    expect(s.score).toBe(0);
    expect(s.assists).toBe(1);
  });
});

describe("advanced shooting efficiency", () => {
  const line = (over: Partial<SingleGameStats>): SingleGameStats => ({ ...EMPTY_GAME_STATS, ...over });

  it("effective FG% credits the extra point of a three", () => {
    // 10/20 FG with 2 threes → (10 + 0.5·2) / 20 = 55.0
    expect(effectiveFgPct(line({ fgMade: 10, fgAttempted: 20, threeMade: 2 }))).toBe(55);
  });

  it("effective FG% equals FG% when no threes were made", () => {
    expect(effectiveFgPct(line({ fgMade: 8, fgAttempted: 20 }))).toBe(40);
  });

  it("effective FG% is null with no field-goal attempts", () => {
    expect(effectiveFgPct(line({ ftMade: 2, ftAttempted: 2 }))).toBeNull();
  });

  it("true shooting% folds free throws into the possession estimate", () => {
    // 25 pts on 20 FGA + 5 FTA → 25 / (2·(20 + 0.44·5)) = 56.3
    expect(trueShootingPct(line({ score: 25, fgAttempted: 20, ftAttempted: 5 }))).toBe(56.3);
  });

  it("true shooting% can be computed from free throws alone", () => {
    // 4 pts on 0 FGA + 4 FTA → 4 / (2·0.44·4) = 113.6
    expect(trueShootingPct(line({ score: 4, ftAttempted: 4 }))).toBe(113.6);
  });

  it("true shooting% is null when nothing was attempted", () => {
    expect(trueShootingPct(line({ score: 0 }))).toBeNull();
  });
});
