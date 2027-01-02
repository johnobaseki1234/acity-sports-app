import type { Match, MatchEvent, Sport } from "@/lib/supabase/types";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";

type Court = { home: string[]; away: string[] };
type Clock = { start: number; limit: number; elapsed: number };

export function periodLimit(sport: Sport, period: number) {
  return (period > (sport.periods?.count || 4) ? 5 : sport.periods?.duration_minutes || 10) * 60000;
}

export function boxScoreMinutes(ms: number | undefined, finished: boolean) {
  if (ms == null) return "—";
  if (ms === 0) return finished ? "DNP" : "0";
  return ms < 60000 ? "~1" : String(Math.floor(ms / 60000));
}

export function formatTime(ms: number) {
  const seconds = ms > 0 ? Math.max(1, Math.floor(ms / 1000)) : 0;
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

// While running, period_start_time is the origin adjusted for stoppages.
// While stopped, it marks the stop on the quarter's game-time timeline
// (original tip + played time). Both states survive reloads and handovers.
export function clockPatch(clock: Clock, running: boolean, now: number) {
  return {
    clock_running: running,
    period_start_time: new Date(running ? now - clock.elapsed : clock.start + clock.elapsed).toISOString(),
  };
}

function five(value: unknown): value is string[] {
  return Array.isArray(value) && value.length === 5 && new Set(value).size === 5 &&
    value.every(id => typeof id === "string" && !!id);
}

/** Rebuild stints from game time, never from network arrival or time spent on the bench. */
export function playingTime(match: Match, events: MatchEvent[], now: number) {
  const ledger = reconcileMatchEvents(events.filter(e => !e.voided_at &&
    ["quarter_start", "quarter_end", "technical_foul", "substitution"].includes(e.event_type)));
  const tip = ledger.find(e => e.period === 1 && e.event_type === "quarter_start")?.details;
  if (!five(tip?.home_five) || !five(tip.away_five)) return null;
  const court: Court = { home: [...tip.home_five], away: [...tip.away_five] };
  const totals = new Map<string, number>();
  const techs = new Map<string, number>();
  let clock: Clock | undefined;
  for (let period = 1; period <= match.current_period; period++) {
    const rows = ledger.filter(e => e.period === period);
    const opening = rows.find(e => e.event_type === "quarter_start")?.details;
    const start = Number(opening?.tip_ms);
    const limit = Number(opening?.limit_ms);
    if (!Number.isFinite(start) || !Number.isFinite(limit) || limit <= 0) return null;
    const anchor = Date.parse(match.period_start_time ?? "");
    const current = period === match.current_period;
    const duration = current
      ? match.clock_running && match.status === "live" ? now - anchor : anchor - start
      : Number(rows.find(e => e.event_type === "quarter_end")?.details?.played_ms ??
        ledger.find(e => e.period === period + 1 && e.event_type === "quarter_start")?.details?.previous_ms);
    if (!Number.isFinite(duration)) return null;
    const elapsed = Math.max(0, Math.min(duration, limit));
    clock = { start, limit, elapsed };
    let previous = 0;
    function credit(until: number) {
      for (const id of [...court.home, ...court.away]) {
        totals.set(id, (totals.get(id) ?? 0) + until - previous);
      }
      previous = until;
    }
    const changes = rows.filter(e => e.event_type === "substitution" || e.event_type === "technical_foul")
      .sort((a,b) => Number(a.details?.played_ms) - Number(b.details?.played_ms));
    for (const event of changes) {
      const id = event.player_id;
      const at = Number(event.details?.played_ms);
      if (!id || !Number.isFinite(at)) return null;
      credit(Math.min(elapsed, Math.max(previous, at)));
      if (event.team_id !== match.home_team_id && event.team_id !== match.away_team_id) continue;
      const side = event.team_id === match.home_team_id ? "home" : "away";
      if (event.event_type === "technical_foul") {
        const count = (techs.get(id) ?? 0) + 1;
        techs.set(id, count);
        if (count >= 2) court[side] = court[side].filter(p => p !== id);
      } else {
        const out = event.details?.player_out_id;
        court[side] = court[side].filter(p => p !== out);
        if (court[side].length < 5 && !court[side].includes(id) && (techs.get(id) ?? 0) < 2) {
          court[side].push(id);
        }
      }
    }
    credit(elapsed);
  }
  return clock ? { court, totals, clock } : null;
}
