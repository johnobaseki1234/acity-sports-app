import { isShootoutKick } from "@/lib/football/matchPhases";
import type { MatchEvent } from "@/lib/supabase/types";

export type PeriodScore = {
  period: number;
  label: string;
  home: number;
  away: number;
};

export function computePeriodScores({
  events,
  scoringRules,
  homeTeamId,
  awayTeamId,
  periodCount,
  sportSlug,
}: {
  events: MatchEvent[];
  scoringRules: Record<string, number>;
  homeTeamId: string;
  awayTeamId: string;
  periodCount: number;
  sportSlug: string;
}): PeriodScore[] {
  const matchEvents = sportSlug === "football" ? events.filter(e => !isShootoutKick(e)) : events;
  const maxPeriod = matchEvents.reduce((max, e) => Math.max(max, e.period), periodCount);
  const scores = new Map<number, { home: number; away: number }>();

  for (let p = 1; p <= maxPeriod; p++) {
    scores.set(p, { home: 0, away: 0 });
  }

  for (const event of matchEvents) {
    if (event.voided_at) continue; // voided ledger rows never count
    const points = scoringRules[event.event_type];
    if (points == null) continue;

    const period = event.period ?? 1;
    const row = scores.get(period);
    if (!row) continue;

    const isHome = event.team_id === homeTeamId;
    const isAway = event.team_id === awayTeamId;
    const creditsHome = event.event_type === "own_goal" ? isAway : isHome;
    const creditsAway = event.event_type === "own_goal" ? isHome : isAway;

    if (creditsHome) row.home += points;
    else if (creditsAway) row.away += points;
  }

  return [...scores.entries()]
    .sort(([a], [b]) => a - b)
    .map(([period, { home, away }]) => ({
      period,
      label: periodLabel(sportSlug, period, periodCount),
      home,
      away,
    }));
}

function periodLabel(sportSlug: string, period: number, periodCount: number): string {
  if (sportSlug === "basketball") {
    if (period <= periodCount) return `Q${period}`;
    return period === periodCount + 1 ? "OT" : `OT${period - periodCount}`;
  }
  if (sportSlug === "football") return period === 1 ? "1H" : "2H";
  return `S${period}`;
}
