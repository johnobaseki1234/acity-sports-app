import type { Match, MatchEvent, Team } from "@/lib/supabase/types";
import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";

export type HeaderTeam = Pick<Team, "id" | "name" | "short_name" | "primary_color" | "logo_url"> & { slug?: string };
export type HeaderMatch = Pick<Match, "status" | "scheduled_at" | "home_team_id" | "away_team_id" |
  "home_score" | "away_score" | "current_period" | "stage" | "period_length_minutes" |
  "home_shootout_score" | "away_shootout_score" | "home_timeouts_left" | "away_timeouts_left"> & {
  home_team?: HeaderTeam;
  away_team?: HeaderTeam;
  season?: { name: string } | null;
  venue?: string;
  matchday?: number | null;
};

type Score = Pick<Match, "home_team_id" | "away_team_id" | "home_score" | "away_score">;
type Row = Pick<MatchEvent, "team_id" | "event_type" | "period" | "voided_at">;

// Some trigger versions sum by the player's team, including own goals.
// Only repair that exact signature. Never flip a correct score a second time
// or replace a manual result with an incomplete event list.
export function correctOwnGoals<T extends Score>(match: T, events: Row[]): T {
  let home = 0, away = 0, swing = 0;
  for (const e of events) {
    if (e.voided_at || e.period >= FOOTBALL_SHOOTOUT_PERIOD) continue;
    if (!["goal", "penalty_scored", "own_goal"].includes(e.event_type)) continue;
    const isHome = e.team_id === match.home_team_id;
    if (!isHome && e.team_id !== match.away_team_id) continue;
    if (isHome) home++;
    else away++;
    if (e.event_type === "own_goal") swing += isHome ? 1 : -1;
  }
  return swing && home === match.home_score && away === match.away_score
    ? { ...match, home_score: home - swing, away_score: away + swing }
    : match;
}

// FIBA article 41. The other team is in bonus after four team fouls.
export const TEAM_FOUL_LIMIT = 4;
export const TEAM_FOUL_TYPES = ["foul", "technical_foul"];

export function basketballFouls(match: Score & Pick<Match, "current_period">, events: Row[], quarters = 4) {
  const period = match.current_period || 1;
  const start = Math.min(period, quarters);
  const count = (id: string) => events.filter(e =>
    !e.voided_at && e.team_id === id && TEAM_FOUL_TYPES.includes(e.event_type) &&
    (e.period ?? 1) >= start && (e.period ?? 1) <= period
  ).length;
  const home = count(match.home_team_id);
  const away = count(match.away_team_id);
  return { home, away, homeBonus: away >= TEAM_FOUL_LIMIT, awayBonus: home >= TEAM_FOUL_LIMIT };
}
