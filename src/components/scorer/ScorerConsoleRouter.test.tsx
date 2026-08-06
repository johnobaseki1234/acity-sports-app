import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScorerConsoleRouter } from "./ScorerConsoleRouter";
import type { ScorerProps } from "@/lib/scorer/useScorerEngine";
import type { Sport } from "@/lib/supabase/types";

vi.mock("./FootballScorerConsole", () => ({
  FootballScorerConsole: () => <div data-testid="football-console" />,
}));
vi.mock("./BasketballScorerConsole", () => ({
  BasketballScorerConsole: () => <div data-testid="basketball-console" />,
}));
vi.mock("./VolleyballScorerConsole", () => ({
  VolleyballScorerConsole: () => <div data-testid="volleyball-console" />,
}));

function sport(slug: Sport["slug"]): Sport {
  return {
    id: `sport-${slug}`,
    name: slug,
    slug,
    icon: "icon",
    event_types: [],
    scoring_rules: {},
    periods: { count: 4, name: "period", duration_minutes: null },
    created_at: new Date().toISOString(),
  };
}

function baseProps(overrides: Partial<ScorerProps>): ScorerProps {
  return {
    match: { id: "match-1" } as ScorerProps["match"],
    sport: sport("football"),
    homePlayers: [],
    awayPlayers: [],
    ...overrides,
  };
}

describe("ScorerConsoleRouter", () => {
  it("renders FootballScorerConsole for a football match", () => {
    render(<ScorerConsoleRouter {...baseProps({ sport: sport("football") })} />);
    expect(screen.getByTestId("football-console")).toBeInTheDocument();
    expect(screen.queryByTestId("basketball-console")).not.toBeInTheDocument();
    expect(screen.queryByTestId("volleyball-console")).not.toBeInTheDocument();
  });

  it("renders BasketballScorerConsole for a basketball match", () => {
    render(<ScorerConsoleRouter {...baseProps({ sport: sport("basketball") })} />);
    expect(screen.getByTestId("basketball-console")).toBeInTheDocument();
    expect(screen.queryByTestId("football-console")).not.toBeInTheDocument();
    expect(screen.queryByTestId("volleyball-console")).not.toBeInTheDocument();
  });

  it("renders VolleyballScorerConsole for a volleyball match", () => {
    render(<ScorerConsoleRouter {...baseProps({ sport: sport("volleyball") })} />);
    expect(screen.getByTestId("volleyball-console")).toBeInTheDocument();
    expect(screen.queryByTestId("football-console")).not.toBeInTheDocument();
    expect(screen.queryByTestId("basketball-console")).not.toBeInTheDocument();
  });
});
