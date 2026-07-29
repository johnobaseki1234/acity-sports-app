import type { SupabaseClient } from "@supabase/supabase-js";
import type { Match, PlayoffSeries } from "@/lib/supabase/types";

/**
 * Loads a season's playoff series with their games attached.
 *
 * The series engine (phase-bb) is sport-AGNOSTIC: it counts finished games and
 * stops at `required_wins`. Basketball uses it for best-of-N playoff rounds;
 * ACWPL (women's football) uses it for a best-of-5 championship series. The
 * SPORT is whatever the season says, so football series still record football
 * events and render football statistics — nothing basketball-specific is
 * implied by using this engine.
 */
export async function fetchSeasonSeries(
  supabase: SupabaseClient,
  seasonId: string
): Promise<PlayoffSeries[]> {
  const { data: seriesRaw } = await supabase
    .from("playoff_series")
    .select(
      "*, team_a:teams!playoff_series_team_a_id_fkey(*), team_b:teams!playoff_series_team_b_id_fkey(*)"
    )
    .eq("season_id", seasonId)
    .order("round_number")
    .order("position");

  const seriesList = (seriesRaw ?? []) as unknown as PlayoffSeries[];
  if (seriesList.length === 0) return [];

  const { data: games } = await supabase
    .from("matches")
    .select("*")
    .in("playoff_series_id", seriesList.map((s) => s.id));

  const bySeries = new Map<string, Match[]>();
  for (const g of (games ?? []) as Match[]) {
    const sid = g.playoff_series_id as string;
    if (!bySeries.has(sid)) bySeries.set(sid, []);
    bySeries.get(sid)!.push(g);
  }
  return seriesList.map((s) => ({ ...s, games: bySeries.get(s.id) ?? [] }));
}

/** True when a season is a single head-to-head championship series (e.g. ACWPL). */
export function isSingleSeriesSeason(series: PlayoffSeries[]): boolean {
  return series.length === 1;
}
