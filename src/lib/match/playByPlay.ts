import { isShootoutKick } from "@/lib/football/matchPhases";
/**
 * Play-by-play / match feed construction — pure, derived, no I/O.
 *
 * Extracted from LiveMatchView so the feed's two rules (which event types the
 * public timeline shows, and how a row reads as a single line of text) are
 * testable without mounting a client component. The view imports these; it
 * owns only the markup.
 */

import type { Match, MatchEvent, Sport } from "@/lib/supabase/types";
import { scoreValueFor } from "@/lib/utils/singleGameStats";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";
import { humanizeEventType } from "@/lib/utils/humanizeEventType";

export type PlayByPlayRow = { event: MatchEvent; shot?: MatchEvent; runningScore: { home: number; away: number } };

/** Telemetry that belongs in the stats tables but not in a public timeline —
 *  a feed reading "Shot On Target, Corner, Tackle, Interception" buries the
 *  goals. Every hidden type still counts in full toward match and player
 *  statistics; this only controls what the play-by-play renders.
 *
 *  Goals, cards, substitutions and saves stay: those ARE the story of a match.
 *  `offside` stays too — it is a visible, narrated moment of the game (a
 *  chance wiped out), not a background counter, and it feeds no stat table at
 *  all, so the feed is the only place it exists.
 *
 *  Individual shootout kicks (`shootout_goal`/`shootout_miss`) are hidden too —
 *  the "4-2 PENS" scoreline in the hero already tells that story; a feed row
 *  per kick just floods the timeline. */
export const FEED_HIDDEN_TYPES = new Set([
  "corner",
  "free_kick",
  "penalty_awarded",
  "tackle",
  "tackle_won",
  "interception",
  "clearance",
  "shot",
  "shot_on_target",
  "shot_missed",
  "shot_blocked",
  "shootout_goal",
  "shootout_miss",
]);

/** True when this event type is narrated in the public play-by-play. */
export function isFeedVisible(eventType: string): boolean {
  return !FEED_HIDDEN_TYPES.has(eventType);
}

/**
 * The one-line text form of a feed row: `67' Offside — David Addo`.
 *
 * The rendered row splits the same three parts across a flex layout, so this
 * is the canonical string version of what a reader sees (used for the row's
 * hover title, and as the contract the feed tests assert against).
 */
export function formatPlayByPlayLine(event: MatchEvent, sport: Sport): string {
  const config = sport.event_types.find((e) => e.type === event.event_type);
  const label = config?.label ?? humanizeEventType(event.event_type);
  const minute = event.match_minute != null ? `${event.match_minute}' ` : "";
  const who = event.player?.name ? ` — ${event.player.name}` : "";
  return `${minute}${label}${who}`;
}

export function buildPlayByPlay(events: MatchEvent[], sport: Sport, match: Match): PlayByPlayRow[] {
  // Canonical oldest-first order by monotonic sequence, so the running score is
  // correct even if realtime/offline delivered events out of order.
  const chronological = reconcileMatchEvents(events, "asc").filter(
    e => !e.voided_at && !(sport.slug === "football" && isShootoutKick(e))
  );
  let home = 0;
  let away = 0;
  // Only explicit pairs can be joined safely across devices and offline replay.
  const shots = new Map<string, MatchEvent>();
  const paired = new Set<string>();
  if (sport.slug === "football") {
    for (const e of chronological) {
      const id = e.details?.shot_pair_id;
      if (e.event_type === "shot_on_target" && typeof id === "string" && id) shots.set(id, e);
    }
  }
  const withScores: PlayByPlayRow[] = chronological.map((event) => {
    const value = scoreValueFor(sport, event.event_type);
    if (value !== 0 && event.team_id) {
      // Own goals are logged against the scoring player's own team but credit
      // the opponent on the scoreboard.
      const isHome = event.team_id === match.home_team_id;
      const isAway = event.team_id === match.away_team_id;
      const creditsHome = event.event_type === "own_goal" ? isAway : isHome;
      const creditsAway = event.event_type === "own_goal" ? isHome : isAway;
      if (creditsHome) home += value;
      else if (creditsAway) away += value;
    }
    // Object identity is stable across parent re-renders because the whole
    // array is memoized upstream — this is what lets PublicEventRow's memo hold.
    const pairId = event.details?.shot_pair_id;
    const shot = event.event_type === "save" && typeof pairId === "string" ? shots.get(pairId) : undefined;
    if (shot && shot.team_id !== event.team_id && shot.period === event.period && !paired.has(shot.id)) {
      paired.add(shot.id);
      return { event, shot, runningScore: { home, away } };
    }
    return { event, runningScore: { home, away } };
  });
  // Hidden rows are dropped only AFTER the running score is accumulated, so
  // filtering can never shift the score shown against a later event.
  // Return newest-first to match the feed's display order.
  return withScores.filter(({ event }) => isFeedVisible(event.event_type) ||
    (event.event_type === "shot_on_target" && !!event.details?.shot_pair_id && !paired.has(event.id))
  ).reverse();
}
