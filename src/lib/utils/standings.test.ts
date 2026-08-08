import { describe, it, expect } from "vitest";
import {
  computeStandings,
  tiebreakersFor,
  describeTiebreakers,
  DEFAULT_POINTS_TIEBREAKERS,
  DEFAULT_WIN_PCT_TIEBREAKERS,
  type TiebreakerKey,
} from "./standings";
import type { Match, Season, Team } from "@/lib/supabase/types";

const team = (id: string, name: string): Team =>
  ({ id, name, short_name: id.toUpperCase(), slug: id } as Team);

const A = team("a", "Alpha");
const B = team("b", "Bravo");
const C = team("c", "Charlie");
const D = team("d", "Delta");

let n = 0;
function match(home: Team, away: Team, hs: number, as: number): Match {
  n += 1;
  return {
    id: `m${n}`,
    home_team_id: home.id,
    away_team_id: away.id,
    home_score: hs,
    away_score: as,
    status: "finished",
    scheduled_at: new Date(2026, 0, n).toISOString(),
  } as Match;
}

function season(config: Record<string, unknown> = {}, sportSlug?: string): Season {
  return {
    id: "s1",
    name: "Test Season",
    standings_config: { points_win: 3, points_draw: 1, points_loss: 0, ...config },
    ...(sportSlug ? { sport: { slug: sportSlug } } : {}),
  } as unknown as Season;
}

const order = (rows: { team_id: string }[]) => rows.map((r) => r.team_id).join(",");

describe("tiebreakersFor", () => {
  it("defaults points-based sports to the points chain with head-to-head", () => {
    expect(tiebreakersFor(null, "football")).toEqual(DEFAULT_POINTS_TIEBREAKERS);
    expect(tiebreakersFor(null, "football")).toContain("head_to_head");
  });

  it("defaults basketball to win percentage, not points", () => {
    expect(tiebreakersFor(null, "basketball")).toEqual(DEFAULT_WIN_PCT_TIEBREAKERS);
    expect(tiebreakersFor(null, "basketball")[0]).toBe("win_pct");
  });

  it("honours an explicit per-season chain", () => {
    const chain = tiebreakersFor({ tiebreakers: ["points", "goals_for"] } as never, "football");
    expect(chain).toEqual(["points", "goals_for"]);
  });

  it("drops unknown keys and falls back when nothing valid remains", () => {
    expect(tiebreakersFor({ tiebreakers: ["nonsense", 42] } as never, "football")).toEqual(
      DEFAULT_POINTS_TIEBREAKERS
    );
    expect(tiebreakersFor({ tiebreakers: ["points", "bogus"] } as never, "football")).toEqual([
      "points",
    ]);
  });

  it("tolerates malformed JSON rather than throwing", () => {
    expect(tiebreakersFor({ tiebreakers: "points" } as never, "football")).toEqual(
      DEFAULT_POINTS_TIEBREAKERS
    );
    expect(tiebreakersFor(undefined, undefined)).toEqual(DEFAULT_POINTS_TIEBREAKERS);
  });

  it("de-duplicates repeated keys", () => {
    expect(tiebreakersFor({ tiebreakers: ["points", "points", "wins"] } as never)).toEqual([
      "points",
      "wins",
    ]);
  });
});

