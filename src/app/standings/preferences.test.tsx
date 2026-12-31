import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LeagueTags } from "@/components/home/LeagueTags";
import { isSeasonLive, selectedLeagues } from "@/lib/utils/leagues";
import type { Season } from "@/lib/supabase/types";
import StandingsRootPage from "./page";

const { router, order } = vi.hoisted(() => ({ router: { replace: vi.fn() }, order: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { onAuthStateChange: (callback: (event: string, session: null) => void) => {
      callback("INITIAL_SESSION", null);
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    } },
    from: () => ({ select: () => ({ eq: () => ({ order }) }) }),
  }),
}));

const seasons = [
  { id: "a", name: "ACBL Season 8", sport: { slug: "basketball" } },
  { id: "b", name: "ACPL Season 3", sport: { slug: "football" } },
].map(s => ({ ...s, is_active: true, end_date: "2099-12-31" } as Season));

beforeEach(() => {
  router.replace.mockClear();
  order.mockReset().mockResolvedValue({ data: seasons });
});
afterEach(() => {
  cleanup();
  localStorage.removeItem("fenrix_league_ids");
  vi.useRealTimers();
});

it("keeps the Ghana closing date inclusive", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-05-31T23:59:59.999Z"));
  const s = { is_active: true, end_date: "2026-05-31" };
  expect(isSeasonLive(s)).toBe(true);
  vi.advanceTimersByTime(1);
  expect(isSeasonLive(s)).toBe(false);
});

it("drops expired and duplicate picks while preserving pick order", () => {
  expect(selectedLeagues(seasons, ["old", "b", "a", "b"])).toEqual([seasons[1], seasons[0]]);
});

it.each([
  ['["old","b","a"]', "football?season=b"],
  ['["b"]', "football?season=b"],
  ['["old"]', "basketball?season=a"],
  ["[]", "basketball?season=a"],
  ["bad json", "basketball?season=a"],
])("opens the right table once for %s", async (stored, path) => {
  localStorage.setItem("fenrix_league_ids", stored);
  render(<StandingsRootPage />);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/standings/" + path));
  expect(router.replace).toHaveBeenCalledTimes(1);
});

it("distinguishes failed reads from a real empty season", async () => {
  order.mockResolvedValueOnce({ error: {} }).mockResolvedValueOnce({ data: [] });
  render(<StandingsRootPage />);
  fireEvent.click(await screen.findByText("Try again"));
  expect(await screen.findByText("No active leagues right now.")).toBeInTheDocument();
  expect(router.replace).not.toHaveBeenCalled();
});

it("lets a fan browse all leagues without replacing their follows", async () => {
  localStorage.setItem("fenrix_league_ids", '["old","b"]');
  render(<LeagueTags mode="route" activeSportSlug="football" activeSeasonId="b" seasons={seasons} routeBase="/standings" />);
  await screen.findByText("Update leagues");
  expect(screen.queryByText("ACBL")).toBeNull();
  expect(screen.getByText("Update leagues")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Show all"));
  expect(screen.getByText("ACBL").closest("a")).toHaveAttribute("href", "/standings/basketball?season=a");
  expect(localStorage.getItem("fenrix_league_ids")).toBe('["old","b"]');
});
