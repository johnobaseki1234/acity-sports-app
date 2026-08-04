import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Trophy, GitFork } from "lucide-react";
import { BracketSeedingPanel } from "@/components/admin/BracketSeedingPanel";
import { SportIcon } from "@/components/ui/SportIcon";
import { computeStandings } from "@/lib/utils/standings";
import { matchStage, stageLabel } from "@/lib/competitions/labels";
import type { CompetitionStage, Match, School, Season, Sport, Team } from "@/lib/supabase/types";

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
      // Every (season, stage) that has a bracket — a league season can carry
      // several now that its cup stages live in the same row (phase-bt).
      supabase.from("tournament_nodes").select("season_id, stage"),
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

  const nodeRows = (nodeSeasons ?? []) as { season_id: string; stage?: CompetitionStage | null }[];

  // The seeding panel only cares whether THIS season already has its own
  // (non-cup) bracket — a league's cup-stage brackets don't block seeding a
  // standalone one, and vice versa.
  const hasBracket: Record<string, boolean> = {};
  for (const row of nodeRows) if (matchStage(row) === "league") hasBracket[row.season_id] = true;

  // "Existing brackets" lists every distinct (season, stage) — a league with
  // an Agha Cup AND a Super Cup shows two rows, each linking to its own bracket.
  const seasonById = new Map(seasons.map((s) => [s.id, s]));
  const seenEntry = new Set<string>();
  const bracketEntries = nodeRows
    .map((row) => ({ season: seasonById.get(row.season_id), stage: matchStage(row) }))
    .filter((e): e is { season: Season; stage: CompetitionStage } => !!e.season)
    .filter((e) => {
      const key = `${e.season.id}:${e.stage}`;
      if (seenEntry.has(key)) return false;
      seenEntry.add(key);
      return true;
    })
    .sort((a, b) => a.season.name.localeCompare(b.season.name));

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

      {bracketEntries.length > 0 && (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-lg">
          <h2 className="px-5 pt-4 pb-2 font-bold text-sm text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
            Existing brackets
          </h2>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {bracketEntries.map(({ season: s, stage }) => (
              <Link
                key={`${s.id}:${stage}`}
                href={stage === "league" ? `/admin/tournaments/${s.id}` : `/admin/tournaments/${s.id}?stage=${stage}`}
                className="flex items-center gap-3 px-5 py-3.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition"
              >
                <SportIcon slug={s.sport?.slug} className="h-4 w-4 text-fenrix-volt shrink-0" />
                <span className="font-bold text-sm text-zinc-900 dark:text-white flex-1">
                  {stage === "league" ? s.name : `${stageLabel(stage)} · ${s.name}`}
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
