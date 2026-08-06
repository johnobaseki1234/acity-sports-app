import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/public";
import { computeStandings, tiebreakersFor, describeTiebreakers } from "@/lib/utils/standings";
import { enrichBasketballStandings, type BasketballRow } from "@/lib/utils/basketballStandings";
import { SportIcon } from "@/components/ui/SportIcon";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { LeagueTags } from "@/components/home/LeagueTags";
import { getActiveSeasons, isSeasonLive } from "@/lib/utils/leagues";
import { BasketballSeriesBracket } from "@/components/tournaments/BasketballSeriesBracket";
import { CompetitionStages } from "@/components/tournaments/CompetitionStages";
import { ChampionshipSeriesCard } from "@/components/tournaments/ChampionshipSeriesCard";
import { fetchSeasonSeries, isSingleSeriesSeason } from "@/lib/series/fetchSeries";
import { zonesFor, zoneAt, isZoneBoundary } from "@/lib/standings/qualification";
import { matchStage, seasonCupStages } from "@/lib/competitions/labels";
import { Trophy, Swords, ArrowRight } from "lucide-react";
import type { Match, PlayoffSeries, Season, Sport, Team } from "@/lib/supabase/types";

// Public league table, identical for every visitor and changing only when a
// match finishes — cache it and revalidate at most once a minute rather than
// re-running this multi-query render on every hit (audit M4).
export const revalidate = 60;

type FormResult = "W" | "D" | "L";

/** Last 5 results for a team, oldest → newest, from the season's match list. */
function computeForm(teamId: string, matches: Match[]): FormResult[] {
  return matches
    .filter(
      (m) =>
        m.status === "finished" &&
        (m.home_team_id === teamId || m.away_team_id === teamId)
    )
    .slice(-5)
    .map((m) => {
      const isHome = m.home_team_id === teamId;
      const us = isHome ? m.home_score : m.away_score;
      const them = isHome ? m.away_score : m.home_score;
      return us > them ? "W" : us < them ? "L" : "D";
    });
}

const MATCH_SELECT = `
  *,
  home_team:teams!matches_home_team_id_fkey(*),
  away_team:teams!matches_away_team_id_fkey(*),
  season:seasons(*, sport:sports(*))
`;

export async function generateMetadata({ params }: { params: Promise<{ sport: string }> }): Promise<Metadata> {
  const { sport: sportSlug } = await params;
  const { data: sport } = await createPublicClient().from("sports").select("name").eq("slug", sportSlug).maybeSingle();
  const label = sport?.name ?? sportSlug;
  return {
    title: `${label} Standings`,
    description: `Live league table and standings for ${label} on Fenrix.`,
  };
}

