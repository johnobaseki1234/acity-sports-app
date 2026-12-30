import { describe, expect, it } from "vitest";
import type { Match, MatchEvent, MatchLineup, Player, Sport } from "@/lib/supabase/types";
import {
  countTeamEvents,
  computeLeadProgression,
  benchPoints,
  pointsInPaint,
  foulsByPeriod,
  buildFootballStatGroups,
  buildBasketballStatGroups,
} from "./teamStats";
import { buildShootout, hasExtraTime, goalsByPeriod } from "@/lib/football/matchPhases";

const HOME = "team-home";
const AWAY = "team-away";

const football = {
  slug: "football",
  periods: { count: 2, name: "half", duration_minutes: 45 },
  scoring_rules: { goal: 1, own_goal: 1, penalty_scored: 1 },
  event_types: [
    { type: "goal", label: "Goal", affects_score: true, score_value: 1, requires_player: true, color: "green" },
    { type: "own_goal", label: "Own Goal", affects_score: true, score_value: 1, requires_player: true, color: "red" },
    { type: "penalty_scored", label: "Penalty", affects_score: true, score_value: 1, requires_player: true, color: "green" },
    { type: "penalty_miss", label: "Penalty Miss", affects_score: false, requires_player: true, color: "gray" },
    { type: "corner", label: "Corner", affects_score: false, requires_player: false, color: "blue" },
    { type: "free_kick", label: "Free Kick", affects_score: false, requires_player: false, color: "gray" },
    { type: "offside", label: "Offside", affects_score: false, requires_player: true, color: "gray" },
  ],
} as unknown as Sport;

const basketball = {
  slug: "basketball",
  periods: { count: 4, name: "Quarter", duration_minutes: 10 },
  scoring_rules: { points_2: 2, points_3: 3, free_throw_made: 1 },
  event_types: [
    { type: "points_2", label: "2 Points", affects_score: true, score_value: 2, requires_player: true, color: "green" },
    { type: "points_3", label: "3 Points", affects_score: true, score_value: 3, requires_player: true, color: "green" },
    { type: "free_throw_made", label: "FT", affects_score: true, score_value: 1, requires_player: true, color: "green" },
    { type: "foul", label: "Foul", affects_score: false, requires_player: true, color: "yellow" },
  ],
} as unknown as Sport;

