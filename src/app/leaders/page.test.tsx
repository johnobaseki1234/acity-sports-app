import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import LeagueLeadersPage from "./page";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("league=test") }));
vi.mock("@/hooks/useLeagueOfInterest", () => ({ useLeagueOfInterest: () => ({ ready: true, leagueIds: [] }) }));
vi.mock("@/components/home/LeagueTags", () => ({ LeagueTags: () => null }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => client }));

let failure = "";
let refresh: () => void;
const players = Array.from({ length: 501 }, (_, index) => ({
  player_id: String(index), player_name: "Demo " + index, team_id: "t", sport_slug: "basketball",
  two_pointers_made: index === 500 ? 9 : 0,
}));
const client = {
  channel: () => ({
    on(_type: string, _filter: unknown, cb: () => void) { refresh = cb; return this; },
    subscribe() {},
  }),
  removeChannel() {},
  from(table: string) {
    return {
      select() { return this; },
      order() { return this; },
      eq() { return this; },
      not() { return this; },
      is() { return this; },
      neq() { return this; },
      in(_field: string, ids: string[]) {
        if (table === "teams") return { data: [] };
        if (table !== "player_game_counts") return this;
        if (failure === "counts" && ids.includes("500")) return { error: true, data: null };
        return { data: ids.map(player_id => ({ player_id, games_played: 2 })) };
      },
      range(start: number, end: number) {
        if (table === "seasons") return { data: [{ id: "test", name: "Demo", sport: { slug: "basketball" }, is_active: true, end_date: "2099-01-01" }] };
        if (table === "season_teams") return { data: [{ season_id: "test", team_id: "t" }] };
        if (table === "player_stats") {
          if (failure === "page" && start > 0) return { data: null, error: true };
          return { data: players.slice(start, end + 1) };
        }
        return { data: [] };
      },
    };
  },
};

it("keeps totals from the second page and withholds partial averages until retry", async () => {
  failure = "counts";
  render(<LeagueLeadersPage />);
  expect(await screen.findByText("18 PTS")).toBeVisible();
  expect(screen.queryByText(/Per Game Averages/)).toBeNull();
  failure = "";
  fireEvent.click(screen.getByText("Try again"));
  expect(await screen.findByText(/Per Game Averages/)).toBeVisible();
});

it("distinguishes an initial failure from a failed realtime refresh", async () => {
  failure = "page";
  render(<LeagueLeadersPage />);
  expect(await screen.findByText("Stats unavailable")).toBeVisible();
  failure = "";
  fireEvent.click(screen.getByText("Try again"));
  await screen.findByText("18 PTS");
  failure = "page";
  act(() => refresh());
  expect(await screen.findByText(/out of date/)).toBeVisible();
  expect(screen.getByText("18 PTS")).toBeVisible();
});
