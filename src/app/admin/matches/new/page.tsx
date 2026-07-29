import { createClient } from "@/lib/supabase/server";
import { MatchForm } from "@/components/admin/MatchForm";
import { isSeasonLive } from "@/lib/utils/leagues";
import type { Season, Sport, Team } from "@/lib/supabase/types";

export default async function NewMatchPage() {
  const supabase = await createClient();
  const [{ data: seasons }, { data: teams }, { data: seasonTeams }, { data: sports }] = await Promise.all([
    supabase.from("seasons").select("*, sport:sports(*)").eq("is_active", true).order("name"),
    // Archived teams (match history exists, admin retired them) shouldn't be
    // schedulable into new matches — their history stays intact regardless.
    supabase.from("teams").select("*").eq("is_active", true).order("name"),
    supabase.from("season_teams").select("season_id, team_id"),
    // Friendlies pick a sport directly instead of a league.
    supabase.from("sports").select("*").order("name"),
  ]);

  const liveSeasons = ((seasons ?? []) as Season[]).filter(isSeasonLive);

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold mb-6">Schedule Match</h1>
      <MatchForm
        seasons={liveSeasons}
        teams={(teams ?? []) as Team[]}
        seasonTeams={seasonTeams ?? []}
        sports={(sports ?? []) as Sport[]}
      />
    </div>
  );
}
