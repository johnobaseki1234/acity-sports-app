import { expect, it } from "vitest";
import type { Match, MatchEvent, MatchLineup, Player } from "@/lib/supabase/types";
import { courtPlayers, openingLineups } from "./openingLineups";

const match = { id: "demo", home_team_id: "home", away_team_id: "away" } as Match;
const team = (side: string) => Array.from({ length: 9 }, (_,i) => ({
  id: side + i, team_id: side, name: "Demo " + i, jersey_number: i + 1, position: "PG",
} as Player));
const roster = [...team("home"), ...team("away")];
const ids = (side: string, n: number) => team(side).slice(0,n).map(p => p.id);
const tip = { id: "start", period: 1, event_type: "quarter_start",
  details: { home_five: ids("home",5), away_five: ids("away",5) } } as MatchEvent;

it("restores the scorer's opening fives without requiring a coach submission", () => {
  const rows = openingLineups(match, "basketball", [], [tip], roster);
  expect(rows).toHaveLength(10);
  expect(new Set(rows.slice(0,5).map(r => r.slot_id)).size).toBe(5);
  expect(openingLineups(match, "basketball", [], [{ ...tip, voided_at: "void" }], roster)).toEqual([]);
});

it("keeps coach positions and supplies the other team's eight from kickoff", () => {
  const event = { ...tip, event_type: "half_start", details: {
    home_eight: ids("home",8), away_eight: ids("away",8),
  } };
  const rows = openingLineups(match, "football", [], [event], roster);
  const coach = rows.slice(0,8).map(r => ({ ...r, x: 42 }));
  const mixed = openingLineups(match, "football", coach, [event], roster);
  expect(mixed).toHaveLength(16);
  expect(mixed.slice(0,8)).toEqual(coach);
  expect(mixed[8].slot_id).toBe("gk");
  expect(mixed[8].player_id).toBe("away0");
});

it("rejects cross-team picks, duplicates and missing starters", () => {
  const coach = [{ team_id: "home", is_starter: true }] as MatchLineup[];
  const event = { ...tip, details: { home_five: ids("away",5), away_five: Array(5).fill("away1") } };
  expect(openingLineups(match, "basketball", coach, [event], roster)).toEqual(coach);
  expect(courtPlayers(roster, [], new Set())).toEqual([]);
  expect(courtPlayers(roster, ids("home",5), new Set(["home1"])).map(p => p.id).sort())
    .toEqual(["home0","home2","home3","home4"]);
});
