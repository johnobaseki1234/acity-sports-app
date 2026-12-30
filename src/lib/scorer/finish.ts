import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";
import type { Match } from "@/lib/supabase/types";

type Snapshot = Pick<Match, "status" | "current_period" | "home_score" | "away_score" | "home_shootout_score" | "away_shootout_score">;

export function expectedResult(m: Snapshot) {
  return {
    period: m.current_period,
    home: m.home_score,
    away: m.away_score,
    homePens: m.home_shootout_score ?? null,
    awayPens: m.away_shootout_score ?? null,
  };
}

export function canFinish(m: Snapshot, sport: string, periods: number, expected: unknown) {
  if (m.status !== "live" || !m.current_period || m.current_period < periods ||
      !Number.isInteger(periods) || periods < 1 || !expected || typeof expected !== "object") return false;
  if (!Number.isFinite(m.home_score) || !Number.isFinite(m.away_score)) return false;
  const persisted = expectedResult(m);
  if (Object.entries(persisted).some(([key, value]) => (expected as Record<string, unknown>)[key] !== value)) return false;
  if (sport === "basketball") return m.home_score !== m.away_score;
  if (sport !== "football") return false;
  if (m.current_period < FOOTBALL_SHOOTOUT_PERIOD) return m.current_period === periods || m.current_period === 4;
  return m.home_shootout_score != null &&
    m.away_shootout_score != null && m.home_shootout_score !== m.away_shootout_score;
}