let seq = 0;
const ev = (over: Partial<MatchEvent>): MatchEvent =>
  ({
    id: `e${String(seq++).padStart(3, "0")}`,
    match_id: "m1",
    sequence: seq,
    event_type: "goal",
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

describe("countTeamEvents", () => {
  it("counts team-level events that carry no player", () => {
    const events = [
      ev({ event_type: "corner", team_id: HOME, player_id: null }),
      ev({ event_type: "corner", team_id: HOME, player_id: null }),
      ev({ event_type: "corner", team_id: AWAY, player_id: null }),
    ];
    expect(countTeamEvents(events, HOME, ["corner"])).toBe(2);
    expect(countTeamEvents(events, AWAY, ["corner"])).toBe(1);
  });

  it("ignores voided rows", () => {
    const events = [
      ev({ event_type: "corner", team_id: HOME }),
      ev({ event_type: "corner", team_id: HOME, voided_at: "2026-07-30T00:00:00Z" }),
    ];
    expect(countTeamEvents(events, HOME, ["corner"])).toBe(1);
  });

  it("returns 0 for an unknown team", () => {
    expect(countTeamEvents([ev({ event_type: "corner" })], undefined, ["corner"])).toBe(0);
  });
});

describe("computeLeadProgression", () => {
  it("is all zeroes for a goalless match", () => {
    expect(computeLeadProgression([], football, HOME, AWAY)).toEqual({
      largestLeadHome: 0,
      largestLeadAway: 0,
      leadChanges: 0,
      timesTied: 0,
    });
  });

  it("does not count taking the lead from 0-0 as a lead change", () => {
    const r = computeLeadProgression([ev({ event_type: "goal", team_id: HOME })], football, HOME, AWAY);
    expect(r.leadChanges).toBe(0);
    expect(r.largestLeadHome).toBe(1);
  });

  it("counts an equaliser as a tie, and the go-ahead as a lead change", () => {
    const r = computeLeadProgression(
      [
        ev({ event_type: "goal", team_id: HOME }), // 1-0
        ev({ event_type: "goal", team_id: AWAY }), // 1-1  tie
        ev({ event_type: "goal", team_id: AWAY }), // 1-2  lead change
      ],
      football,
      HOME,
      AWAY
    );
    expect(r.timesTied).toBe(1);
    expect(r.leadChanges).toBe(1);
    expect(r.largestLeadAway).toBe(1);
  });

  it("tracks the largest lead across a swing", () => {
    const r = computeLeadProgression(
      [
        ev({ event_type: "points_3", team_id: HOME, period: 1 }),
        ev({ event_type: "points_3", team_id: HOME, period: 1 }),
        ev({ event_type: "points_2", team_id: HOME, period: 1 }), // 8-0
        ev({ event_type: "points_3", team_id: AWAY, period: 2 }),
        ev({ event_type: "points_3", team_id: AWAY, period: 2 }),
        ev({ event_type: "points_3", team_id: AWAY, period: 2 }), // 8-9
      ],
      basketball,
      HOME,
      AWAY
    );
    expect(r.largestLeadHome).toBe(8);
    expect(r.largestLeadAway).toBe(1);
    expect(r.leadChanges).toBe(1);
  });

  it("credits an own goal to the opposing side", () => {
    const r = computeLeadProgression(
      [ev({ event_type: "own_goal", team_id: HOME })],
      football,
      HOME,
      AWAY
    );
    expect(r.largestLeadAway).toBe(1);
    expect(r.largestLeadHome).toBe(0);
  });
});

describe("benchPoints", () => {
  const lineups = [
    { player_id: "s1", team_id: HOME, is_starter: true, submitted_at: "2026-07-30T10:00:00Z" },
  ] as unknown as MatchLineup[];

  it("returns null without a submitted starting five", () => {
    expect(benchPoints([], basketball, HOME, [])).toBeNull();
  });

  it("counts only points from non-starters", () => {
    const events = [
      ev({ event_type: "points_2", team_id: HOME, player_id: "s1" }), // starter
      ev({ event_type: "points_3", team_id: HOME, player_id: "b1" }), // bench
      ev({ event_type: "points_2", team_id: AWAY, player_id: "b9" }), // other team
    ];
    expect(benchPoints(events, basketball, HOME, lineups)).toBe(3);
  });
});

describe("pointsInPaint", () => {
  it("counts only 2-pointers taken from a paint zone", () => {
    const events = [
      ev({ event_type: "points_2", team_id: HOME, player_id: "p1", details: { zone: 0 } }),
      ev({ event_type: "points_2", team_id: HOME, player_id: "p1", details: { zone: 9 } }),
      ev({ event_type: "points_3", team_id: HOME, player_id: "p1", details: { zone: 2 } }),
    ];
    expect(pointsInPaint(events, HOME)).toBe(2);
  });
});

describe("foulsByPeriod", () => {
  it("buckets fouls by quarter and leaves unplayed quarters at 0", () => {
    const events = [
      ev({ event_type: "foul", team_id: HOME, period: 1 }),
      ev({ event_type: "foul", team_id: HOME, period: 1 }),
      ev({ event_type: "foul", team_id: HOME, period: 3 }),
      ev({ event_type: "foul", team_id: AWAY, period: 1 }),
    ];
    expect(foulsByPeriod(events, HOME, ["foul"], [1, 2, 3, 4])).toEqual({ 1: 2, 2: 0, 3: 1, 4: 0 });
  });
});

describe("stat group builders", () => {
  const match = { home_score: 3, away_score: 1, home_team_id: HOME, away_team_id: AWAY } as unknown as Match;
  const roster = (id: string, team: string) => [{ id, name: id, team_id: team, jersey_number: 1 } as unknown as Player];

  it("football takes Goals from the scoreboard, not the roster sum", () => {
    // No goal events at all, but the match row says 3-1 (e.g. own goals).
    const groups = buildFootballStatGroups({
      events: [],
      sport: football,
      match,
      homeRoster: roster("p1", HOME),
      awayRoster: roster("p2", AWAY),
      homeTeamId: HOME,
      awayTeamId: AWAY,
    });
    const goals = groups[0].rows.find((r) => r.label === "Goals")!;
    expect(goals.home).toBe(3);
    expect(goals.away).toBe(1);
  });

  it("football marks untracked metrics as null with a reason", () => {
    const groups = buildFootballStatGroups({
      events: [],
      sport: football,
      match,
      homeRoster: [],
      awayRoster: [],
      homeTeamId: HOME,
      awayTeamId: AWAY,
    });
    const untracked = groups.flatMap((g) => g.rows).filter((r) => r.home === null);
    const labels = untracked.map((r) => r.label);
    expect(labels).toContain("Possession %");
    expect(labels).toContain("Pass Accuracy");
    expect(labels).toContain("Big Chances");
    expect(labels).not.toContain("Fouls");
    for (const row of untracked) expect(row.todo).toBeTruthy();
  });

  it("football counts player-less corners and free kicks", () => {
    const groups = buildFootballStatGroups({
      events: [
        ev({ event_type: "corner", team_id: HOME, player_id: null }),
        ev({ event_type: "free_kick", team_id: AWAY, player_id: null }),
        ev({ event_type: "foul", team_id: HOME, player_id: null }),
        ev({ event_type: "foul", team_id: AWAY, player_id: null, voided_at: "2026-01-02" }),
      ],
      sport: football,
      match,
      homeRoster: [],
      awayRoster: [],
      homeTeamId: HOME,
      awayTeamId: AWAY,
    });
    const rows = groups.flatMap((g) => g.rows);
    expect(rows.find((r) => r.label === "Fouls")).toMatchObject({ home: 1, away: 0 });
    expect(rows.find((r) => r.label === "Corners")).toMatchObject({ home: 1, away: 0 });
    expect(rows.find((r) => r.label === "Free Kicks")).toMatchObject({ home: 0, away: 1 });
  });

  it("basketball hides the O/D rebound split until such rows exist", () => {
    const groups = buildBasketballStatGroups({
      events: [ev({ event_type: "rebound", team_id: HOME, player_id: "p1" })],
      sport: basketball,
      match,
      homeRoster: roster("p1", HOME),
      awayRoster: [],
      homeTeamId: HOME,
      awayTeamId: AWAY,
    });
    const rebounding = groups.find((g) => g.title === "Rebounding")!;
    expect(rebounding.rows.find((r) => r.label === "Off / Def Split")?.home).toBeNull();
    expect(rebounding.rows.find((r) => r.label === "Total Rebounds")?.home).toBe(1);
  });
});

describe("football match phases", () => {
  it("reports no extra time or shootout for a normal match", () => {
    const events = [ev({ event_type: "goal", period: 1 }), ev({ event_type: "goal", period: 2 })];
    expect(hasExtraTime(events)).toBe(false);
    expect(buildShootout(events, HOME, AWAY)).toBeNull();
  });

  it("detects extra time from period 3", () => {
    expect(hasExtraTime([ev({ event_type: "goal", period: 3 })])).toBe(true);
  });

  it("builds an ordered shootout and keeps it out of the match score", () => {
    const events = [
      ev({ event_type: "goal", team_id: HOME, period: 1 }),
      ev({ event_type: "penalty_scored", team_id: HOME, period: 5 }),
      ev({ event_type: "penalty_miss", team_id: AWAY, period: 5 }),
      ev({ event_type: "penalty_scored", team_id: HOME, period: 5 }),
    ];
    const so = buildShootout(events, HOME, AWAY)!;
    expect(so.homeScore).toBe(2);
    expect(so.awayScore).toBe(0);
    expect(so.home.map((k) => k.scored)).toEqual([true, true]);
    expect(so.away.map((k) => k.scored)).toEqual([false]);

    // Shootout kicks must never move the match scoreline.
    const halves = goalsByPeriod(events, HOME, AWAY, football.scoring_rules);
    expect(halves.reduce((s, p) => s + p.home, 0)).toBe(1);
  });

  it("always returns both regulation halves, even goalless", () => {
    expect(goalsByPeriod([], HOME, AWAY, football.scoring_rules)).toEqual([
      { period: 1, home: 0, away: 0 },
      { period: 2, home: 0, away: 0 },
    ]);
  });

  it("credits an own goal to the other side in the half it was scored", () => {
    const halves = goalsByPeriod(
      [ev({ event_type: "own_goal", team_id: HOME, period: 2 })],
      HOME,
      AWAY,
      football.scoring_rules
    );
    expect(halves.find((p) => p.period === 2)).toEqual({ period: 2, home: 0, away: 1 });
  });
});
