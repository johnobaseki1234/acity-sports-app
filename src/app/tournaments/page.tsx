import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Trophy, CalendarRange, ChevronRight } from "lucide-react";
import { bracketChampion } from "@/components/tournaments/PublicBracketTree";
import { SportIcon } from "@/components/ui/SportIcon";
import { isSeasonLive, formatTournamentDateRange } from "@/lib/utils/leagues";
import type { Season, TournamentNode } from "@/lib/supabase/types";

export const metadata: Metadata = {
  title: "Tournaments",
  description: "Every active knockout tournament and bracket on Fenrix.",
};

/** Public index of every active knockout tournament — the drawer's "Tournaments" destination. */
export default async function TournamentsIndexPage() {
  const supabase = await createClient();

  const { data: seasonsRaw } = await supabase
    .from("seasons")
    .select("*, sport:sports(*)")
    .eq("is_tournament", true)
    .eq("is_friendlies", false)
    .eq("is_active", true)
    .order("start_date", { ascending: false });

  const tournaments = ((seasonsRaw ?? []) as Season[]).filter(isSeasonLive);

  const { data: nodesRaw } = tournaments.length
    ? await supabase
        .from("tournament_nodes")
        .select("*, team_a:teams!tournament_nodes_team_a_id_fkey(*), team_b:teams!tournament_nodes_team_b_id_fkey(*), match:matches!tournament_nodes_match_id_fkey(*)")
        .in(
          "season_id",
          tournaments.map((t) => t.id)
        )
    : { data: [] };

  const nodesBySeason = new Map<string, TournamentNode[]>();
  for (const node of (nodesRaw ?? []) as unknown as TournamentNode[]) {
    const list = nodesBySeason.get(node.season_id) ?? [];
    list.push(node);
    nodesBySeason.set(node.season_id, list);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2.5 text-3xl font-black tracking-tight text-white">
          <Trophy className="h-7 w-7 text-fenrix-volt" /> Tournaments
        </h1>
        <p className="text-sm text-zinc-400 mt-1">Live and upcoming knockout brackets across every school.</p>
      </div>

      {tournaments.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-zinc-900/70 py-16 text-center">
          <Trophy className="h-10 w-10 text-zinc-700 mx-auto mb-3" />
          <p className="font-semibold text-zinc-500">No tournaments running right now</p>
          <p className="text-sm text-zinc-600 mt-1">Check back once one is scheduled.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {tournaments.map((t) => {
            const nodes = nodesBySeason.get(t.id) ?? [];
            const champion = nodes.length > 0 ? bracketChampion(nodes) : null;
            return (
              <Link
                key={t.id}
                href={`/tournaments/${t.id}`}
                className="group rounded-2xl border border-white/10 bg-zinc-900/70 hover:border-fenrix-volt/40 p-4 transition-colors"
              >
                <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-fenrix-volt mb-2">
                  <SportIcon slug={t.sport?.slug} className="h-3.5 w-3.5" />
                  {champion ? "Champion Crowned" : nodes.some((n) => n.match?.status === "live") ? "Live" : "Bracket"}
                </div>
                <h2 className="font-black text-white group-hover:text-fenrix-volt transition-colors">{t.name}</h2>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
                  <CalendarRange className="h-3.5 w-3.5" />
                  {formatTournamentDateRange(t.start_date, t.end_date)}
                </p>
                {champion && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-fenrix-volt">
                    <Trophy className="h-3.5 w-3.5" /> {champion.name}
                  </p>
                )}
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-zinc-400 group-hover:text-fenrix-volt transition-colors">
                  View Bracket <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
