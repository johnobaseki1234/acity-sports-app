/**
 * Football match phases — regulation, extra time and penalty shootout.
 *
 * Fenrix has no shootout table and no `is_extra_time` column: the ledger's
 * `period` field is the only phase signal, and the scorer advances it with the
 * same "start next period" control every sport uses. So the phase model is a
 * period convention, applied consistently here and nowhere else:
 *
 *   period 1–2  regulation halves
 *   period 3–4  extra-time halves
 *   period 5+   penalty shootout
 *
 * IMPORTANT — nothing produces these periods today. The scorer console ends a
 * football match at the end of period 2 (`endPeriod` treats the last scheduled
 * period as full time for football), so extra time and shootouts cannot be
 * recorded yet. These readers therefore return empty for every current match
 * and the UI simply omits those sections — they never render placeholder or
 * invented data. Wiring the console to allow ET/shootout is a separate change.
 */

import type { MatchEvent } from "@/lib/supabase/types";

export const FOOTBALL_REGULATION_PERIODS = 2;
export const FOOTBALL_EXTRA_TIME_PERIODS = [3, 4] as const;
export const FOOTBALL_SHOOTOUT_PERIOD = 5;

/** Penalty outcomes. `penalty_missed` is a legacy spelling kept for old rows. */
const SHOOTOUT_SCORED = "penalty_scored";
const SHOOTOUT_MISSED = new Set(["penalty_miss", "penalty_missed"]);

export function isShootoutKick(event: Pick<MatchEvent, "period" | "event_type">): boolean {
  return (event.period ?? 1) >= FOOTBALL_SHOOTOUT_PERIOD &&
    (event.event_type === SHOOTOUT_SCORED || SHOOTOUT_MISSED.has(event.event_type));
}

export type ShootoutKick = {
  id: string;
  scored: boolean;
  playerName?: string;
};

export type Shootout = {
  home: ShootoutKick[];
  away: ShootoutKick[];
  homeScore: number;
  awayScore: number;
};

function activeSorted(events: MatchEvent[]): MatchEvent[] {
  return events
    .filter((e) => !e.voided_at)
    .slice()
    .sort((a, b) => {
      const as = a.sequence ?? null;
      const bs = b.sequence ?? null;
      if (as !== null && bs !== null && as !== bs) return as - bs;
      const at = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bt = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (at !== bt) return at - bt;
      return a.id < b.id ? -1 : 1;
    });
}

/** True when any non-voided event was logged in an extra-time period. */
export function hasExtraTime(events: MatchEvent[]): boolean {
  return events.some(
    (e) =>
      !e.voided_at &&
      (e.period ?? 1) > FOOTBALL_REGULATION_PERIODS &&
      (e.period ?? 1) < FOOTBALL_SHOOTOUT_PERIOD
  );
}

/** Reads the shootout off the ledger, or null when this match never had one. */
export function buildShootout(
  events: MatchEvent[],
  homeTeamId: string,
  awayTeamId: string
): Shootout | null {
  const kicks = activeSorted(events).filter(isShootoutKick);
  if (kicks.length === 0) return null;

  const home: ShootoutKick[] = [];
  const away: ShootoutKick[] = [];
  for (const k of kicks) {
    const kick: ShootoutKick = {
      id: k.id,
      scored: k.event_type === SHOOTOUT_SCORED,
      playerName: k.player?.name,
    };
    if (k.team_id === homeTeamId) home.push(kick);
    else if (k.team_id === awayTeamId) away.push(kick);
  }

  return {
    home,
    away,
    homeScore: home.filter((k) => k.scored).length,
    awayScore: away.filter((k) => k.scored).length,
  };
}

/** Goals per phase for one team, keyed by period. */
export function goalsByPeriod(
  events: MatchEvent[],
  homeTeamId: string,
  awayTeamId: string,
  scoringRules: Record<string, number>
): { period: number; home: number; away: number }[] {
  const byPeriod = new Map<number, { home: number; away: number }>();

  for (const e of events) {
    if (e.voided_at) continue;
    const value = scoringRules[e.event_type];
    if (value == null) continue;
    const period = e.period ?? 1;
    // The shootout is not part of the match score.
    if (period >= FOOTBALL_SHOOTOUT_PERIOD) continue;

    if (!byPeriod.has(period)) byPeriod.set(period, { home: 0, away: 0 });
    const row = byPeriod.get(period)!;

    // Own goals are logged against the conceding side, credited to the other.
    const isHome = e.team_id === homeTeamId;
    const isAway = e.team_id === awayTeamId;
    const creditsHome = e.event_type === "own_goal" ? isAway : isHome;
    const creditsAway = e.event_type === "own_goal" ? isHome : isAway;
    if (creditsHome) row.home += value;
    else if (creditsAway) row.away += value;
  }

  // Always show both regulation halves, even at 0–0.
  for (let p = 1; p <= FOOTBALL_REGULATION_PERIODS; p++) {
    if (!byPeriod.has(p)) byPeriod.set(p, { home: 0, away: 0 });
  }

  return [...byPeriod.entries()]
    .sort(([a], [b]) => a - b)
    .map(([period, v]) => ({ period, ...v }));
}

export function footballPeriodLabel(period: number): string {
  if (period === 1) return "1st Half";
  if (period === 2) return "2nd Half";
  if (period === 3) return "ET 1st";
  if (period === 4) return "ET 2nd";
  return "Shootout";
}
