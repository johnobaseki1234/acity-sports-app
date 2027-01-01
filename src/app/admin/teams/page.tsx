import { createClient } from "@/lib/supabase/server";
import { readPages } from "@/lib/supabase/batch";
import { MatchRetry } from "@/components/matches/MatchRetry";
import Link from "next/link";
import { Plus, CalendarRange } from "lucide-react";
import { TeamDirectory, type DirectoryTeam } from "./TeamDirectory";

export default async function TeamsPage() {
  const supabase = await createClient();
  const directory = await Promise.all([
    readPages<DirectoryTeam>((from, to) => supabase.from("teams")
      .select("id,name,short_name,logo_url,primary_color,is_active")
      .order("name").order("id").range(from, to)),
    readPages((from, to) => supabase.from("seasons")
      .select("id,name,is_active,start_date,end_date,sport:sports(name,slug)")
      .order("is_active", { ascending: false }).order("name").order("id").range(from, to)),
    readPages<{ season_id: string; team_id: string }>((from, to) => supabase.from("season_teams")
      .select("season_id,team_id").order("id").range(from, to)),
  ]).catch(() => null);
  const seasons = directory?.[1].map(season => ({
    ...season,
    sport: Array.isArray(season.sport) ? season.sport[0] ?? null : season.sport,
  }));

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
          Leagues &amp; Teams
        </h1>
        <div className="flex gap-2">
          <Link href="/admin/seasons/new" className="btn-primary gap-2 text-sm">
            <CalendarRange className="h-4 w-4" /> New League
          </Link>
          <Link href="/admin/teams/new" className="btn-primary gap-2 text-sm">
            <Plus className="h-4 w-4" /> New Team
          </Link>
        </div>
      </div>

      {directory && seasons ? (
        <TeamDirectory teams={directory[0]} seasons={seasons} registrations={directory[2]} />
      ) : (
        <MatchRetry message="Could not load all teams and leagues." />
      )}
    </div>
  );
}