export default async function StandingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ sport: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const [{ sport: sportSlug }, { season: requestedSeasonId }] = await Promise.all([params, searchParams]);
  const supabase = createPublicClient();

  const [{ data: sport }, allSeasons] = await Promise.all([
    supabase.from("sports").select("*").eq("slug", sportSlug).single(),
    getActiveSeasons(supabase),
  ]);

  // Unknown sport slug → route to the primary active sport table rather than
  // rendering a dead "not configured" module.
  if (!sport) {
    const primary =
      allSeasons.find((s) => s.sport?.slug)?.sport?.slug ?? "basketball";
    if (primary && primary !== sportSlug) redirect(`/standings/${primary}`);
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-black tracking-tight text-white">Standings</h1>
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl py-16 text-center">
          <Trophy className="h-10 w-10 text-zinc-700 mx-auto mb-3" />
          <p className="font-semibold text-zinc-500">No standings available</p>
          <p className="text-sm text-zinc-600 mt-1">No active leagues are configured yet.</p>
        </div>
      </div>
    );
  }

  // A sport can have several concurrently-active seasons (e.g. a main league +
  // a cup). `.single()` errors on >1 row, which is what surfaced as a false
  // "No active season yet". Fetch them all and pick the one with real activity.
  const { data: activeSeasonsRaw } = await supabase
    .from("seasons")
    .select("*, sport:sports(*)")
    .eq("sport_id", sport.id)
    .eq("is_active", true)
    .order("start_date", { ascending: false });

  // Cup / Super-Cup child seasons are tournaments — never a standings "league".
  const activeSeasons = ((activeSeasonsRaw ?? []) as Season[]).filter(isSeasonLive).filter((s) => !s.is_tournament);

  if (activeSeasons.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader sport={sport as Sport} activeSportSlug={sportSlug} seasons={allSeasons} />
        <EmptyState sport={sport as Sport} message="No active season yet" />
      </div>
    );
  }

  // A league tag always passes its own season id — honor it directly so two
  // same-sport leagues (e.g. ACBL and ABL) never get conflated. Only fall
  // back to the "most finished matches" guess when no specific league was
  // requested (e.g. a bare /standings/basketball link).
  let season = activeSeasons.find((s) => s.id === requestedSeasonId);
  if (!season) {
    season = activeSeasons[0];
    if (activeSeasons.length > 1) {
      const { data: seasonMatches } = await supabase
        .from("matches")
        .select("season_id, status")
        .in("season_id", activeSeasons.map((s) => s.id))
        .eq("status", "finished");
      const finishedBySeason = new Map<string, number>();
      for (const m of seasonMatches ?? []) {
        finishedBySeason.set(m.season_id, (finishedBySeason.get(m.season_id) ?? 0) + 1);
      }
      season =
        [...activeSeasons].sort(
          (a, b) => (finishedBySeason.get(b.id) ?? 0) - (finishedBySeason.get(a.id) ?? 0)
        )[0] ?? activeSeasons[0];
    }
  }

  const [{ data: seasonTeams }, { data: matches }] = await Promise.all([
    supabase
      .from("season_teams")
      .select("team:teams(*)")
      .eq("season_id", season.id),
    supabase
      .from("matches")
      .select(MATCH_SELECT)
      .eq("season_id", season.id)
      // Friendlies live in their own container seasons and can't reach here,
      // but standings integrity gets an explicit guard regardless.
      .neq("match_type", "friendly")
      // Basketball playoff series games are post-season, not regular season —
      // exclude them from the standings table (no-op for other sports, which
      // never set playoff_series_id).
      .is("playoff_series_id", null)
      .order("scheduled_at", { ascending: true }),
  ]);

  // Series-based competitions (phase-bb engine). Basketball uses it for
  // best-of-N playoff rounds; football uses it for a head-to-head championship
  // series (ACWPL). The engine is sport-agnostic — the season's sport decides
  // which events/statistics apply.
  const playoffSeries: PlayoffSeries[] = await fetchSeasonSeries(supabase, season.id);
  // A two-team competition decided by one series reads as a championship card,
  // not a bracket.
  const championshipSeries = isSingleSeriesSeason(playoffSeries) ? playoffSeries[0] : null;

  const teams = (seasonTeams ?? [])
    .map((row) => row.team)
    .filter(Boolean) as unknown as Team[];

  // Cup-stage matches (Agha Cup, Super Cup, FA Cup, Champions League) live in
  // this same season now (phase-bt) — never let them into the league table.
  const seasonMatches = (matches ?? []) as Match[];
  const leagueMatches = seasonMatches.filter((m) => matchStage(m) === "league");

  const table = computeStandings({
    teams,
    matches: leagueMatches,
    season: season as Season,
    sportSlug,
  });
  // Surfaced in the legend so the ordering rule is auditable rather than
  // implicit — a sports director has to be able to explain a tie.
  const tiebreakers = tiebreakersFor(
    (season as Season | null)?.standings_config as { tiebreakers?: unknown } | null,
    sportSlug
  );
  // Where this particular competition cuts its table (AFA: top 2 straight to
  // the Champions League, 3rd–6th into play-offs; everyone else: top 4).
  const zones = zonesFor(
    (season as Season | null)?.standings_config as { qualification_zones?: unknown } | null,
    table.length
  );

  const isBasketball = sportSlug === "basketball";

  // Embedded competition stages (phase-bt): cup stages of this same season,
  // surfaced as tabs alongside the league table.
  const cupStages = seasonCupStages(season as Season, seasonMatches);
  const hasStages = cupStages.length > 0;

  return (
    <div className="space-y-8">
      <PageHeader sport={sport as Sport} season={season as Season} activeSportSlug={sportSlug} activeSeasonId={season.id} seasons={allSeasons} />

      {hasStages && (
        <CompetitionStages
          leagueName={season.name}
          tabs={[
            { key: "league", href: `/standings/${sportSlug}?season=${season.id}` },
            ...cupStages.map((stage) => ({ key: stage, href: `/tournaments/${season.id}?stage=${stage}` })),
          ]}
          active="league"
        />
      )}

      {/* A two-team competition decided by a single series (ACWPL) leads with
          the championship card — a league table of two rows says less than the
          series record does. */}
      {championshipSeries && (
        <ChampionshipSeriesCard series={championshipSeries} competitionName={season.name} />
      )}

      {/* League table */}
      {!championshipSeries && (
      <section>
        <SectionTitle icon={<Trophy className="h-5 w-5" />} label="League" />
        {isBasketball ? (
          <BasketballStandingsTable
            rows={enrichBasketballStandings(table, leagueMatches)}
            leagueName={season?.name}
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-white/[0.03] border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="pl-3 pr-1 py-2.5 text-left font-black w-8">#</th>
                  <th className="px-2 py-2.5 text-left font-black">Team</th>
                  <th className="px-1.5 py-2.5 text-center font-black">P</th>
                  <th className="px-1.5 py-2.5 text-center font-black">W</th>
                  <th className="px-1.5 py-2.5 text-center font-black">D</th>
                  <th className="px-1.5 py-2.5 text-center font-black">L</th>
                  <th className="px-1.5 py-2.5 text-center font-black hidden sm:table-cell">F</th>
                  <th className="px-1.5 py-2.5 text-center font-black hidden sm:table-cell">A</th>
                  <th className="px-1.5 py-2.5 text-center font-black">GD</th>
                  <th className="px-2 py-2.5 text-center font-black text-fenrix-volt">PTS</th>
                  <th className="px-3 py-2.5 text-right font-black">Form</th>
                </tr>
              </thead>
              <tbody className="text-zinc-300">
                {table.map((row, index) => {
                  const isLeader = index === 0;
                  const isCutoff = isZoneBoundary(zones, index, table.length);
                  const zone = zoneAt(zones, index);
                  const form = computeForm(row.team_id, leagueMatches);
                  return (
                    <tr
                      key={row.team_id}
                      className={`h-10 transition-colors hover:bg-white/[0.04] ${
                        isLeader ? "bg-fenrix-volt/[0.06]" : ""
                      } ${
                        isCutoff
                          ? "border-b-2 border-fenrix-volt/30"
                          : "border-b border-white/5"
                      }`}
                    >
                      <td className="pl-3 pr-1 py-1.5">
                        <span
                          className={`grid place-items-center w-5 h-5 rounded text-[10px] font-black tabular-nums ${
                            isLeader
                              ? "bg-fenrix-volt text-black shadow-sm shadow-fenrix-volt/40"
                              : zone?.tone === "qualify"
                              ? "text-fenrix-volt border border-fenrix-volt/30"
                              : zone?.tone === "playoff"
                              ? "text-sky-400 border border-sky-400/30"
                              : "text-zinc-500"
                          }`}
                        >
                          {index + 1}
                        </span>
                      </td>
                      <td className="px-2 py-1.5">
                        <TeamCell team={row.team} emphasis={isLeader} />
                      </td>
                      <td className="px-1.5 py-1.5 text-center tabular-nums text-xs">{row.played}</td>
                      <td className="px-1.5 py-1.5 text-center tabular-nums text-xs font-bold text-zinc-200">{row.won}</td>
                      <td className="px-1.5 py-1.5 text-center tabular-nums text-xs">{row.drawn}</td>
                      <td className="px-1.5 py-1.5 text-center tabular-nums text-xs">{row.lost}</td>
                      <td className="px-1.5 py-1.5 text-center tabular-nums text-xs hidden sm:table-cell">{row.goals_for}</td>
                      <td className="px-1.5 py-1.5 text-center tabular-nums text-xs hidden sm:table-cell">{row.goals_against}</td>
                      <td
                        className={`px-1.5 py-1.5 text-center tabular-nums text-xs font-black ${
                          row.goal_diff > 0
                            ? "text-fenrix-volt"
                            : row.goal_diff < 0
                            ? "text-fenrix-crimson"
                            : "text-zinc-500"
                        }`}
                      >
                        {row.goal_diff > 0 ? "+" : ""}
                        {row.goal_diff}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <span className={`text-sm font-black tabular-nums ${isLeader ? "text-fenrix-volt" : "text-white"}`}>
                          {row.points}
                        </span>
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center justify-end gap-1">
                          {form.length === 0 ? (
                            <span className="text-[10px] text-zinc-600">—</span>
                          ) : (
                            form.map((r, i) => <FormBlock key={i} result={r} latest={i === form.length - 1} />)
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-4 mt-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
          {zones.map((z) => (
            <span key={z.label} className="inline-flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-sm ${
                  z.tone === "playoff" ? "bg-sky-400" : z.tone === "relegate" ? "bg-fenrix-crimson" : "bg-fenrix-volt"
                }`}
              />
              {z.label}
            </span>
          ))}
          {!isBasketball && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-fenrix-crimson" /> Loss form
            </span>
          )}
          {/* The ordering rule, stated openly. A league office needs to be able
              to point at how a tie was resolved, not take the table on faith. */}
          <span className="inline-flex items-center gap-1.5 normal-case tracking-normal text-zinc-500">
            Ranked by: {describeTiebreakers(tiebreakers)}
          </span>
        </div>
        {table.length === 0 && (
          <EmptyState sport={sport as Sport} message="No teams have been added to this season" />
        )}
      </section>
      )}

      {/* Competition Engine — football's knockout stages live in their own
          Agha Cup / Super Cup seasons, reachable from the stage nav above.
          Basketball shows the real series bracket once one has been drawn
          via /admin/tournaments; no hardcoded/projected preview otherwise. */}
      {isBasketball && playoffSeries.length > 0 && (
        <BasketballSeriesSection series={playoffSeries} seasonId={season.id} />
      )}
    </div>
  );
}

// ─── Basketball NBA/NCAA Record Grid ─────────────────────────────────────────

export function BasketballStandingsTable({
  rows,
  leagueName,
}: {
  rows: BasketballRow[];
  leagueName?: string;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl">
      {leagueName && (
        <div className="px-3 py-2 border-b border-white/10 bg-white/[0.03]">
          <span className="text-[10px] font-black uppercase tracking-widest text-fenrix-volt">
            {leagueName}
          </span>
        </div>
      )}
      <table className="w-full min-w-[600px] text-sm">
        <thead className="bg-white/[0.03] border-b border-white/10 text-[10px] uppercase tracking-[0.12em] text-zinc-500">
          <tr>
            <th className="pl-3 pr-1 py-2.5 text-left font-black w-8">#</th>
            <th className="px-2 py-2.5 text-left font-black">Team</th>
            <th className="px-2 py-2.5 text-center font-black w-10">W</th>
            <th className="px-2 py-2.5 text-center font-black w-10">L</th>
            <th className="px-2 py-2.5 text-center font-black w-16">WIN%</th>
            <th className="px-2 py-2.5 text-center font-black w-12">GB</th>
            <th className="px-2 py-2.5 text-center font-black w-20">PTS DIFF</th>
            <th className="px-3 py-2.5 text-right font-black w-16">STRK</th>
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {rows.map((row, index) => {
            const isLeader = index === 0;
            const isCutoff = index === 3 && rows.length > 4;
            return (
              <tr
                key={row.team_id}
                className={`h-11 transition-colors hover:bg-white/[0.04] ${
                  isLeader ? "bg-fenrix-volt/[0.06]" : ""
                } ${isCutoff ? "border-b-2 border-fenrix-volt/30" : "border-b border-white/5"}`}
              >
                <td className="pl-3 pr-1 py-1.5">
                  <span
                    className={`grid place-items-center w-5 h-5 rounded text-[10px] font-black tabular-nums ${
                      isLeader
                        ? "bg-fenrix-volt text-black shadow-sm shadow-fenrix-volt/40"
                        : index < 4
                        ? "text-fenrix-volt border border-fenrix-volt/30"
                        : "text-zinc-500"
                    }`}
                  >
                    {index + 1}
                  </span>
                </td>
                <td className="px-2 py-1.5">
                  <TeamCell team={row.team} emphasis={isLeader} />
                </td>
                <td className="px-2 py-1.5 text-center tabular-nums text-sm font-black text-white">{row.won}</td>
                <td className="px-2 py-1.5 text-center tabular-nums text-sm font-bold text-zinc-400">{row.lost}</td>
                <td className="px-2 py-1.5 text-center tabular-nums text-xs font-black text-fenrix-volt">
                  {formatWinPct(row.winPct)}
                </td>
                <td className="px-2 py-1.5 text-center tabular-nums text-xs text-zinc-400">
                  {row.gamesBehind === 0 ? "—" : row.gamesBehind.toFixed(1)}
                </td>
                <td
                  className={`px-2 py-1.5 text-center tabular-nums text-xs font-black ${
                    row.goal_diff > 0
                      ? "text-fenrix-volt"
                      : row.goal_diff < 0
                      ? "text-fenrix-crimson"
                      : "text-zinc-500"
                  }`}
                >
                  {row.goal_diff > 0 ? "+" : ""}
                  {row.goal_diff}
                </td>
                <td className="px-3 py-1.5 text-right">
                  {row.streak ? (
                    <span
                      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                        row.streak.result === "W"
                          ? "bg-fenrix-volt/15 text-fenrix-volt"
                          : "bg-fenrix-crimson/15 text-fenrix-crimson"
                      }`}
                    >
                      {row.streak.result}{row.streak.count}
                    </span>
                  ) : (
                    <span className="text-[10px] text-zinc-600">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Interactive team cell (routes to the team profile hub) ──────────────────

function TeamCell({ team, emphasis }: { team?: Team; emphasis?: boolean }) {
  const badge = team?.logo_url ? (
    <div className="relative h-5 w-5 shrink-0 overflow-hidden rounded bg-white/5">
      <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="20px" />
    </div>
  ) : (
    <span
      className="grid place-items-center h-5 w-5 rounded text-[8px] font-black text-white shrink-0"
      style={{ background: team?.primary_color ?? "#52525b" }}
    >
      {team?.short_name?.slice(0, 2).toUpperCase()}
    </span>
  );
  const label = (
    <span className={`truncate text-[13px] ${emphasis ? "font-black text-white" : "font-semibold text-zinc-200"}`}>
      {team?.name}
    </span>
  );

  if (!team?.slug) {
    return <div className="flex items-center gap-2 min-w-0">{badge}{label}</div>;
  }

  return (
    <Link
      href={`/team/${team.slug}`}
      className="group/team flex items-center gap-2 min-w-0 transition-all duration-200 hover:opacity-100 opacity-90 hover:scale-[1.02] origin-left"
    >
      {badge}
      <span className={`truncate text-[13px] group-hover/team:text-fenrix-volt transition-colors ${emphasis ? "font-black text-white" : "font-semibold text-zinc-200"}`}>
        {team?.name}
      </span>
    </Link>
  );
}

/** Basketball post-season: best-of-N series bracket with live series records. */
function BasketballSeriesSection({ series, seasonId }: { series: PlayoffSeries[]; seasonId: string }) {
  return (
    <section>
      <SectionTitle icon={<Swords className="h-5 w-5" />} label="Post-Season Playoffs" />
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-zinc-400 dark:text-zinc-500 font-medium uppercase tracking-wide">
            Series-based · records are series wins
          </p>
          <Link
            href={`/tournaments/${seasonId}`}
            className="inline-flex items-center gap-1 text-xs font-bold text-fenrix-volt hover:underline"
          >
            Full bracket <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <BasketballSeriesBracket series={series} />
      </div>
    </section>
  );
}

// ─── Page Chrome ─────────────────────────────────────────────────────────────

function PageHeader({
  sport,
  season,
  activeSportSlug,
  activeSeasonId,
  seasons,
}: {
  sport: Sport;
  season?: Season;
  activeSportSlug: string;
  activeSeasonId?: string;
  seasons: Season[];
}) {
  return (
    <div className="space-y-3">
      <h1 className="flex items-center gap-2.5 text-3xl font-black tracking-tight text-white">
        <SportIcon slug={sport.slug} className="h-7 w-7 text-fenrix-volt" />
        {season?.name ?? "Standings"}
      </h1>
      <LeagueTags
        mode="route"
        seasons={seasons}
        activeSportSlug={activeSportSlug}
        activeSeasonId={activeSeasonId}
        routeBase="/standings"
      />
    </div>
  );
}

/** Basketball convention: "1.000" for undefeated, otherwise a leading-dot triplet like ".600". */
export function formatWinPct(winPct: number): string {
  const digits = Math.round(winPct * 1000).toString().padStart(3, "0");
  return winPct >= 1 ? "1.000" : `.${digits}`;
}

function FormBlock({ result, latest }: { result: FormResult; latest?: boolean }) {
  const styles: Record<FormResult, string> = {
    W: "bg-fenrix-volt text-black shadow-sm shadow-fenrix-volt/50",
    L: "bg-fenrix-crimson text-white shadow-sm shadow-fenrix-crimson/50",
    D: "bg-zinc-700 text-zinc-300",
  };
  return (
    <span
      title={result === "W" ? "Win" : result === "L" ? "Loss" : "Draw"}
      className={`grid place-items-center h-[18px] w-[18px] rounded text-[9px] font-black select-none ${styles[result]} ${
        latest ? "ring-1 ring-white/40" : ""
      }`}
    >
      {result}
    </span>
  );
}

function SectionTitle({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-2 mb-3 px-0.5">
      <span className="text-fenrix-volt">{icon}</span>
      <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white">{label}</h2>
    </div>
  );
}

function EmptyState({ sport, message }: { sport: Sport; message: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl py-16 text-center">
      <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-3xl bg-fenrix-volt/10 text-fenrix-volt">
        <SportIcon slug={sport.slug} className="h-8 w-8" />
      </div>
      <p className="font-medium text-zinc-500 dark:text-zinc-400">{message}</p>
    </div>
  );
}
