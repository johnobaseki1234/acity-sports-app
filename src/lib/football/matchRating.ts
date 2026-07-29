/**
 * Bridges the raw match data every football view already has (roster, lineups,
 * event ledger, match row) into the pure rating and involvement engines, so the
 * box score and the player drawer can never disagree about a player's minutes
 * or rating.
 */

import type { Match, MatchEvent, MatchLineup, Player, Sport } from "@/lib/supabase/types";
import { computeSingleGameStats, type SingleGameStats } from "@/lib/utils/singleGameStats";
import { computePlayerInvolvement, type PlayerInvolvement } from "@/lib/football/involvement";
import { resolvePositionFamily, type PositionFamily } from "@/lib/football/position";
import { computeFootballRating, type FootballRating } from "@/lib/ratings/football";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";

export type FootballPlayerLine = {
  stats: SingleGameStats;
  involvement: PlayerInvolvement;
  family: PositionFamily | null;
  rating: FootballRating;
};

export function matchLengthMinutes(sport: Sport): number {
  return (sport.periods?.duration_minutes ?? 45) * (sport.periods?.count ?? 2);
}

export function buildFootballPlayerLine(input: {
  player: Player;
  events: MatchEvent[];
  lineups: MatchLineup[];
  sport: Sport;
  match?: Match;
}): FootballPlayerLine {
  const { player, events, lineups, sport, match } = input;

  const lineupRow = lineups.find((l) => l.player_id === player.id && l.submitted_at);
  const length = matchLengthMinutes(sport);
  const stats = computeSingleGameStats(player.id, events, sport);

  // Lineup submission is per team — one side having named an XI says nothing
  // about the other, so each is judged on its own.
  const lineupKnown = lineups.some((l) => l.submitted_at && l.team_id === player.team_id);

  const involvement = computePlayerInvolvement({
    playerId: player.id,
    isStarter: Boolean(lineupRow?.is_starter),
    events: reconcileMatchEvents(events, "asc"),
    matchLengthMinutes: length,
    lineupKnown,
  });

  const family = resolvePositionFamily({
    slotId: lineupRow?.slot_id,
    positionInFormation: lineupRow?.position_in_formation,
    rosterPosition: player.position,
  });

  // Conceded = the opponent's score. Fenrix has no per-spell concession data,
  // the same whole-match simplification the clean-sheet DB view already makes.
  const goalsConceded = match
    ? player.team_id === match.home_team_id
      ? match.away_score
      : player.team_id === match.away_team_id
        ? match.home_score
        : 0
    : 0;

  const ownGoals = events.filter(
    (e) => !e.voided_at && e.player_id === player.id && e.event_type === "own_goal"
  ).length;

  const rating = computeFootballRating({
    family,
    minutesPlayed: involvement.minutesPlayed,
    matchLengthMinutes: length,
    isAppearance: involvement.isAppearance,
    goals: stats.score,
    assists: stats.assists,
    shots: stats.shots,
    shotsOnTarget: stats.shotsOnTarget,
    tackles: stats.tackles,
    interceptions: stats.interceptions,
    clearances: stats.clearances,
    saves: stats.saves,
    yellowCards: stats.yellowCards,
    redCards: stats.redCards,
    ownGoals,
    cleanSheet: Boolean(match) && goalsConceded === 0 && involvement.isAppearance,
    goalsConceded,
  });

  return { stats, involvement, family, rating };
}
