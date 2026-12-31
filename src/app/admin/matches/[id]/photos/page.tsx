import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { MatchPhotosPanel } from "@/components/admin/MatchPhotosPanel";
import type { Match, MatchPhoto, Team } from "@/lib/supabase/types";

export default async function AdminMatchPhotosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: match }, { data: photos }] = await Promise.all([
    supabase
      .from("matches")
      .select("*, home_team:teams!matches_home_team_id_fkey(*), away_team:teams!matches_away_team_id_fkey(*)")
      .eq("id", id)
      .single(),
    supabase.from("match_photos").select("*").eq("match_id", id).order("created_at", { ascending: false }).order("id", { ascending: false }),
  ]);

  if (!match) notFound();
  const typedMatch = match as Match;
  const homeTeam = typedMatch.home_team as Team;
  const awayTeam = typedMatch.away_team as Team;

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/admin/matches/${id}`} className="text-sm font-semibold text-zinc-500 hover:text-fenrix-volt">
          &larr; Back to match
        </Link>
        <h1 className="text-2xl font-bold mt-2 text-white">
          Photographer hub · {homeTeam?.name} vs {awayTeam?.name}
        </h1>
      </div>
      <MatchPhotosPanel matchId={id} photos={(photos ?? []) as MatchPhoto[]} />
    </div>
  );
}
