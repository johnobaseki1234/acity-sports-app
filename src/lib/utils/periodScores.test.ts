import { describe, expect, it } from "vitest";
import { computePeriodScores } from "./periodScores";
import type { MatchEvent } from "@/lib/supabase/types";

const HOME = "home-team";
const AWAY = "away-team";

let seq = 0;
const event = (over: Partial<MatchEvent>): MatchEvent =>
  ({
    id: `e${seq++}`,
    match_id: "match-1",
    event_type: "goal",
    team_id: HOME,
    player_id: "player-1",
    assist_player_id: null,
    period: 1,
    match_minute: 42,
    details: null,
    created_at: "2026-09-21T00:00:00.000Z",
    created_by: "tester",
    voided_at: null,
    ...over,
  }) as MatchEvent;

const score = (events: MatchEvent[]) =>
  computePeriodScores({
    events,
    scoringRules: { goal: 1, own_goal: 1, penalty_scored: 1 },
    homeTeamId: HOME,
    awayTeamId: AWAY,
    periodCount: 2,
    sportSlug: "football",
  });

describe("computePeriodScores", () => {
  it("credits normal goals to the event team", () => {
    expect(score([event({ event_type: "goal", team_id: HOME })])[0]).toMatchObject({ home: 1, away: 0 });
    expect(score([event({ event_type: "goal", team_id: AWAY })])[0]).toMatchObject({ home: 0, away: 1 });
  });

  it("credits own goals to the opponent", () => {
    expect(score([event({ event_type: "own_goal", team_id: HOME })])[0]).toMatchObject({ home: 0, away: 1 });
    expect(score([event({ event_type: "own_goal", team_id: AWAY })])[0]).toMatchObject({ home: 1, away: 0 });
  });

  it("ignores voided own goals", () => {
    expect(score([event({ event_type: "own_goal", team_id: HOME, voided_at: "2026-09-21T01:00:00.000Z" })])[0]).toMatchObject({
      home: 0,
      away: 0,
    });
  });
});
