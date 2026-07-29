import type { SupabaseClient } from "@supabase/supabase-js";
import type { Season } from "@/lib/supabase/types";

/**
 * A season is only "live" while its admin-set `is_active` flag is on AND its
 * `end_date` hasn't passed — this is what makes a season close itself out
 * automatically instead of running forever until someone remembers to flip
 * the checkbox off.
 */
export function isSeasonLive(season: Pick<Season, "is_active" | "end_date">): boolean {
  if (!season.is_active) return false;
  const endOfDay = new Date(season.end_date);
  endOfDay.setHours(23, 59, 59, 999);
  return endOfDay >= new Date();
}

/**
 * All live seasons ("leagues") across every school, sport-joined for tag
 * rendering. Standalone tournaments (phase-ab) are excluded by default —
 * they have no standings/league-picker presence — except where the caller
 * explicitly wants their games included (the Fixtures feed).
 */
export async function getActiveSeasons(
  supabase: SupabaseClient,
  opts?: { includeTournaments?: boolean }
): Promise<Season[]> {
  const { data } = await supabase
    .from("seasons")
    .select("*, sport:sports(*), school:schools(*)")
    .eq("is_active", true)
    .order("name");
  const live = ((data ?? []) as Season[]).filter(isSeasonLive);
  return opts?.includeTournaments ? live : live.filter((s) => !s.is_tournament);
}
