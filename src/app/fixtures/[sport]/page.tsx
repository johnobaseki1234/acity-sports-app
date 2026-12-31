import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { formatMatchDate, formatMatchTime, getStatusLabel } from "@/lib/utils/match";
import { SportIcon } from "@/components/ui/SportIcon";
import { LeagueTags } from "@/components/home/LeagueTags";
import { getActiveSeasons } from "@/lib/utils/leagues";
import { formatMatchScoreline, penaltyWinnerText, resolveMatchResult } from "@/lib/utils/matchResult";
import type { Match, Season, Sport, Team } from "@/lib/supabase/types";
import { loadFixtures } from "@/lib/match/loadFixtures";
import { MatchRetry } from "@/components/matches/MatchRetry";

const STATUS_FILTERS = [
  { label: "All",      value: "all" },
  { label: "Upcoming", value: "scheduled" },
  { label: "Live",     value: "live" },
  { label: "Results",  value: "finished" },
] as const;

export async function generateMetadata({ params }: { params: Promise<{ sport: string }> }): Promise<Metadata> {
  const { sport: sportSlug } = await params;
  const { data: sport } = await createPublicClient().from("sports").select("name").eq("slug", sportSlug).maybeSingle();
  const label = sport?.name ?? sportSlug;
  return {
    title: `${label} Fixtures`,
    description: `Upcoming fixtures and recent results for ${label} on Fenrix.`,
  };
}

export default async function FixturesPage({
  params,
  searchParams,
}: {
  params: Promise<{ sport: string }>;
  searchParams: Promise<{ status?: string; team?: string; season?: string }>;
}) {
  const [{ sport: sportSlug }, filters] = await Promise.all([params, searchParams]);
  const requestedSeasonId = filters.season;
  const supabase = await createClient();

  const [{ data: sport, error: sportError }, allSeasons] = await Promise.all([
    supabase.from("sports").select("*").eq("slug", sportSlug).maybeSingle(),
    // Tournament games still show up in Fixtures — only the league picker/standings hide them.
    getActiveSeasons(supabase, { includeTournaments: true, throwOnError: true }).catch(() => null),
  ]);

  if (sportError || !allSeasons) {
    return <MatchRetry message="The fixture schedule is temporarily unavailable." />;
  }
  if (!sport) {
    return (
      <div className="space-y-5">
        <h1 className="text-3xl font-black tracking-tight text-white">Fixtures</h1>
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl py-16 text-center shadow-lg">
          <p className="font-medium text-zinc-500 dark:text-zinc-400">This sport is not yet configured in the system.</p>
        </div>
      </div>
    );
  }

  const activeSeasons = allSeasons
    .filter(s => s.sport_id === sport.id)
    .sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""));

  if (activeSeasons.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader sport={sport as Sport} activeSportSlug={sportSlug} seasons={allSeasons} />
        <SportEmptyState sport={sport as Sport} message="No active season yet" />
      </div>
    );
  }

  // Honor the specific league tapped so two same-sport leagues (e.g. ACFL and
  // another football league) never get conflated; fall back to the most
  // recently started league when no specific one was requested.
  const season = activeSeasons.find((s) => s.id === requestedSeasonId) ?? activeSeasons[0];

  const [{ data: seasonTeams, error: teamsError }, matches] = await Promise.all([
    supabase
      .from("season_teams")
      .select("team:teams(*)")
      .eq("season_id", season.id),
    loadFixtures(supabase, [season.id], false).catch(() => null),
  ]);

  const teams = (seasonTeams ?? []).map((row) => row.team).filter(Boolean) as unknown as Team[];

  const selectedStatus = filters.status ?? "all";
  const selectedTeam = filters.team ?? "all";

  const filteredMatches = (matches ?? []).filter((match) => {
    const statusOk =
      selectedStatus === "all" ||
      (selectedStatus === "live"
        ? match.status === "live" || match.status === "halftime"
        : match.status === selectedStatus);
    const teamOk =
      selectedTeam === "all" ||
      match.home_team_id === selectedTeam ||
      match.away_team_id === selectedTeam;
    return statusOk && teamOk;
  });

  const grouped = filteredMatches.reduce<Record<string, Match[]>>((acc, match) => {
    const key = formatMatchDate(match.scheduled_at);
    (acc[key] ??= []).push(match);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      {/* Tier 1: League Tags + Page Title */}
      <PageHeader sport={sport as Sport} season={season as Season} activeSportSlug={sportSlug} activeSeasonId={season.id} seasons={allSeasons} />

      {/* Tier 2: Status Pills */}
      <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
        {STATUS_FILTERS.map(({ label, value }) => {
          const href = buildHref(sportSlug, season.id, value === "all" ? undefined : value, selectedTeam === "all" ? undefined : selectedTeam);
          return (
            <FilterLink
              key={value}
              label={label}
              href={href}
              active={selectedStatus === value}
            />
          );
        })}
      </div>

      {/* Tier 3: Team Pills */}
      {(teams.length > 0 || selectedTeam !== "all") && (
        <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
          <FilterLink
            label="All Teams"
            href={buildHref(sportSlug, season.id, selectedStatus === "all" ? undefined : selectedStatus, undefined)}
            active={selectedTeam === "all"}
          />
          {teams.map((team) => (
            <FilterLink
              key={team.id}
              label={team.short_name}
              href={buildHref(sportSlug, season.id, selectedStatus === "all" ? undefined : selectedStatus, team.id)}
              active={selectedTeam === team.id}
            />
          ))}
        </div>
      )}

      {/* Match list */}
      {(!matches || teamsError) && (
        <MatchRetry message={
          !matches ? "Fixtures are temporarily unavailable."
          : selectedTeam !== "all" ? "Team list unavailable. Your team filter is still applied."
          : "Team filters are temporarily unavailable."
        } />
      )}
      <div className="space-y-5">
        {Object.entries(grouped).map(([date, dayMatches]) => (
          <section key={date}>
            <h2 className="text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-zinc-500 mb-2">
              {date}
            </h2>
            <div className="space-y-3">
              {dayMatches.map((match) => (
                <FixtureRow key={match.id} match={match} />
              ))}
            </div>
          </section>
        ))}
      </div>

      {matches && filteredMatches.length === 0 && (
        <SportEmptyState sport={sport as Sport} message="No fixtures match these filters" />
      )}
    </div>
  );
}

