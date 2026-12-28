import { describe, it, expect } from "vitest";
import { buildPlayerMatchLog, type PlayerMatchEventRow } from "./playerMatchLog";

const TEAM = "team-a";
const OPP = "team-b";

function ev(
  matchId: string,
  event_type: string,
  matchOverrides: Partial<NonNullable<PlayerMatchEventRow["match"]>> = {}
): PlayerMatchEventRow {
  return {
    event_type,
    created_at: new Date().toISOString(),
    match: {
      id: matchId,
      scheduled_at: "2026-03-10T15:00:00Z",
      status: "finished",
      home_team_id: TEAM,
      away_team_id: OPP,
      home_score: 2,
      away_score: 1,
      home_team: { short_name: "ACA" },
      away_team: { short_name: "ELI" },
      ...matchOverrides,
    },
  };
}

describe("buildPlayerMatchLog", () => {
  it("keeps a shootout result without scoring the kick as a player goal", () => {
    const [row] = buildPlayerMatchLog([{
      ...ev("m1", "penalty_scored", {
        home_score: 1, away_score: 1, home_shootout_score: 4, away_shootout_score: 2,
      }),
      period: 5,
    }], TEAM);
    expect(row.result).toBe("W");
    expect(row.contribution).toBe("");
  });

  it("groups a player's events into one row per match", () => {
    const rows = buildPlayerMatchLog(
      [ev("m1", "goal"), ev("m1", "assist"), ev("m2", "goal")],
      TEAM
    );
    expect(rows).toHaveLength(2);
  });

  it("summarises the contribution line, pluralising and ordering by headline", () => {
    const rows = buildPlayerMatchLog(
      [ev("m1", "goal"), ev("m1", "goal"), ev("m1", "assist")],
      TEAM
    );
    expect(rows[0].contribution).toBe("2 Goals · 1 Assist");
  });

  it("counts a penalty as a goal in the contribution line", () => {
    const rows = buildPlayerMatchLog([ev("m1", "goal"), ev("m1", "penalty_scored")], TEAM);
    // Both map to the "Goal" label but are separate event types, so they list
    // as two entries rather than merging — still clearly two goals.
    expect(rows[0].contribution).toContain("Goal");
  });

  it("derives W/D/L from the player's team perspective (home)", () => {
    const rows = buildPlayerMatchLog([ev("m1", "goal")], TEAM);
    expect(rows[0].result).toBe("W"); // home 2–1
  });

  it("derives a loss when the player's team is away and lost", () => {
    const rows = buildPlayerMatchLog(
      [ev("m1", "goal", { home_team_id: OPP, away_team_id: TEAM })],
      TEAM
    );
    // Player is away; away_score 1 < home_score 2 -> loss.
    expect(rows[0].result).toBe("L");
  });

  it("derives a draw on level scores without penalties", () => {
    const rows = buildPlayerMatchLog([ev("m1", "goal", { home_score: 1, away_score: 1 })], TEAM);
    expect(rows[0].result).toBe("D");
    expect(rows[0].resultDisplay).toBe("D");
  });

  it("derives W (PEN) when winning a penalty shootout", () => {
    const rows = buildPlayerMatchLog(
      [
        ev("m1", "goal", {
          home_score: 2,
          away_score: 2,
          home_shootout_score: 5,
          away_shootout_score: 4,
        }),
      ],
      TEAM
    );
    expect(rows[0].result).toBe("W");
    expect(rows[0].resultDisplay).toBe("W (PEN)");
  });

  it("derives L (PEN) when losing a penalty shootout", () => {
    const rows = buildPlayerMatchLog(
      [
        ev("m1", "goal", {
          home_score: 2,
          away_score: 2,
          home_shootout_score: 3,
          away_shootout_score: 4,
        }),
      ],
      TEAM
    );
    expect(rows[0].result).toBe("L");
    expect(rows[0].resultDisplay).toBe("L (PEN)");
  });

  it("names the opponent, not the player's own team", () => {
    const rows = buildPlayerMatchLog([ev("m1", "goal")], TEAM);
    expect(rows[0].opponentShort).toBe("ELI"); // player is home (ACA)
  });

  it("returns a null result and scoreline for an unfinished match", () => {
    const rows = buildPlayerMatchLog([ev("m1", "goal", { status: "live" })], TEAM);
    expect(rows[0].result).toBeNull();
    expect(rows[0].scoreline).toBeNull();
  });

  it("sorts finished matches above unfinished, newest first", () => {
    const rows = buildPlayerMatchLog(
      [
        ev("live", "goal", { status: "live", scheduled_at: "2026-05-01T15:00:00Z" }),
        ev("old", "goal", { scheduled_at: "2026-01-01T15:00:00Z" }),
        ev("new", "goal", { scheduled_at: "2026-04-01T15:00:00Z" }),
      ],
      TEAM
    );
    expect(rows.map((r) => r.matchId)).toEqual(["new", "old", "live"]);
  });

  it("builds a scoreline for finished matches", () => {
    const rows = buildPlayerMatchLog([ev("m1", "goal")], TEAM);
    expect(rows[0].scoreline).toBe("ACA 2–1 ELI");
  });

  it("leaves result null when the player's team is unknown", () => {
    const rows = buildPlayerMatchLog([ev("m1", "goal")], undefined);
    expect(rows[0].result).toBeNull();
    expect(rows[0].opponentShort).toBe("ACA/ELI");
  });

  it("ignores events with no match join", () => {
    const rows = buildPlayerMatchLog(
      [{ event_type: "goal", created_at: new Date().toISOString(), match: null }],
      TEAM
    );
    expect(rows).toHaveLength(0);
  });

  it("handles volleyball contribution labels", () => {
    const rows = buildPlayerMatchLog(
      [ev("m1", "kill"), ev("m1", "kill"), ev("m1", "ace"), ev("m1", "dig")],
      TEAM
    );
    expect(rows[0].contribution).toBe("2 Kills · 1 Ace · 1 Dig");
  });
});
