import type { SupabaseClient } from "@supabase/supabase-js";
import { chunk, readPages } from "@/lib/supabase/batch";
import type { Match, MatchEvent } from "@/lib/supabase/types";
import { playingTime } from "./playingTime";

export type TimedGame = {
  match: Match;
  totals: Map<string, number>;
  eventPlayers: Set<string>;
};

// The existing view counts distinct finished non-friendly games with a
// player event. Replace only those games that have a complete clock ledger.
export function gameCount(id: string, baseline: number, games: TimedGame[]) {
  for (const game of games) {
    baseline += Number((game.totals.get(id) ?? 0) > 0) - Number(game.eventPlayers.has(id));
  }
  return Math.max(0, baseline);
}

export function minutesPerGame(id: string, games: TimedGame[]) {
  const times = games.map(g => g.totals.get(id) ?? 0).filter(t => t > 0);
  return times.length ? Number((times.reduce((a,b) => a + b, 0) / times.length / 60000).toFixed(1)) : null;
}

const matchFields = `id, scheduled_at, status, home_team_id, away_team_id, home_score, away_score,
  current_period, period_start_time, clock_running,
  home_team:teams!matches_home_team_id_fkey(short_name),
  away_team:teams!matches_away_team_id_fkey(short_name)`;

export async function timedGames(db: SupabaseClient, teamIds: string[]): Promise<TimedGame[]> {
  const matches = new Map<string, Match>();
  for (const ids of chunk([...new Set(teamIds)])) {
    for (const side of ["home_team_id", "away_team_id"]) {
      const rows = await readPages((from, to) => db.from("match_events")
        .select(`id, match:matches!inner(${matchFields})`)
        .eq("event_type", "quarter_start").eq("period", 1).not("details->tip_ms", "is", null)
        .is("voided_at", null).eq("match.status", "finished").neq("match.match_type", "friendly")
        .in("match." + side, ids).order("id").range(from, to));
      for (const row of rows as unknown as { match: Match }[]) matches.set(row.match.id, row.match);
    }
  }
  const games: TimedGame[] = [];
  for (const ids of chunk([...matches.keys()])) {
    const byMatch = new Map<string, MatchEvent[]>();
    const rows = await readPages((from, to) => db.from("match_events")
      .select("id,match_id,team_id,event_type,player_id,period,sequence,created_at,details")
      .in("match_id", ids).is("voided_at", null).order("id").range(from, to));
    for (const event of rows as MatchEvent[]) {
      const list = byMatch.get(event.match_id) ?? [];
      list.push(event);
      byMatch.set(event.match_id, list);
    }
    for (const [id, events] of byMatch) {
      const match = matches.get(id)!;
      const time = playingTime(match, events, 0);
      if (time) games.push({
        match, totals: time.totals,
        eventPlayers: new Set(events.flatMap(e => e.player_id ? [e.player_id] : [])),
      });
    }
  }
  return games;
}
