import { expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { FootballMatchHero } from "./FootballMatchHero";
import { buildPlayByPlay } from "@/lib/match/playByPlay";
import { computeMomentum } from "@/lib/match/momentum";
import { computePeriodScores } from "@/lib/utils/periodScores";
import { computeSingleGameStats } from "@/lib/utils/singleGameStats";
import type { Match, MatchEvent, Sport } from "@/lib/supabase/types";

const match = {
  home_team_id: "h", away_team_id: "a", status: "finished", current_period: 5,
  home_score: 1, away_score: 1, home_shootout_score: 4, away_shootout_score: 2,
} as Match;
const scoring_rules = { goal: 1, own_goal: 1, penalty_scored: 1 };
const sport: Sport = {
  id: "football", name: "Football", icon: "", created_at: "", slug: "football", scoring_rules,
  periods: { count: 2, name: "half", duration_minutes: 45 },
  event_types: Object.keys(scoring_rules).map(type => ({
    type, label: type, icon: "", affects_score: true, score_value: 1, requires_player: true, color: "green",
  })),
};
const row = (name: string, event_type: string, period: number, team_id = "h") =>
  ({ id: name, event_type, period, team_id, player_id: name, player: { name } } as MatchEvent);
const events = [
  row("Regulation", "penalty_scored", 1), row("Defender", "own_goal", 3),
  row("Caution", "yellow_card", 2), row("Dismissal", "red_card", 4),
  row("Second caution", "yellow_card", 4),
  ...Array.from({ length: 6 }, (_, i) => row("Kicker " + i, "penalty_scored", 5, i < 4 ? "h" : "a")),
  row("Miss", "penalty_miss", 5), row("Legacy", "penalty_missed", 5),
];

it("shows only the shootout tally alongside match scorers and cards", () => {
  render(<FootballMatchHero match={match} events={events} roster={[]} isLive={false} periodLabel="FT" />);
  expect(screen.getByText("4–2 pens")).toBeInTheDocument();
  const home = within(screen.getByLabelText("home match events"));
  for (const name of ["Regulation", "Caution", "Dismissal", "Second caution"]) {
    expect(home.getByText(name)).toBeInTheDocument();
  }
  expect(within(screen.getByLabelText("away match events")).getByText("Defender")).toBeInTheDocument();
  expect(screen.queryByText(/Kicker|Miss|Legacy/)).toBeNull();
});

it("keeps kicks out of player points, period totals, momentum and running scores", () => {
  const sides = { homeTeamId: "h", awayTeamId: "a" };
  expect(computeSingleGameStats("Kicker 0", events, sport).score).toBe(0);
  expect(computeSingleGameStats("Regulation", events, sport).score).toBe(1);
  expect(computeMomentum({ ...sides, events, sport }).points.at(-1)).toMatchObject({ home: 1, away: 1 });
  const feed = buildPlayByPlay(events, sport, match);
  expect(feed.every(r => r.event.period < 5)).toBe(true);
  expect(feed[0].runningScore).toEqual({ home: 1, away: 1 });
  const periods = computePeriodScores({ ...sides, events, sportSlug: "football", periodCount: 2, scoringRules: sport.scoring_rules });
  expect(periods.map(p => [p.home, p.away])).toEqual([[1, 0], [0, 0], [0, 1], [0, 0]]);
});
