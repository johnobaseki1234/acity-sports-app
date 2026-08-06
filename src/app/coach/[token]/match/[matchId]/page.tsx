import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import CoachLineupBuilder from "@/components/coach/CoachLineupBuilder";

type PageProps = { params: Promise<{ token: string; matchId: string }> };

export default async function CoachMatchLineupPage({ params }: PageProps) {
  const { token, matchId } = await params;
  const supabase = await createClient();

  const { data: match } = await supabase
    .from("matches")
    .select(`
      id, scheduled_at,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(id, squad_size, sport:sports(slug))
    `)
    .eq("id", matchId)
    .single();

  if (!match) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 text-center text-zinc-400">
        Match not found.
      </div>
    );
  }

  const sportSlug = (match.season as any)?.sport?.slug as "football" | "basketball" | undefined;
  const squadSize = (match.season as any)?.squad_size ?? null;
  const seasonId = (match.season as any)?.id ?? null;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
      <Link href={`/coach/${token}`} className="flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white transition">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Console
      </Link>
      <h1 className="text-lg font-black text-white">
        {(match.home_team as any)?.name} <span className="text-zinc-500 font-light">vs</span> {(match.away_team as any)?.name}
      </h1>
      {sportSlug ? (
        <CoachLineupBuilder
          token={token}
          matchId={match.id}
          sportSlug={sportSlug}
          squadSize={squadSize}
          scheduledAt={match.scheduled_at}
          seasonId={seasonId}
        />
      ) : (
        <p className="text-sm text-zinc-500">Lineup management isn&apos;t available for this sport yet.</p>
      )}
    </div>
  );
}
