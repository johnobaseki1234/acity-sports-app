import type { SupabaseClient } from "@supabase/supabase-js";
import type { Match } from "@/lib/supabase/types";
import { chunk, readPages } from "@/lib/supabase/batch";

const MATCH_SELECT = `
  *,
  home_team:teams!matches_home_team_id_fkey(*),
  away_team:teams!matches_away_team_id_fkey(*),
  season:seasons(*, sport:sports(*))
`;

/** Keep simultaneous kickoffs in a stable order across page boundaries. */
export async function loadFixtures(
  supabase: SupabaseClient,
  seasonIds: string[],
  ascending = true
): Promise<Match[]> {
  const batches = chunk([...new Set(seasonIds)]);
  const pages = await Promise.all(batches.map(ids =>
    readPages<Match>((from, to) => supabase.from("matches")
      .select(MATCH_SELECT)
      .in("season_id", ids)
      .order("scheduled_at", { ascending, nullsFirst: false })
      .order("id")
      .range(from, to))
  ));
  const matches = pages.flat();
  if (batches.length > 1) {
    matches.sort((a, b) => {
      if (!a.scheduled_at && b.scheduled_at) return 1;
      if (a.scheduled_at && !b.scheduled_at) return -1;
      const delta = Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
      return (ascending ? delta : -delta) || a.id.localeCompare(b.id);
    });
  }
  return matches;
}
