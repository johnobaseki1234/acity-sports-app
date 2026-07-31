"use client";

import { useMemo } from "react";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
import { sumRosterStats, buildFootballStatGroups, buildBasketballStatGroups } from "@/lib/match/teamStats";
import { ComparisonShell, StatGroupList, SplitStatBar } from "./StatComparison";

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
    return null;
  }, [events, sport, match, homeRoster, awayRoster, homeTeam?.id, awayTeam?.id, lineups]);

  if (groups) {
    return (
      <ComparisonShell homeShort={homeTeam?.short_name} awayShort={awayTeam?.short_name} title="Team Comparison">
        <StatGroupList groups={groups} />
      </ComparisonShell>
    );
  }

  return <VolleyballCenter {...{ homeTeam, awayTeam, homeRoster, awayRoster, events, sport }} />;
}

/** Volleyball keeps its existing minimal comparison — its console tracks a
 *  different metric set and is out of scope for this pass. */
function VolleyballCenter({
  homeTeam,
  awayTeam,
  homeRoster,
  awayRoster,
  events,
  sport,
}: {
  homeTeam?: Team;
  awayTeam?: Team;
  homeRoster: Player[];
  awayRoster: Player[];
  events: MatchEvent[];
  sport: Sport;
}) {
  const home = useMemo(() => sumRosterStats(homeRoster, events, sport), [homeRoster, events, sport]);
  const away = useMemo(() => sumRosterStats(awayRoster, events, sport), [awayRoster, events, sport]);

  return (
    <ComparisonShell homeShort={homeTeam?.short_name} awayShort={awayTeam?.short_name} title="Team Comparison">
      <div className="flex w-full flex-col gap-y-4">
        <SplitStatBar label="Points" home={home.score} away={away.score} />
        <SplitStatBar label="Blocks" home={home.blocks} away={away.blocks} />
      </div>
    </ComparisonShell>
  );
}
