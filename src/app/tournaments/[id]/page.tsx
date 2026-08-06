import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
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
import { formatTournamentDateRange } from "@/lib/utils/leagues";
import { fetchSeasonSeries } from "@/lib/series/fetchSeries";
import { isCompetitionStage, matchStage, seasonCupStages, stageLabel } from "@/lib/competitions/labels";
import type { CompetitionStage, Match, PlayoffSeries, Season, Team, TournamentNode } from "@/lib/supabase/types";

function firstOf<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v ?? undefined;
}

/**
 * Live-derives the Super Cup participants from the league's finished table +
 * its Agha Cup final, so the bracket fills itself the moment both are
 * decided — league champion vs cup champion, or the cup runner-up when the
 * same team won both. Phase-bt: everything lives in one `league` season now.
 */
async function deriveSuperCupParticipants(
  supabase: Awaited<ReturnType<typeof createClient>>,
  league: Season
): Promise<{ homeName: string | null; awayName: string | null; awayIsRunnerUp: boolean }> {
  const empty = { homeName: null, awayName: null, awayIsRunnerUp: false };

  const [{ data: teamRows }, { data: matchRows }] = await Promise.all([
    supabase.from("season_teams").select("team:teams(*)").eq("season_id", league.id),
    supabase.from("matches").select("*").eq("season_id", league.id).neq("match_type", "friendly").is("playoff_series_id", null),
  ]);
  const teams = (teamRows ?? []).map((r) => firstOf(r.team as Team | Team[])).filter((t): t is Team => !!t && t.is_active !== false);
  const seasonMatches = (matchRows ?? []) as Match[];
  const leagueMatches = seasonMatches.filter((m) => matchStage(m) === "league");
  const table = computeStandings({ teams, matches: leagueMatches, season: league });
  const leagueChampionId = table[0]?.team_id ?? null;
  const nameById = new Map(teams.map((t) => [t.id, t.name]));

  // The Super Cup matchup only resolves once the Agha Cup is decided — until
  // then the bracket stays fully empty (TBD vs TBD), filling in one go when the
  // cup final is played.
  const { data: finalRows } = await supabase
    .from("tournament_nodes")
    .select("round_number, match:matches!tournament_nodes_match_id_fkey(status, home_team_id, away_team_id, home_score, away_score, home_team:teams!matches_home_team_id_fkey(id,name), away_team:teams!matches_away_team_id_fkey(id,name))")
    .eq("season_id", league.id)
    .eq("stage", "cup")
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

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ stage?: string }> };

/** Public bracket view — single-elimination for most sports, best-of-N series
 *  for basketball, and (phase-bt) an embedded cup stage of a league season
 *  when `?stage=` names one. Homepage flyers deep-link here. */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const { data: season } = await createPublicClient().from("seasons").select("name").eq("id", id).maybeSingle();
  if (!season) return { title: "Tournament" };
  return {
    title: season.name,
    description: `${season.name} bracket, fixtures and results on Fenrix.`,
  };
}

export default async function PublicTournamentPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { stage: stageParam } = await searchParams;
  const requestedStage: CompetitionStage | null = isCompetitionStage(stageParam) && stageParam !== "league" ? stageParam : null;
  const supabase = await createClient();

  const { data: seasonRaw } = await supabase
    .from("seasons")
    .select("*, sport:sports(*), school:schools(*)")
    .eq("id", id)
    .single();
  if (!seasonRaw) notFound();
  const season = seasonRaw as Season;

  // A standalone knockout (is_tournament=true — AFA's Champions League isn't
  // one of these anymore post phase-bt, but old-style single tournaments and
  // basketball playoff brackets still are) has no stage of its own to pick.
  const isEmbeddedStage = !season.is_tournament && requestedStage !== null;
  const stage: CompetitionStage = isEmbeddedStage ? requestedStage! : "league";

  const { data: nodesRaw } = await supabase
    .from("tournament_nodes")
    .select("*, team_a:teams!tournament_nodes_team_a_id_fkey(*), team_b:teams!tournament_nodes_team_b_id_fkey(*), match:matches!tournament_nodes_match_id_fkey(*)")
    .eq("season_id", id)
    .eq("stage", stage)
    .order("round_number")
    .order("position");

  // Competition-stage nav: a league season with cup stages reads as ONE
  // competition, not a standalone bracket. Standalone tournaments (their own
  // season, no stages) show no nav at all.
  let stages: React.ReactNode = null;
  if (!season.is_tournament) {
    const { data: allMatchesRaw } = await supabase.from("matches").select("id, stage").eq("season_id", id);
    const cupStages = seasonCupStages(season, (allMatchesRaw ?? []) as { stage?: CompetitionStage | null }[]);
    if (cupStages.length > 0) {
      stages = (
        <CompetitionStages
          leagueName={season.name}
          tabs={[
            { key: "league", href: `/standings/${season.sport?.slug ?? "football"}?season=${season.id}` },
            ...cupStages.map((s) => ({ key: s, href: `/tournaments/${season.id}?stage=${s}` })),
          ]}
          active={stage}
        />
      );
    }
  }

  // Super Cup is a single decider, not a bracket — render its own layout.
  if (stage === "super_cup") {
    const [{ data: matchRaw }, derived] = await Promise.all([
      supabase
        .from("matches")
        .select("*, home_team:teams!matches_home_team_id_fkey(*), away_team:teams!matches_away_team_id_fkey(*)")
        .eq("season_id", id)
        .eq("stage", "super_cup")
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
              {stageLabel("super_cup")} · {season.name}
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
  if (stage === "fa_cup") {
    const [{ data: regRows }, { data: seasonMatches }] = await Promise.all([
      supabase.from("season_teams").select("group_label, team:teams(*)").eq("season_id", id),
      supabase.from("matches").select("*").eq("season_id", id).eq("stage", "fa_cup"),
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
        const within = ((seasonMatches ?? []) as Match[]).filter(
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
  // Only relevant for the league's own bracket (basketball has no cup stages).
  const playoffSeries: PlayoffSeries[] = stage === "league" ? await fetchSeasonSeries(supabase, id) : [];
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

  const title = isEmbeddedStage ? `${stageLabel(stage)} · ${season.name}` : season.name;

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
            <Trophy className="h-4 w-4" /> {isEmbeddedStage ? stageLabel(stage) : "Knockout Tournament"}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
            {title}
            <SportIcon slug={season.sport?.slug} className="h-6 w-6 text-zinc-400" />
          </h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-400">
            <CalendarRange className="h-3.5 w-3.5" />
            {formatTournamentDateRange(season.start_date, season.end_date)}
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
