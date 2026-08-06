/**
 * Football key incidents — the broadcast "match ticker" strip.
 *
 * Pure and derived: reads the SAME event ledger the feed, box score and match
 * report already read, then keeps only the moments a fan opening the page
 * needs in the first three seconds. Everything else (shots, tackles, corners,
 * clearances) stays in the tabs below where it belongs.
 *
 * Nothing here queries or stores anything. An incident that is not in the
 * ledger simply does not exist, and the strip renders nothing rather than a
 * placeholder.
 */

import type { MatchEvent, Player } from "@/lib/supabase/types";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";
import { FOOTBALL_SHOOTOUT_PERIOD, FOOTBALL_REGULATION_PERIODS } from "./matchPhases";

export type IncidentKind =
  | "goal"
  | "own_goal"
  | "penalty_scored"
  | "penalty_miss"
  | "yellow_card"
  | "red_card"
  | "substitution";

export type KeyIncident = {
  id: string;
  kind: IncidentKind;
  /** Which side the incident is credited to on the scoreboard. Own goals are
   *  attributed to the team that BENEFITS, matching how the score is computed. */
  side: "home" | "away" | null;
  /** Minute label already formatted for display ("45+2'", "78'", or "" when
   *  the scorer never typed one — the ledger allows a null minute). */
  minute: string;
  /** Sort key: the raw minute, or Infinity-safe fallback for unminuted rows. */
  minuteValue: number;
  /** Half the incident occurred in — outranks the minute when sorting. */
  period: number;
  primaryName: string;
  /** Assist provider on a goal, or the player replaced on a substitution. */
  secondaryName?: string;
  secondaryLabel?: "assist" | "off";
};

/** Only these move a match. Shots, set pieces and defensive actions do not. */
const KEY_TYPES = new Set<string>([
  "goal",
  "own_goal",
  "penalty_scored",
  "penalty_miss",
  "penalty_missed", // legacy spelling
  "yellow_card",
  "red_card",
  "substitution",
]);

function normaliseKind(eventType: string): IncidentKind | null {
  if (eventType === "penalty_missed") return "penalty_miss";
  if (KEY_TYPES.has(eventType)) return eventType as IncidentKind;
  return null;
}

/**
 * Formats the minute the way broadcast graphics do. Stoppage time inside a
 * half reads "45+2'", because a raw "47'" in the first half is wrong. The
 * half length is configurable per match, so a 30-minute half shows "30+2'".
 */
function formatMinute(
  raw: number | null | undefined,
  period: number,
  periodLength: number
): string {
  if (raw == null) return "";
  // Regulation halves end at 1× and 2× the period length; beyond is added time.
  const boundary = period === 1 ? periodLength : period === 2 ? periodLength * 2 : null;
  if (boundary !== null && raw > boundary) return `${boundary}+${raw - boundary}'`;
  return `${raw}'`;
}

/**
 * Builds the ordered incident strip.
 *
 * @param roster every player from both teams — used to resolve the assist
 *        provider, whose name is NOT joined onto match_events (only
 *        `player_id` is). This avoids a second query and keeps one source of
 *        truth for player names.
 */
export function buildKeyIncidents(input: {
  events: MatchEvent[];
  roster: Player[];
  homeTeamId: string;
  awayTeamId: string;
  /** Regulation half length in minutes — drives stoppage-time labels. */
  periodLengthMinutes?: number;
}): KeyIncident[] {
  const { events, roster, homeTeamId, awayTeamId, periodLengthMinutes = 45 } = input;
  const byId = new Map(roster.map((p) => [p.id, p]));

  return reconcileMatchEvents(events, "asc")
    .filter((e) => !e.voided_at)
    // The shootout is its own graphic, never part of the running match ticker.
    .filter((e) => (e.period ?? 1) < FOOTBALL_SHOOTOUT_PERIOD)
    .flatMap<KeyIncident>((e) => {
      const kind = normaliseKind(e.event_type);
      if (!kind) return [];

      const isHome = e.team_id === homeTeamId;
      const isAway = e.team_id === awayTeamId;
      // An own goal is logged against the conceding team but credits the
      // opponent, so the ticker shows it on the side that gained the goal.
      const side: "home" | "away" | null =
        kind === "own_goal"
          ? isHome
            ? "away"
            : isAway
              ? "home"
              : null
          : isHome
            ? "home"
            : isAway
              ? "away"
              : null;

      const primaryName = e.player?.name ?? "";
      if (!primaryName) return []; // an unattributed key incident tells a fan nothing

      let secondaryName: string | undefined;
      let secondaryLabel: "assist" | "off" | undefined;

      if (kind === "goal" || kind === "penalty_scored") {
        const assist = e.assist_player_id ? byId.get(e.assist_player_id) : undefined;
        if (assist) {
          secondaryName = assist.name;
          secondaryLabel = "assist";
        }
      } else if (kind === "substitution") {
        const outName = (e.details as { player_out_name?: string } | null)?.player_out_name;
        if (outName) {
          secondaryName = outName;
          secondaryLabel = "off";
        }
      }

      return [
        {
          id: e.id,
          kind,
          side,
          minute: formatMinute(e.match_minute, e.period ?? 1, periodLengthMinutes),
          // Unminuted rows sort last within their period rather than at 0'.
          minuteValue: e.match_minute ?? Number.MAX_SAFE_INTEGER,
          period: e.period ?? 1,
          primaryName,
          secondaryName,
          secondaryLabel,
        },
      ];
    })
    // A ticker reads in MATCH time, not ledger time. Those differ whenever a
    // scorer back-fills an incident they missed, or corrects a minute after
    // the fact — both routine. Ledger order (already applied above) survives
    // as the tie-break, so unminuted rows keep a stable, sensible position.
    .sort((a, b) => a.period - b.period || a.minuteValue - b.minuteValue);
}

/** True when the match ran past the two regulation halves. */
export function wentToExtraTime(events: MatchEvent[]): boolean {
  return events.some(
    (e) =>
      !e.voided_at &&
      (e.period ?? 1) > FOOTBALL_REGULATION_PERIODS &&
      (e.period ?? 1) < FOOTBALL_SHOOTOUT_PERIOD
  );
}
