"use client";

import { useMemo } from "react";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
import {
  buildFootballStatGroups,
  buildBasketballStatGroups,
  buildVolleyballStatGroups,
} from "@/lib/match/teamStats";
import { ComparisonShell, StatGroupList } from "./StatComparison";

type Props = {
  homeTeam?: Team;
  awayTeam?: Team;
  homeRoster: Player[];
  awayRoster: Player[];
  events: MatchEvent[];
  sport: Sport;
  /** Scoreboard totals — authoritative for goals/points (own goals included). */
  match?: Match;
  /** Submitted lineups — needed to know who counts as bench (basketball). */
  lineups?: MatchLineup[];
};

export function MatchCenter({
  homeTeam,
  awayTeam,
  homeRoster,
  awayRoster,
  events,
  sport,
  match,
  lineups = [],
}: Props) {
  const groups = useMemo(() => {
    const shared = {
      events,
      sport,
      match,
      homeRoster,
      awayRoster,
      homeTeamId: homeTeam?.id,
      awayTeamId: awayTeam?.id,
    };
    if (sport.slug === "basketball") return buildBasketballStatGroups({ ...shared, lineups });
    if (sport.slug === "football") return buildFootballStatGroups(shared);
    if (sport.slug === "volleyball") return buildVolleyballStatGroups(shared);
    return null;
  }, [events, sport, match, homeRoster, awayRoster, homeTeam?.id, awayTeam?.id, lineups]);

  if (!groups) return null;

  return (
    <ComparisonShell homeShort={homeTeam?.short_name} awayShort={awayTeam?.short_name} title="Team Comparison">
      <StatGroupList groups={groups} />
    </ComparisonShell>
  );
}
