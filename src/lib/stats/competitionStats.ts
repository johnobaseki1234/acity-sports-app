/**
 * Per-COMPETITION player statistics (phase-bf).
 *
 * `player_stats` is a career-wide aggregate with no season column, so the
 * Leaders page normally scopes it by "teams rostered in this league". That
 * proxy cannot separate ACPL's League from its Agha Cup and Super Cup — the
 * same teams contest all three. This aggregates straight from the event
 * ledger instead, filtered to a specific competition's matches, so each
 * competition's board reflects only what happened in that competition.
 *
 * Pure: callers supply already-fetched rows.
 */

import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";

export type LedgerEvent = {
  period?: number | null;
  match_id: string;
  player_id: string | null;
  assist_player_id?: string | null;
  team_id: string | null;
  event_type: string;
  voided_at?: string | null;
};

export type CompetitionStatRow = {
  player_id: string;
  team_id: string | null;
  goals: number;
  assists: number;
  appearances: number;
  tackles: number;
  interceptions: number;
  saves: number;
};

/** Legacy `tackle_won` rows still count alongside the live `tackle` type. */
const TACKLE_TYPES = new Set(["tackle", "tackle_won"]);

/** Goal-scoring event types. `own_goal` is excluded: it credits the opponent
 *  on the scoreboard and must never appear as a striker's goal. */
const GOAL_TYPES = new Set(["goal", "penalty_scored"]);

/** A submitted starting-XI slot: proof a player took the field even if they
 *  never logged a personal event. */
export type LineupStarter = {
  match_id: string;
  player_id: string;
  team_id: string | null;
};

/**
 * @param events   match events across any competitions
 * @param matchIds ids of the matches belonging to the selected competition(s)
 * @param starters submitted starters, so a quiet 90 minutes still counts as an
 *        appearance. Omit to keep the pure event-derived behaviour.
 */
export function aggregateCompetitionStats(
  events: LedgerEvent[],
  matchIds: Set<string>,
  starters: LineupStarter[] = []
): CompetitionStatRow[] {
  const rows = new Map<string, CompetitionStatRow>();
  const appearances = new Map<string, Set<string>>(); // player -> match ids

  const row = (playerId: string, teamId: string | null) => {
    let r = rows.get(playerId);
    if (!r) {
      r = {
        player_id: playerId,
        team_id: teamId,
        goals: 0,
        assists: 0,
        appearances: 0,
        tackles: 0,
        interceptions: 0,
        saves: 0,
      };
      rows.set(playerId, r);
    }
    if (!r.team_id && teamId) r.team_id = teamId;
    return r;
  };

  for (const e of events) {
    if (e.voided_at || (e.period ?? 1) >= FOOTBALL_SHOOTOUT_PERIOD) continue;
    if (!matchIds.has(e.match_id)) continue;

    if (e.player_id) {
      const r = row(e.player_id, e.team_id);
      if (GOAL_TYPES.has(e.event_type)) r.goals++;
      if (TACKLE_TYPES.has(e.event_type)) r.tackles++;
      if (e.event_type === "interception") r.interceptions++;
      if (e.event_type === "save") r.saves++;
      // Any recorded involvement counts as an appearance in this competition.
      let seen = appearances.get(e.player_id);
      if (!seen) appearances.set(e.player_id, (seen = new Set()));
      seen.add(e.match_id);
    }

    if (e.assist_player_id) {
      const r = row(e.assist_player_id, e.team_id);
      r.assists++;
      let seen = appearances.get(e.assist_player_id);
      if (!seen) appearances.set(e.assist_player_id, (seen = new Set()));
      seen.add(e.match_id);
    }
  }

  for (const s of starters) {
    if (!matchIds.has(s.match_id)) continue;
    row(s.player_id, s.team_id);
    let seen = appearances.get(s.player_id);
    if (!seen) appearances.set(s.player_id, (seen = new Set()));
    seen.add(s.match_id);
  }

  for (const [playerId, matches] of appearances) {
    const r = rows.get(playerId);
    if (r) r.appearances = matches.size;
  }

  return [...rows.values()];
}
