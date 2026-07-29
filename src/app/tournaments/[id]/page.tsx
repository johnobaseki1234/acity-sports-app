import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { Trophy, CalendarRange } from "lucide-react";
import { PublicBracketTree, bracketChampion } from "@/components/tournaments/PublicBracketTree";
import { GroupTables, type GroupTable } from "@/components/tournaments/GroupTables";
import { BasketballSeriesBracket } from "@/components/tournaments/BasketballSeriesBracket";
import { SuperCupView } from "@/components/tournaments/SuperCupView";
import { CompetitionStages } from "@/components/tournaments/CompetitionStages";
import { BackButton } from "@/components/ui/BackButton";
import { SportIcon } from "@/components/ui/SportIcon";
import { computeStandings } from "@/lib/utils/standings";
import { fetchSeasonSeries } from "@/lib/series/fetchSeries";
import type { Match, PlayoffSeries, Season, Team, TournamentNode } from "@/lib/supabase/types";

function firstOf<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v ?? undefined;
}

/**
 * Live-derives the Super Cup participants from the parent league + Agha Cup, so
 * the bracket fills itself the moment both are decided — league champion vs cup
 * champion, or the cup runner-up when the same team won both.
 */
async function deriveSuperCupParticipants(
  supabase: Awaited<ReturnType<typeof createClient>>,
  superSeason: Season
): Promise<{ homeName: string | null; awayName: string | null; awayIsRunnerUp: boolean }> {
  const empty = { homeName: null, awayName: null, awayIsRunnerUp: false };
  if (!superSeason.parent_season_id) return empty;

  const { data: leagueRaw } = await supabase
    .from("seasons")
    .select("*")
    .eq("id", superSeason.parent_season_id)
    .single();
  if (!leagueRaw) return empty;
  const league = leagueRaw as Season;

  const [{ data: teamRows }, { data: matchRows }, { data: cup }] = await Promise.all([
    supabase.from("season_teams").select("team:teams(*)").eq("season_id", league.id),
    supabase.from("matches").select("*").eq("season_id", league.id).neq("match_type", "friendly").is("playoff_series_id", null),
    supabase.from("seasons").select("id").eq("parent_season_id", league.id).eq("competition_kind", "cup").maybeSingle(),
  ]);
  const teams = (teamRows ?? []).map((r) => firstOf(r.team as Team | Team[])).filter((t): t is Team => !!t && t.is_active !== false);
  const table = computeStandings({ teams, matches: (matchRows ?? []) as Match[], season: league });
  const leagueChampionId = table[0]?.team_id ?? null;
  const nameById = new Map(teams.map((t) => [t.id, t.name]));

  // The Super Cup matchup only resolves once the Agha Cup is decided — until
  // then the bracket stays fully empty (TBD vs TBD), filling in one go when the
  // cup final is played.
  if (!cup?.id) return empty;

  const { data: finalRows } = await supabase
    .from("tournament_nodes")
    .select("round_number, match:matches(status, home_team_id, away_team_id, home_score, away_score, home_team:teams!matches_home_team_id_fkey(id,name), away_team:teams!matches_away_team_id_fkey(id,name))")
    .eq("season_id", cup.id)
    .order("round_number", { ascending: false })
    .limit(1);
  const fm = firstOf(finalRows?.[0]?.match as Record<string, unknown> | Record<string, unknown>[] | undefined);
  if (!fm || fm.status !== "finished") return empty;

  const leagueName = leagueChampionId ? nameById.get(leagueChampionId) ?? null : null;
  const homeT = firstOf(fm.home_team as { id: string; name: string } | { id: string; name: string }[]);
  const awayT = firstOf(fm.away_team as { id: string; name: string } | { id: string; name: string }[]);
  const champ = (fm.home_score as number) > (fm.away_score as number) ? homeT : awayT;
  const runner = (fm.home_score as number) > (fm.away_score as number) ? awayT : homeT;

  // Same-team rule: league champ also won the cup → opponent is the runner-up.
  const sameTeam = leagueChampionId && champ?.id === leagueChampionId;
  const opponent = sameTeam ? runner : champ;
  return { homeName: leagueName, awayName: opponent?.name ?? null, awayIsRunnerUp: !!sameTeam };
}

type PageProps = { params: Promise<{ id: string }> };

