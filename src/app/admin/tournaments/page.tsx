import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Trophy, GitFork } from "lucide-react";
import { BracketSeedingPanel } from "@/components/admin/BracketSeedingPanel";
import { SportIcon } from "@/components/ui/SportIcon";
import { computeStandings } from "@/lib/utils/standings";
import type { Match, School, Season, Sport, Team } from "@/lib/supabase/types";

type SeasonTeamRow = { season_id: string; team: Team | null };

export default async function TournamentsPage() {
  const supabase = await createClient();

  const [{ data: seasonsRaw }, { data: seasonTeamsRaw }, { data: nodeSeasons }, { data: allTeamsRaw }, { data: sportsRaw }, { data: schoolsRaw }] =
    await Promise.all([
      supabase
        .from("seasons")
        .select("*, sport:sports(*)")
        .eq("is_active", true)
        .order("name"),
      supabase.from("season_teams").select("season_id, team:teams(*)"),
      supabase.from("tournament_nodes").select("season_id"),
      // Standalone tournaments seed from every active team, any school — not
      // just whatever's already rostered under one league.
      supabase.from("teams").select("*").eq("is_active", true).order("name"),
      supabase.from("sports").select("*").order("name"),
      supabase.from("schools").select("*").eq("is_active", true).order("name"),
    ]);

  // Friendlies container seasons hold exhibition games — never bracketable.
  const seasons = ((seasonsRaw ?? []) as Season[]).filter((s) => !s.is_friendlies);
  const seasonTeams = (seasonTeamsRaw ?? []) as unknown as SeasonTeamRow[];
  const allTeams = (allTeamsRaw ?? []) as Team[];

  const teamsBySeason: Record<string, Team[]> = {};
  for (const st of seasonTeams) {
    if (!st.team || st.team.is_active === false) continue;
    (teamsBySeason[st.season_id] ??= []).push(st.team);
  }
  for (const list of Object.values(teamsBySeason)) list.sort((a, b) => a.name.localeCompare(b.name));

  // Real regular-season standings order per league — lets "Auto-fill remaining"
  // seed by actual rank instead of alphabetical roster order.
  const leagueSeasons = seasons.filter((s) => !s.is_tournament);
  const standingsBySeason: Record<string, string[]> = {};
  if (leagueSeasons.length > 0) {
    const { data: standingsMatchesRaw } = await supabase
      .from("matches")
      .select("*")
      .in("season_id", leagueSeasons.map((s) => s.id))
      .neq("match_type", "friendly");
    const standingsMatches = (standingsMatchesRaw ?? []) as Match[];
    for (const season of leagueSeasons) {
      const teams = teamsBySeason[season.id] ?? [];
      if (teams.length === 0) continue;
      const matches = standingsMatches.filter((m) => m.season_id === season.id);
      const table = computeStandings({ teams, matches, season });
      standingsBySeason[season.id] = table.map((row) => row.team_id);
    }
  }

  const hasBracket: Record<string, boolean> = {};
  for (const row of nodeSeasons ?? []) hasBracket[row.season_id as string] = true;
  const bracketSeasons = seasons.filter((s) => hasBracket[s.id]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <Trophy className="h-7 w-7 text-fenrix-volt" strokeWidth={2} />
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Brackets</h1>
      </div>
      <p className="text-sm text-zinc-500 dark:text-zinc-400 -mt-4">
        Seed a knockout field and generate the whole single-elimination tree in one click — winners
        advance automatically as results come in.
      </p>

      {bracketSeasons.length > 0 && (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-lg">
          <h2 className="px-5 pt-4 pb-2 font-bold text-sm text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
            Existing brackets
          </h2>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {bracketSeasons.map((s) => (
              <Link
                key={s.id}
                href={`/admin/tournaments/${s.id}`}
                className="flex items-center gap-3 px-5 py-3.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition"
              >
                <SportIcon slug={s.sport?.slug} className="h-4 w-4 text-fenrix-volt shrink-0" />
                <span className="font-bold text-sm text-zinc-900 dark:text-white flex-1">
                  {s.name}
                  {s.is_tournament && (
                    <span className="ml-2 text-[10px] font-bold uppercase text-fenrix-volt bg-fenrix-volt/10 border border-fenrix-volt/25 px-1.5 py-0.5 rounded-full align-middle">
                      Standalone
                    </span>
                  )}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fenrix-volt">
                  <GitFork className="h-3.5 w-3.5" /> View bracket
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <BracketSeedingPanel
        seasons={seasons}
        teamsBySeason={teamsBySeason}
        standingsBySeason={standingsBySeason}
        hasBracket={hasBracket}
        allTeams={allTeams}
        sports={(sportsRaw ?? []) as Sport[]}
        schools={(schoolsRaw ?? []) as School[]}
      />
    </div>
  );
}
