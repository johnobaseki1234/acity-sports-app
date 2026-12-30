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
  // Season dates are calendar days in Ghana, including the full last day.
  return season.end_date?.slice(0, 10) >= new Date().toISOString().slice(0, 10);
}

/** Preserve the visitor's pick order regardless of how the query was sorted. */
export function selectedLeagues<T extends { id: string }>(seasons: T[], ids: string[]): T[] {
  const byId = new Map(seasons.map(s => [s.id, s]));
  return [...new Set(ids)].flatMap(id => {
    const season = byId.get(id);
    return season ? [season] : [];
  });
}

/**
 * All live seasons ("leagues") across every school, sport-joined for tag
 * rendering. Standalone tournaments (phase-ab) are excluded by default —
 * they have no standings/league-picker presence — except where the caller
 * explicitly wants their games included (the Fixtures feed).
 */
/**
 * Human-readable tournament date range. A season spanning exactly Jan 1 –
 * Dec 31 of the same year is a default/unfilled date pair (nobody schedules
 * a knockout tournament to run the whole calendar year) — show "Season ongoing"
 * instead of a literal range that reads as an unfinished admin form.
 */
export function formatTournamentDateRange(startDate: string, endDate: string): string {
  const start = new Date(startDate);
  const end = new Date(endDate);

  const isFullYearSpan =
    start.getMonth() === 0 &&
    start.getDate() === 1 &&
    end.getMonth() === 11 &&
    end.getDate() === 31 &&
    start.getFullYear() === end.getFullYear();

  if (isFullYearSpan) return "Season ongoing";

  const sameYear = start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString("en-GH", { month: "short", day: "numeric" });
  const endLabel = end.toLocaleDateString("en-GH", {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  });
  return `${startLabel} – ${endLabel}`;
}

export async function getActiveSeasons(
  supabase: SupabaseClient,
  opts?: { includeTournaments?: boolean; throwOnError?: boolean }
): Promise<Season[]> {
  const { data, error } = await supabase
    .from("seasons")
    .select("*, sport:sports(*), school:schools(*)")
    .eq("is_active", true)
    .order("name");
  if (error && opts?.throwOnError) throw new Error("Could not load active seasons.");
  const live = ((data ?? []) as Season[]).filter(isSeasonLive);
  return opts?.includeTournaments ? live : live.filter((s) => !s.is_tournament && !s.is_friendlies);
}