/** Public bracket view — single-elimination for most sports, best-of-N series
 *  for basketball. Homepage flyers deep-link here. */
export default async function PublicTournamentPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: seasonRaw }, { data: nodesRaw }] = await Promise.all([
    supabase.from("seasons").select("*, sport:sports(*), school:schools(*)").eq("id", id).single(),
    supabase
      .from("tournament_nodes")
      .select("*, team_a:teams!tournament_nodes_team_a_id_fkey(*), team_b:teams!tournament_nodes_team_b_id_fkey(*), match:matches(*)")
      .eq("season_id", id)
      .order("round_number")
      .order("position"),
  ]);

  if (!seasonRaw) notFound();
  const season = seasonRaw as Season;

  // Competition-stage nav: cup / super-cup seasons belong to a parent league —
  // resolve the sibling stages so this page reads as part of that ACFL season.
  let stages: React.ReactNode = null;
  if ((season.competition_kind === "cup" || season.competition_kind === "super_cup") && season.parent_season_id) {
    const [{ data: parent }, { data: siblings }] = await Promise.all([
      supabase.from("seasons").select("id, name").eq("id", season.parent_season_id).single(),
      supabase.from("seasons").select("id, competition_kind").eq("parent_season_id", season.parent_season_id),
    ]);
    if (parent) {
      let cupId: string | null = null;
      let superId: string | null = null;
      for (const s of siblings ?? []) {
        if (s.competition_kind === "cup") cupId = s.id as string;
        if (s.competition_kind === "super_cup") superId = s.id as string;
      }
      stages = (
        <CompetitionStages
          leagueName={parent.name as string}
          regularHref={`/standings/football?season=${parent.id}`}
          cupHref={cupId ? `/tournaments/${cupId}` : null}
          superHref={superId ? `/tournaments/${superId}` : null}
          active={season.competition_kind === "cup" ? "cup" : "super"}
        />
      );
    }
  }

  // Super Cup is a single decider, not a bracket — render its own layout.
  if (season.competition_kind === "super_cup") {
    const [{ data: matchRaw }, derived] = await Promise.all([
      supabase
        .from("matches")
        .select("*, home_team:teams!matches_home_team_id_fkey(*), away_team:teams!matches_away_team_id_fkey(*)")
        .eq("season_id", id)
        .order("scheduled_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
      deriveSuperCupParticipants(supabase, season),
    ]);
    const superMatch = (matchRaw ?? null) as Match | null;
    return (
      <div className="space-y-5">
        <BackButton
          fallbackHref="/"
          label="Back"
          className="inline-flex items-center gap-1 text-sm font-medium text-zinc-400 hover:text-fenrix-volt transition-colors"
        />
        {stages}
        <div className="rounded-3xl border border-white/10 bg-fenrix-charcoal relative overflow-hidden p-6">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute -top-20 -left-16 h-56 w-56 rounded-full bg-fenrix-volt/[0.07] blur-3xl" />
            <div className="absolute -bottom-24 -right-16 h-56 w-56 rounded-full bg-fenrix-crimson/[0.08] blur-3xl" />
          </div>
          <div className="relative">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-fenrix-volt mb-2">
              <Trophy className="h-4 w-4" /> Super Cup
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
              {season.name}
              <SportIcon slug={season.sport?.slug} className="h-6 w-6 text-zinc-400" />
            </h1>
            {season.school?.name && <p className="mt-1.5 text-xs text-zinc-400">{season.school.name}</p>}
          </div>
        </div>
        <SuperCupView
          match={superMatch}
          homeName={derived.homeName}
          awayName={derived.awayName}
          awayIsRunnerUp={derived.awayIsRunnerUp}
        />
      </div>
    );
  }

  const nodes = (nodesRaw ?? []) as unknown as TournamentNode[];

  // FA Cup group stage: one standings table per group, computed from only the
  // matches played between teams sharing that group label. Reuses the league
  // standings engine, so points and tiebreakers stay identical everywhere.
  let groupTables: GroupTable[] = [];
  if (season.competition_kind === "fa_cup") {
    const [{ data: regRows }, { data: groupMatches }] = await Promise.all([
      supabase.from("season_teams").select("group_label, team:teams(*)").eq("season_id", id),
      supabase.from("matches").select("*").eq("season_id", id),
    ]);

    const teamsByGroup = new Map<string, Team[]>();
    for (const r of (regRows ?? []) as { group_label: string | null; team: unknown }[]) {
      const t = firstOf(r.team as Team | Team[]);
      if (!t || !r.group_label) continue;
      if (!teamsByGroup.has(r.group_label)) teamsByGroup.set(r.group_label, []);
      teamsByGroup.get(r.group_label)!.push(t);
    }

    groupTables = [...teamsByGroup.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, groupTeams]) => {
        const ids = new Set(groupTeams.map((t) => t.id));
        const within = ((groupMatches ?? []) as Match[]).filter(
          (m) => ids.has(m.home_team_id) && ids.has(m.away_team_id)
        );
        const rows = computeStandings({ teams: groupTeams, matches: within, season });
        return {
          label,
          qualifiers: 2, // top 2 of each group cross over into the semifinals
          rows: rows.map((row) => ({ ...row, team: groupTeams.find((t) => t.id === row.team_id) })),
        };
      });
  }

  // Series-based competitions (phase-bb): basketball playoff rounds and
  // football championship series (ACWPL) share the sport-agnostic engine.
  const playoffSeries: PlayoffSeries[] = await fetchSeasonSeries(supabase, id);
  const usesSeries = playoffSeries.length > 0;

  let seriesChampion = null as PlayoffSeries["team_a"] | null;
  if (playoffSeries.length > 0) {
    const maxRound = Math.max(...playoffSeries.map((s) => s.round_number));
    const final = playoffSeries.find((s) => s.round_number === maxRound);
    if (final?.winner_team_id) {
      seriesChampion = final.winner_team_id === final.team_a?.id ? final.team_a : final.team_b;
    }
  }
  const champion = usesSeries
    ? seriesChampion
    : nodes.length > 0
      ? bracketChampion(nodes)
      : null;

  return (
    <div className="space-y-5">
      <BackButton
        fallbackHref="/"
        label="Back"
        className="inline-flex items-center gap-1 text-sm font-medium text-zinc-400 hover:text-fenrix-volt transition-colors"
      />

      {stages}

      {/* Tournament masthead */}
      <div className="rounded-3xl border border-white/10 bg-fenrix-charcoal relative overflow-hidden p-6">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-20 -left-16 h-56 w-56 rounded-full bg-fenrix-volt/[0.07] blur-3xl" />
          <div className="absolute -bottom-24 -right-16 h-56 w-56 rounded-full bg-fenrix-crimson/[0.08] blur-3xl" />
        </div>
        <div className="relative">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-fenrix-volt mb-2">
            <Trophy className="h-4 w-4" /> Knockout Tournament
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
            {season.name}
            <SportIcon slug={season.sport?.slug} className="h-6 w-6 text-zinc-400" />
          </h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-400">
            <CalendarRange className="h-3.5 w-3.5" />
            {new Date(season.start_date).toLocaleDateString("en-GH", { month: "short", day: "numeric" })} –{" "}
            {new Date(season.end_date).toLocaleDateString("en-GH", { month: "short", day: "numeric", year: "numeric" })}
            {season.school?.name ? ` · ${season.school.name}` : ""}
          </p>

          {champion && (
            <div className="mt-4 inline-flex items-center gap-2.5 rounded-2xl bg-fenrix-volt text-black px-4 py-2.5 shadow-lg shadow-fenrix-volt/25">
              <Trophy className="h-5 w-5" />
              <span className="text-sm font-black uppercase tracking-wide">Champions: {champion.name}</span>
            </div>
          )}
        </div>
      </div>

      {/* Group stage — shown above the knockout tree it feeds. */}
      {groupTables.length > 0 && (
        <section className="space-y-2">
          <p className="text-[11px] font-black uppercase tracking-widest text-zinc-500 px-1">
            Group stage · top 2 advance
          </p>
          <GroupTables groups={groupTables} />
        </section>
      )}

      {/* Bracket */}
      {usesSeries ? (
        <BasketballSeriesBracket series={playoffSeries} />
      ) : nodes.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-zinc-900/70 py-14 text-center">
          <p className="text-sm text-zinc-400">The bracket hasn&apos;t been drawn yet — check back soon.</p>
        </div>
      ) : (
        <PublicBracketTree nodes={nodes} />
      )}
    </div>
  );
}
