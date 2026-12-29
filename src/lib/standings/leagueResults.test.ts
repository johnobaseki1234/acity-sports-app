import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { leagueActivity, leagueResults } from "./leagueResults";
import { computeStandings } from "@/lib/utils/standings";
import { enrichBasketballStandings } from "@/lib/utils/basketballStandings";
import type { Season } from "@/lib/supabase/types";

const game = { home_team_id: "a", away_team_id: "b", home_score: 2, away_score: 1, status: "finished" };
const season = { id: "s", standings_config: { points_win: 3, points_loss: 0, points_draw: 1 } } as Season;

function database(matches: object[], fail = false) {
  return createClient("https://league.invalid", "test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      const q = url.searchParams;
      if (init?.method === "HEAD") {
        expect(q.getAll("or")).toHaveLength(2);
        expect(q.get("status")).toBe("eq.finished");
        expect(q.get("playoff_series_id")).toBe("is.null");
        return new Response(null, { headers: { "content-range": "*/1234" } });
      }
      if (url.pathname.endsWith("/season_teams")) return Response.json(["a", "b"].map(id => ({ team: { id } })));
      const start = Number(q.get("offset"));
      if (fail && start) return Response.json({ message: "failed" }, { status: 400 });
      return Response.json(matches.slice(start, start + Number(q.get("limit"))));
    } },
  });
}

describe("league records", () => {
  it("keeps legacy results and excludes cups, playoffs, unfinished and invalid games", async () => {
    const extra = [{ stage: "cup" }, { match_type: "friendly" }, { match_type: "tournament" },
      { playoff_series_id: "series" }, { status: "live" }, { status: "postponed" },
      { away_team_id: "x" }, { away_team_id: "a" }, { home_score: null }];
    const { teams, results, matches } = await leagueResults(database([
      game, { ...game, stage: "league", match_type: "league" },
      ...extra.map(fields => ({ ...game, ...fields })),
    ]), "s");
    expect(matches).toHaveLength(extra.length + 2);
    expect(results).toHaveLength(2);
    expect(computeStandings({ teams, matches: results, season })[0]).toMatchObject({ played: 2, points: 6 });
  });

  it("includes late pages and rejects partial standings", async () => {
    const games = Array(1001).fill(game);
    expect((await leagueResults(database(games), "s")).results).toHaveLength(1001);
    await expect(leagueResults(database(games, true), "s")).rejects.toThrow();
    expect(await leagueActivity(database([]), "s")).toBe(1234);
  });

  it("a tied basketball score cannot give both teams a losing streak", async () => {
    const { teams, results } = await leagueResults(database([{ ...game, away_score: 2 }]), "s");
    const table = computeStandings({ teams, matches: results, season, sportSlug: "basketball" });
    expect(enrichBasketballStandings(table, results).map(t => t.streak)).toEqual([null, null]);
  });
});