function buildHref(sportSlug: string, seasonId: string, status?: string, team?: string) {
  const p = new URLSearchParams();
  p.set("season", seasonId);
  if (status) p.set("status", status);
  if (team) p.set("team", team);
  return `/fixtures/${sportSlug}?${p.toString()}`;
}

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
        {season?.name ?? "Fixtures"}
      </h1>
      <LeagueTags
        mode="route"
        seasons={seasons}
        activeSportSlug={activeSportSlug}
        activeSeasonId={activeSeasonId}
        routeBase="/fixtures"
      />
    </div>
  );
}

function FixtureRow({ match }: { match: Match }) {
  const showScore =
    match.status === "live" || match.status === "halftime" || match.status === "finished";
  const result = resolveMatchResult(match);
  const isFinished = match.status === "finished";
  const homeWin = isFinished && result.winnerId === match.home_team_id;
  const awayWin = isFinished && result.winnerId === match.away_team_id;
  const penaltyText = isFinished ? penaltyWinnerText(match) : null;

  return (
    <Link href={`/match/${match.id}`} className="score-card block">
      <div className="flex items-center justify-between text-xs text-gray-400 mb-3">
        <span>
          {formatMatchTime(match.scheduled_at)} · {match.venue}
        </span>
        <span className="font-semibold">{getStatusLabel(match.status)}</span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className={`text-right font-semibold ${homeWin ? "text-fenrix-volt" : awayWin ? "text-zinc-500" : ""}`}>{match.home_team?.name}</div>
        <div className="text-center font-black tabular-nums text-lg min-w-16">
          {showScore ? formatMatchScoreline(match) : "vs"}
        </div>
        <div className={`font-semibold ${awayWin ? "text-fenrix-volt" : homeWin ? "text-zinc-500" : ""}`}>{match.away_team?.name}</div>
      </div>
      {penaltyText && (
        <div className="mt-2 text-center text-[11px] font-black uppercase tracking-wider text-fenrix-volt">
          {penaltyText}
        </div>
      )}
      {match.matchday && (
        <div className="mt-2 text-center text-xs text-gray-400">Matchday {match.matchday}</div>
      )}
    </Link>
  );
}

function FilterLink({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`shrink-0 px-4 py-2 rounded-full text-sm font-semibold transition-all duration-300 ${
        active
          ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
          : "bg-white/70 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800"
      }`}
    >
      {label}
    </Link>
  );
}

function SportEmptyState({ sport, message }: { sport: Sport; message: string }) {
  return (
    <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl py-16 text-center shadow-lg">
      <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-3xl bg-fenrix-volt/10 text-fenrix-volt">
        <SportIcon slug={sport.slug} className="h-8 w-8" />
      </div>
      <p className="font-medium text-zinc-500 dark:text-zinc-400">{message}</p>
    </div>
  );
}
