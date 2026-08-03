// ============================================================
// Volleyball per-player stat derivation — pure.
// ============================================================
// Derived from the terminal-action event ledger (we log rally-ending touches,
// not every contact), so efficiency figures are best-effort from terminal
// data: hitting % from kills vs attack errors, serve % from aces vs service
// errors. Non-terminal touches aren't tracked, so these read slightly high vs
// full DataVolley — documented, not fabricated.
// ============================================================

import type { MatchEvent } from "@/lib/supabase/types";

export type VolleyballPlayerStats = {
  playerId: string;
  points: number; // kills + aces + blocks
  kills: number;
  attackErrors: number;
  aces: number;
  serviceErrors: number;
  blocks: number;
  blockAssists: number;
  digs: number;
  assists: number;
  receptionErrors: number;
  freeBalls: number;
  otherErrors: number; // ball handling, net, foot, double contact
  hittingPct: number | null; // (kills - attackErrors) / (kills + attackErrors)
  servePct: number | null; // aces / (aces + serviceErrors)
};

export const EMPTY_VB_STATS: Omit<VolleyballPlayerStats, "playerId"> = {
  points: 0,
  kills: 0,
  attackErrors: 0,
  aces: 0,
  serviceErrors: 0,
  blocks: 0,
  blockAssists: 0,
  digs: 0,
  assists: 0,
  receptionErrors: 0,
  freeBalls: 0,
  otherErrors: 0,
  hittingPct: null,
  servePct: null,
};

const OTHER_ERROR_TYPES = new Set(["ball_handling_error", "net_fault", "foot_fault", "double_contact"]);

/** Aggregate a single player's stats across a set of (non-voided) events. */
export function computeVolleyballPlayerStats(playerId: string, events: MatchEvent[]): VolleyballPlayerStats {
  const s: VolleyballPlayerStats = { playerId, ...EMPTY_VB_STATS };

  for (const ev of events) {
    if (ev.voided_at) continue;
    if (ev.player_id !== playerId) continue;
    switch (ev.event_type) {
      case "kill": s.kills++; break;
      case "attack_error": s.attackErrors++; break;
      case "ace": s.aces++; break;
      case "service_error": s.serviceErrors++; break;
      case "block": s.blocks++; break;
      case "block_assist": s.blockAssists++; break;
      case "dig": s.digs++; break;
      case "assist": s.assists++; break;
      case "reception_error": s.receptionErrors++; break;
      case "free_ball": s.freeBalls++; break;
      default:
        if (OTHER_ERROR_TYPES.has(ev.event_type)) s.otherErrors++;
    }
  }

  s.points = s.kills + s.aces + s.blocks;
  const attackAttempts = s.kills + s.attackErrors;
  s.hittingPct = attackAttempts > 0 ? Math.round(((s.kills - s.attackErrors) / attackAttempts) * 1000) / 1000 : null;
  const serves = s.aces + s.serviceErrors;
  s.servePct = serves > 0 ? Math.round((s.aces / serves) * 1000) / 10 : null;
  return s;
}

/** Compute stats for every player who logged at least one event. */
export function computeAllVolleyballStats(events: MatchEvent[]): Map<string, VolleyballPlayerStats> {
  const ids = new Set<string>();
  for (const ev of events) {
    if (ev.voided_at) continue;
    if (ev.player_id) ids.add(ev.player_id);
  }
  const out = new Map<string, VolleyballPlayerStats>();
  for (const id of ids) out.set(id, computeVolleyballPlayerStats(id, events));
  return out;
}

/** Player-of-the-match candidates ranked by a simple weighted impact score. */
export function mvpCandidates(
  statsById: Map<string, VolleyballPlayerStats>,
  limit = 3
): VolleyballPlayerStats[] {
  const score = (s: VolleyballPlayerStats) =>
    s.kills * 2 + s.aces * 2 + s.blocks * 2 + s.blockAssists + s.digs + s.assists - s.attackErrors - s.serviceErrors;
  return [...statsById.values()]
    .filter((s) => s.points > 0 || s.digs > 0 || s.assists > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
}

export type VolleyballGameAverages = {
  playerId: string;
  games: number;
  killsPerGame: number;
  acesPerGame: number;
  blocksPerGame: number;
  digsPerGame: number;
  setsPerGame: number;
};

function avg(total: number, games: number): number {
  if (!games) return 0;
  return Number((total / games).toFixed(1));
}

/** Per-game averages for the player profile — mirrors the basketball Game
 * Averages pattern (leagueRanks.ts) rather than the season totals this
 * player's `VolleyballPlayerStats` otherwise carries. `setsPlayed` is the
 * count of distinct (match, set) pairs the player logged an event in. */
export function computeVolleyballGameAverages(
  stats: VolleyballPlayerStats,
  games: number,
  setsPlayed: number
): VolleyballGameAverages {
  return {
    playerId: stats.playerId,
    games,
    killsPerGame: avg(stats.kills, games),
    acesPerGame: avg(stats.aces, games),
    blocksPerGame: avg(stats.blocks, games),
    digsPerGame: avg(stats.digs, games),
    setsPerGame: avg(setsPlayed, games),
  };
}

export function fmtHittingPct(pct: number | null): string {
  if (pct === null) return "—";
  // Volleyball convention: .333 shown as ".333", negatives as "-.100"
  const sign = pct < 0 ? "-" : "";
  return `${sign}.${Math.abs(Math.round(pct * 1000)).toString().padStart(3, "0")}`;
}
