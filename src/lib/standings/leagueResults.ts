import type { SupabaseClient } from "@supabase/supabase-js";
import type { Match, Team } from "@/lib/supabase/types";
import { readPages } from "@/lib/supabase/batch";
import { matchStage } from "@/lib/competitions/labels";

type Fixture = Pick<Match, "stage" | "match_type" | "playoff_series_id" | "status">;

export function isLeagueResult(match: Fixture): boolean {
  return match.status === "finished" && matchStage(match) === "league" &&
    (match.match_type == null || match.match_type === "league") && !match.playoff_series_id;
}

// Only compare league results when choosing a default season. Older games
// predate stage and match_type, so a missing tag still means regular season.
export async function leagueActivity(db: SupabaseClient, seasonId: string) {
  const { count, error } = await db.from("matches").select("id", { count: "exact", head: true })
    .eq("season_id", seasonId).eq("status", "finished").is("playoff_series_id", null)
    .or("stage.is.null,stage.eq.league").or("match_type.is.null,match_type.eq.league");
  if (error || count == null) throw new Error("Could not compare league seasons.");
  return count;
}

export async function leagueResults(db: SupabaseClient, seasonId: string) {
  const [members, matches] = await Promise.all([
    readPages<{ team: Team | Team[] | null }>((from, to) => db.from("season_teams")
      .select("team:teams(*)").eq("season_id", seasonId).order("team_id").range(from, to)),
    readPages<Match>((from, to) => db.from("matches")
      .select("*")
      .eq("season_id", seasonId).order("scheduled_at").order("id").range(from, to)),
  ]);
  const teams = members.map(({ team }) => Array.isArray(team) ? team[0] : team)
    .filter((team): team is Team => !!team);
  const ids = new Set(teams.map(t => t.id));
  const results = matches.filter(m => isLeagueResult(m) &&
    ids.has(m.home_team_id) && ids.has(m.away_team_id) && m.home_team_id !== m.away_team_id &&
    Number.isFinite(m.home_score) && Number.isFinite(m.away_score));
  return { teams, results, matches };
}
