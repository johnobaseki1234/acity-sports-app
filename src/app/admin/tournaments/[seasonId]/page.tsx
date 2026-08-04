import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { ArrowLeft, Trophy } from "lucide-react";
import { BracketTree } from "@/components/admin/BracketTree";
import { AdminSeriesBracket } from "@/components/admin/AdminSeriesBracket";
import { SportIcon } from "@/components/ui/SportIcon";
import { fetchSeasonSeries } from "@/lib/series/fetchSeries";
import { isCompetitionStage, stageLabel } from "@/lib/competitions/labels";
import type { CompetitionStage, PlayoffSeries, TournamentNode } from "@/lib/supabase/types";

type PageProps = { params: Promise<{ seasonId: string }>; searchParams: Promise<{ stage?: string }> };

export default async function TournamentBracketPage({ params, searchParams }: PageProps) {
  const { seasonId } = await params;
  const { stage: stageParam } = await searchParams;
  const stage: CompetitionStage = isCompetitionStage(stageParam) ? stageParam : "league";
  const supabase = await createClient();

  const [{ data: season }, { data: nodesRaw }] = await Promise.all([
    supabase.from("seasons").select("*, sport:sports(*)").eq("id", seasonId).single(),
    supabase
      .from("tournament_nodes")
      .select("*, team_a:teams!tournament_nodes_team_a_id_fkey(*), team_b:teams!tournament_nodes_team_b_id_fkey(*), match:matches!tournament_nodes_match_id_fkey(*)")
      .eq("season_id", seasonId)
      // A league season's cup stages (Agha Cup, Super Cup, etc.) share this
      // season row (phase-bt) — the stage tag picks which bracket to show.
      .eq("stage", stage)
      .order("round_number")
      .order("position"),
  ]);

  if (!season) notFound();
  const nodes = (nodesRaw ?? []) as unknown as TournamentNode[];
  // Series-based competitions (phase-bb) — basketball playoffs AND football
  // championship series (ACWPL) both use the sport-agnostic series engine.
  // Only relevant for the league's own (non-cup) bracket.
  const playoffSeries: PlayoffSeries[] = stage === "league" ? await fetchSeasonSeries(supabase, seasonId) : [];

  return (
    <div className="space-y-6">
      <Link
        href="/admin/tournaments"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white transition"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All brackets
      </Link>

      <div className="flex items-center gap-2.5">
        <Trophy className="h-6 w-6 text-fenrix-volt" strokeWidth={2} />
        <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
          {stage === "league" ? season.name : `${stageLabel(stage)} · ${season.name}`}
          <SportIcon slug={season.sport?.slug} className="h-5 w-5 text-zinc-400" />
        </h1>
      </div>

      {nodes.length === 0 ? (
        <div className="bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-14 text-center shadow-lg">
          <p className="text-zinc-500 dark:text-zinc-400 mb-3">No bracket generated for this tournament yet.</p>
          <Link href="/admin/tournaments" className="text-sm font-bold text-fenrix-volt hover:underline">
            Generate one from the seeding panel
          </Link>
        </div>
      ) : playoffSeries.length > 0 ? (
        <AdminSeriesBracket seasonId={seasonId} series={playoffSeries} />
      ) : (
        <BracketTree seasonId={seasonId} nodes={nodes} />
      )}
    </div>
  );
}
