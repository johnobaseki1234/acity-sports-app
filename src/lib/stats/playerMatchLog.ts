/**
 * Per-match performance log for a player profile — pure, derived from the
 * player's own (non-voided) event rows.
 *
 * The profile used to show a flat "last 10 events" list: ten rows that each
 * said "Goal · minute 34 · DRA vs ELI" with no date, no result, no sense of a
 * game as a unit. An athlete cannot screenshot that and say "this was my
 * match". This groups the same ledger into one row per game — opponent, date,
 * result, and the player's own stat line — which is the thing they share.
 */

import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";
import { humanizeEventType } from "@/lib/utils/humanizeEventType";
import { getMatchOutcome } from "@/lib/utils/matchResult";

export type PlayerMatchEventRow = {
  event_type: string;
  period?: number | null;
  created_at: string;
  match?: {
    id: string;
    scheduled_at?: string | null;
    status?: string | null;
    home_team_id?: string | null;
    away_team_id?: string | null;
    home_score?: number | null;
    away_score?: number | null;
    home_shootout_score?: number | null;
    away_shootout_score?: number | null;
    home_penalty_score?: number | null;
    away_penalty_score?: number | null;
    home_team?: { short_name?: string | null } | null;
    away_team?: { short_name?: string | null } | null;
  } | null;
};

export type PlayerMatchLogRow = {
  matchId: string;
  date: string | null;
  /** "DRA 2–1 ELI" style; null when the match hasn't finished. */
  scoreline: string | null;
  opponentShort: string;
  /** Result from the player's team's perspective, when their team is known. */
  result: "W" | "D" | "L" | null;
  /** Formatted outcome badge, e.g. "W (PEN)", "L (PEN)" or "W", "L", "D". */
  resultDisplay?: string | null;
  /** Compressed contribution line, e.g. "2 Goals · 1 Assist". Empty if none. */
  contribution: string;
  /** Sort key — finished games first, newest first. */
  sortAt: number;
};

/** Human labels for the handful of event types worth surfacing per match. */
const CONTRIB_LABELS: Record<string, { one: string; many: string }> = {
  goal: { one: "Goal", many: "Goals" },
  penalty_scored: { one: "Goal", many: "Goals" },
  assist: { one: "Assist", many: "Assists" },
  save: { one: "Save", many: "Saves" },
  yellow_card: { one: "Yellow", many: "Yellows" },
  red_card: { one: "Red", many: "Reds" },
  tackle: { one: "Tackle", many: "Tackles" },
  interception: { one: "Interception", many: "Interceptions" },
  kill: { one: "Kill", many: "Kills" },
  ace: { one: "Ace", many: "Aces" },
  block: { one: "Block", many: "Blocks" },
  dig: { one: "Dig", many: "Digs" },
};

/** Order contributions are listed in — most headline first. */
const CONTRIB_ORDER = [
  "goal",
  "penalty_scored",
  "assist",
  "kill",
  "ace",
  "block",
  "save",
  "dig",
  "tackle",
  "interception",
  "yellow_card",
  "red_card",
];

/**
 * @param events  a player's own event rows (already voided-filtered), each
 *                joined to its match
 * @param teamId  the player's current team id, for W/D/L perspective
 */
export function buildPlayerMatchLog(
  events: PlayerMatchEventRow[],
  teamId?: string | null
): PlayerMatchLogRow[] {
  const byMatch = new Map<string, { row: PlayerMatchEventRow["match"]; counts: Map<string, number> }>();

  for (const e of events) {
    const m = e.match;
    if (!m?.id) continue;
    let entry = byMatch.get(m.id);
    if (!entry) {
      entry = { row: m, counts: new Map() };
      byMatch.set(m.id, entry);
    }
    // A shootout still belongs in the result, but never adds a player goal.
    if (e.event_type === "penalty_scored" && (e.period ?? 1) >= FOOTBALL_SHOOTOUT_PERIOD) continue;
    entry.counts.set(e.event_type, (entry.counts.get(e.event_type) ?? 0) + 1);
  }

  const rows: PlayerMatchLogRow[] = [];
  for (const [matchId, { row: m, counts }] of byMatch) {
    if (!m) continue;
    const finished = m.status === "finished";
    const hs = m.home_score ?? 0;
    const as = m.away_score ?? 0;
    const homeShort = m.home_team?.short_name ?? "HOME";
    const awayShort = m.away_team?.short_name ?? "AWAY";

    const isHome = !!teamId && m.home_team_id === teamId;
    const isAway = !!teamId && m.away_team_id === teamId;
    const opponentShort = isHome ? awayShort : isAway ? homeShort : `${homeShort}/${awayShort}`;

    let result: PlayerMatchLogRow["result"] = null;
    let resultDisplay: PlayerMatchLogRow["resultDisplay"] = null;
    if (finished && (isHome || isAway) && teamId) {
      const outcome = getMatchOutcome(m as Parameters<typeof getMatchOutcome>[0], teamId);
      result = outcome.result;
      resultDisplay = outcome.badge;
    }

    const contribution = CONTRIB_ORDER.map((type) => {
      const n = counts.get(type) ?? 0;
      if (n === 0) return null;
      const label = CONTRIB_LABELS[type];
      const text = label ? (n === 1 ? label.one : label.many) : humanizeEventType(type);
      return `${n} ${text}`;
    })
      .filter(Boolean)
      .join(" · ");

    const at = m.scheduled_at ? new Date(m.scheduled_at).getTime() : new Date(0).getTime();
    rows.push({
      matchId,
      date: m.scheduled_at ?? null,
      scoreline: finished ? `${homeShort} ${hs}–${as} ${awayShort}` : null,
      opponentShort,
      result,
      resultDisplay,
      contribution,
      // Finished games sort above unfinished; within each, newest first.
      sortAt: (finished ? 1e15 : 0) + at,
    });
  }

  return rows.sort((a, b) => b.sortAt - a.sortAt);
}
