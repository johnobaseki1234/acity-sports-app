import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TeamDirectory } from "./TeamDirectory";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("./actions", () => ({ setTeamHidden: vi.fn(), deleteTeam: vi.fn() }));

function setup() {
  const football = { slug: "football", name: "Football" } as const;
  const basketball = { slug: "basketball", name: "Basketball" } as const;
  const dates = { start_date: "2026-01-01", end_date: "2026-12-31" };
  const colors = { logo_url: null, primary_color: "#222222" };
  render(<TeamDirectory
    teams={[
      { id: "a", name: "North-Side", short_name: "NSC", ...colors },
      { id: "b", name: "North Stars", short_name: "NST", ...colors },
      { id: "c", name: "Hawks", short_name: "HWK", ...colors },
    ]}
    seasons={[
      { id: "1", name: "First", is_active: false, sport: football, ...dates },
      { id: "2", name: "Second", is_active: true, sport: football, ...dates },
      { id: "3", name: "Hoops", is_active: true, sport: basketball, ...dates },
    ]}
    registrations={[
      { season_id: "1", team_id: "a" },
      { season_id: "2", team_id: "a" },
      { season_id: "3", team_id: "b" },
    ]}
  />);
}

function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

it("counts shared teams once and searches across names and abbreviations", () => {
  setup();
  change("Team name", " north side ");
  expect(screen.getAllByText("North-Side")).toHaveLength(2);
  expect(screen.getByRole("status")).toHaveTextContent("1 of 3 teams");
  change("Team name", "nst");
  expect(screen.getByText("North Stars")).toBeVisible();
  expect(screen.queryByText("North-Side")).toBeNull();
});

it("combines filters and drops an incompatible league when changing sports", () => {
  setup();
  change("League", "1");
  change("Sport", "football");
  change("Team name", "north");
  expect(screen.getByLabelText("League")).toHaveValue("1");
  expect(screen.getAllByText("North-Side")).toHaveLength(1);
  change("Sport", "basketball");
  expect(screen.getByLabelText("League")).toHaveValue("");
  expect(screen.queryByText("North-Side")).toBeNull();
  expect(screen.getByText("North Stars")).toBeVisible();
});

it("lets admins find unassigned teams and reset an empty search", () => {
  setup();
  change("League", "unassigned");
  expect(screen.getByText("Hawks")).toBeVisible();
  change("Team name", "north");
  expect(screen.getByText("No teams match these filters.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByRole("status")).toHaveTextContent("3 of 3 teams");
});