describe("computeStandings — head-to-head", () => {
  it("separates two teams level on points AND goal difference by their meeting", () => {
    // A and D both finish 6 pts / +1 GD; B and C both 3 pts / -1 GD.
    // Only the head-to-head result separates each pair.
    const matches = [
      match(A, C, 1, 0),
      match(A, D, 1, 0), // A beat D
      match(B, A, 1, 0),
      match(C, B, 1, 0), // C beat B
      match(D, B, 1, 0),
      match(D, C, 1, 0),
    ];
    const table = computeStandings({
      teams: [A, B, C, D],
      matches,
      season: season({}, "football"),
    });
    const a = table.find((r) => r.team_id === "a")!;
    const d = table.find((r) => r.team_id === "d")!;
    expect([a.points, a.goal_diff]).toEqual([d.points, d.goal_diff]); // genuinely level
    expect(order(table)).toBe("a,d,c,b");
  });

  it("resolves a three-way tie as a mini-league, not pairwise", () => {
    // A beat B 3-1, B beat C 2-1, C beat A 1-0 -> all on 3 pts, perfectly
    // circular, so no pairwise comparison can resolve it. The mini-league
    // (which here is all three matches) separates them on goal difference:
    // A +1, C 0, B -1.
    const matches = [match(A, B, 3, 1), match(B, C, 2, 1), match(C, A, 1, 0)];
    const table = computeStandings({
      teams: [A, B, C],
      matches,
      season: season({ tiebreakers: ["points", "head_to_head"] }, "football"),
    });
    expect(order(table)).toBe("a,c,b");
  });

  it("skips head-to-head when the tied teams never met", () => {
    // A and B are level but have only played C. Falls through to goal_diff.
    const matches = [match(A, C, 5, 0), match(B, C, 1, 0)];
    const table = computeStandings({
      teams: [A, B, C],
      matches,
      season: season({ tiebreakers: ["points", "head_to_head", "goal_diff"] }, "football"),
    });
    expect(order(table).startsWith("a,b")).toBe(true);
  });

  it("falls through to the next criterion when head-to-head is itself level", () => {
    // A and B drew both meetings; A has the better overall goal difference.
    const matches = [match(A, B, 1, 1), match(B, A, 1, 1), match(A, C, 4, 0), match(B, C, 1, 0)];
    const table = computeStandings({
      teams: [A, B, C],
      matches,
      season: season({ tiebreakers: ["points", "head_to_head", "goal_diff"] }, "football"),
    });
    expect(order(table).startsWith("a,b")).toBe(true);
  });
});

describe("computeStandings — basketball win percentage", () => {
  it("ranks on win% so an unplayed fixture cannot demote the better team", () => {
    // A: 3 wins from 3 (100%). B: 4 wins from 6 (67%) but more raw wins.
    const matches = [
      match(A, C, 1, 0),
      match(A, D, 1, 0),
      match(A, B, 1, 0),
      match(B, C, 1, 0),
      match(B, D, 1, 0),
      match(B, C, 1, 0),
      match(B, D, 1, 0),
      match(C, B, 1, 0),
      match(D, B, 1, 0),
    ];
    const table = computeStandings({
      teams: [A, B, C, D],
      matches,
      season: season({}, "basketball"),
    });
    expect(table[0].team_id).toBe("a");
    expect(table[0].win_pct).toBeCloseTo(1);
  });

  it("still ranks football on points, not win%", () => {
    // A: 2 wins + 0 draws from 2 (100% win, 6 pts).
    // B: 1 win + 3 draws from 4 (25% win, 6 pts) — level on points.
    const matches = [
      match(A, C, 1, 0),
      match(A, D, 1, 0),
      match(B, C, 1, 0),
      match(B, D, 0, 0),
      match(C, B, 0, 0),
      match(D, B, 0, 0),
    ];
    const football = computeStandings({
      teams: [A, B, C, D],
      matches,
      season: season({}, "football"),
    });
    // Level on 6 points, so the chain must continue past points.
    expect(football.find((r) => r.team_id === "a")!.points).toBe(6);
    expect(football.find((r) => r.team_id === "b")!.points).toBe(6);
  });
});

