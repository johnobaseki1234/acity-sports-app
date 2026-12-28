import { describe, expect, it } from "vitest";
import { aggregateCompetitionStats, type LedgerEvent } from "./competitionStats";

const M = "m1";
const ids = new Set([M]);

const ev = (over: Partial<LedgerEvent>): LedgerEvent => ({
  match_id: M,
  player_id: "p1",
  team_id: "t1",
  event_type: "goal",
  voided_at: null,
  ...over,
});

const rowFor = (events: LedgerEvent[], playerId = "p1") =>
  aggregateCompetitionStats(events, ids).find((r) => r.player_id === playerId);

describe("defensive and keeper aggregation", () => {
  it("counts converted penalties during play but excludes shootout kicks", () => {
    expect(rowFor([2, 4, 5, 6].map(period => ev({ period, event_type: "penalty_scored" })))?.goals).toBe(2);
  });
  it("counts tackles under the live event type", () => {
    expect(rowFor([ev({ event_type: "tackle" })])?.tackles).toBe(1);
  });

  it("counts legacy tackle_won rows too", () => {
    expect(rowFor([ev({ event_type: "tackle_won" })])?.tackles).toBe(1);
  });

  it("counts interceptions", () => {
    expect(rowFor([ev({ event_type: "interception" })])?.interceptions).toBe(1);
  });

  it("counts saves", () => {
    expect(rowFor([ev({ event_type: "save" })])?.saves).toBe(1);
  });

  it("keeps goals and assists separate from defensive work", () => {
    const r = rowFor([
      ev({ event_type: "goal", assist_player_id: "p2" }),
      ev({ event_type: "tackle" }),
    ]);
    expect(r?.goals).toBe(1);
    expect(r?.tackles).toBe(1);
    expect(rowFor([ev({ event_type: "goal", assist_player_id: "p2" })], "p2")?.assists).toBe(1);
  });
});

describe("ledger integrity", () => {
  it("ignores voided rows", () => {
    const r = rowFor([ev({ event_type: "tackle", voided_at: "2026-01-01T00:00:00Z" })]);
    expect(r).toBeUndefined();
  });

  it("ignores matches outside the competition", () => {
    const r = rowFor([ev({ event_type: "tackle", match_id: "other" })]);
    expect(r).toBeUndefined();
  });
});
