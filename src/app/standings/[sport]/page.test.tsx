import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { BasketballStandingsTable, formatWinPct } from "@/components/standings/BasketballStandingsTable";
import { enrichBasketballStandings } from "@/lib/utils/basketballStandings";
import type { Match, Standing, Team } from "@/lib/supabase/types";

function team(id: string, name: string): Team {
  return { id, name, short_name: name.slice(0, 3).toUpperCase() } as Team;
}

function row(teamId: string, played: number, won: number, goalDiff: number): Standing & { team?: Team } {
  return {
    season_id: "season-1",
    team_id: teamId,
    played,
    won,
    drawn: 0,
    lost: played - won,
    goals_for: 0,
    goals_against: 0,
    goal_diff: goalDiff,
    points: won * 2,
    team: team(teamId, teamId),
  };
}

describe("BasketballStandingsTable", () => {
  // Hawks: 8-2 (.800), Eagles: 5-5 (.500), Wolves: 2-8 (.200) — leader is
  // undefeated-adjacent so gamesBehind for the others is meaningfully > 0.
  const table = [
    row("hawks", 10, 8, 45),
    row("eagles", 10, 5, -3),
    row("wolves", 10, 2, -42),
  ];
  const rows = enrichBasketballStandings(table, [] as Match[]);

  function getRow(name: string) {
    return within(screen.getByText(name).closest("tr")!);
  }

  it("renders each team's position, win %, and point differential correctly", () => {
    render(<BasketballStandingsTable rows={rows} />);

    // Position: index + 1, leader first.
    expect(getRow("hawks").getByText("1")).toBeInTheDocument();
    expect(getRow("eagles").getByText("2")).toBeInTheDocument();
    expect(getRow("wolves").getByText("3")).toBeInTheDocument();

    // Win % uses the ".XXX" / "1.000" basketball convention.
    expect(getRow("hawks").getByText(formatWinPct(0.8))).toBeInTheDocument();
    expect(getRow("hawks").getByText(".800")).toBeInTheDocument();
    expect(getRow("eagles").getByText(".500")).toBeInTheDocument();
    expect(getRow("wolves").getByText(".200")).toBeInTheDocument();

    // Point differential ("PTS DIFF") is goal_diff, sign-prefixed when positive.
    expect(getRow("hawks").getByText("+45")).toBeInTheDocument();
    expect(getRow("eagles").getByText("-3")).toBeInTheDocument();
    expect(getRow("wolves").getByText("-42")).toBeInTheDocument();

    // W/L columns.
    expect(getRow("hawks").getByText("8")).toBeInTheDocument();
    expect(getRow("hawks").getByText("2")).toBeInTheDocument();
  });

  it("formats an undefeated record as 1.000, not 1.000-with-decimals or blank", () => {
    expect(formatWinPct(1)).toBe("1.000");
  });

  it("orders rows leader-first as given by the caller (already-sorted input)", () => {
    render(<BasketballStandingsTable rows={rows} />);
    const bodyRows = screen.getAllByRole("row").slice(1); // drop header row
    expect(within(bodyRows[0]).getByText("hawks")).toBeInTheDocument();
    expect(within(bodyRows[1]).getByText("eagles")).toBeInTheDocument();
    expect(within(bodyRows[2]).getByText("wolves")).toBeInTheDocument();
  });
});