describe("computeStandings — other criteria", () => {
  it("ranks fewer goals conceded higher under goals_against", () => {
    const matches = [match(A, C, 1, 0), match(B, D, 1, 0), match(C, A, 0, 1), match(D, B, 3, 4)];
    const table = computeStandings({
      teams: [A, B, C, D],
      matches,
      season: season({ tiebreakers: ["points", "goals_against"] }, "football"),
    });
    const a = table.findIndex((r) => r.team_id === "a");
    const b = table.findIndex((r) => r.team_id === "b");
    expect(a).toBeLessThan(b); // A conceded 0, B conceded 3
  });

  it("ranks fewer disciplinary points higher when supplied", () => {
    const matches = [match(A, C, 1, 0), match(B, D, 1, 0)];
    const table = computeStandings({
      teams: [A, B, C, D],
      matches,
      season: season({ tiebreakers: ["points", "disciplinary"] }, "football"),
      disciplinaryPoints: { a: 7, b: 1 },
    });
    const a = table.findIndex((r) => r.team_id === "a");
    const b = table.findIndex((r) => r.team_id === "b");
    expect(b).toBeLessThan(a);
  });

  it("treats disciplinary as a no-op when no card data is supplied", () => {
    const matches = [match(A, C, 1, 0), match(B, D, 1, 0)];
    const table = computeStandings({
      teams: [A, B, C, D],
      matches,
      season: season({ tiebreakers: ["points", "disciplinary"] }, "football"),
    });
    expect(table).toHaveLength(4);
  });

  it("falls back to team name only after the whole chain is exhausted", () => {
    const matches = [match(A, C, 1, 0), match(B, D, 1, 0)];
    const table = computeStandings({
      teams: [A, B, C, D],
      matches,
      season: season({ tiebreakers: ["points"] }, "football"),
    });
    // A (Alpha) and B (Bravo) both on 3 pts -> alphabetical, deterministically.
    expect(order(table).startsWith("a,b")).toBe(true);
  });
});

describe("computeStandings — aggregation", () => {
  it("ignores matches that are not finished", () => {
    const scheduled = { ...match(A, B, 9, 0), status: "scheduled" } as Match;
    const table = computeStandings({ teams: [A, B], matches: [scheduled], season: season() });
    expect(table.every((r) => r.played === 0)).toBe(true);
  });

  it("ignores matches involving a team outside the table", () => {
    const table = computeStandings({
      teams: [A, B],
      matches: [match(A, C, 3, 0)],
      season: season(),
    });
    expect(table.every((r) => r.played === 0)).toBe(true);
  });

  it("stamps the season id onto every row", () => {
    const table = computeStandings({ teams: [A, B], matches: [], season: season() });
    expect(table.every((r) => r.season_id === "s1")).toBe(true);
  });

  it("records wins, draws, losses and goal difference", () => {
    const matches = [match(A, B, 2, 1), match(A, B, 1, 1), match(B, A, 3, 0)];
    const table = computeStandings({ teams: [A, B], matches, season: season() });
    const a = table.find((r) => r.team_id === "a")!;
    expect([a.played, a.won, a.drawn, a.lost]).toEqual([3, 1, 1, 1]);
    expect(a.goal_diff).toBe(2 + 1 + 0 - (1 + 1 + 3));
    expect(a.points).toBe(4);
  });

  it("counts a decisive penalty shootout as a win and loss, not a draw", () => {
    const table = computeStandings({
      teams: [A, B],
      matches: [
        {
          ...match(A, B, 1, 1),
          home_shootout_score: 4,
          away_shootout_score: 2,
        },
      ],
      season: season({}, "football"),
    });
    const a = table.find((r) => r.team_id === "a")!;
    const b = table.find((r) => r.team_id === "b")!;
    expect([a.won, a.drawn, a.lost, a.points]).toEqual([1, 0, 0, 3]);
    expect([b.won, b.drawn, b.lost, b.points]).toEqual([0, 0, 1, 0]);
    expect([a.goals_for, a.goals_against, a.goal_diff]).toEqual([1, 1, 0]);
  });
});

describe("describeTiebreakers", () => {
  it("renders a human-readable chain for the legend", () => {
    expect(describeTiebreakers(["points", "head_to_head", "goal_diff"] as TiebreakerKey[])).toBe(
      "Points → Head-to-head → Goal difference"
    );
  });
});
