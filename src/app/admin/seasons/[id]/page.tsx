import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { SeasonForm } from "@/components/admin/SeasonForm";
import { FootballCompetitionPanel, type StageTeam } from "@/components/admin/FootballCompetitionPanel";
import { LeagueFixturesCard } from "@/components/admin/LeagueFixturesCard";
import { GroupStagePanel } from "@/components/admin/GroupStagePanel";
import { StartNextSeasonPanel } from "@/components/admin/StartNextSeasonPanel";
import { rankedTeamIds, resolveStandingsSource } from "@/lib/competitions/seeding";
import { matchStage, seasonCupStages } from "@/lib/competitions/labels";
import type { CompetitionStage, School, Season, Sport, Team } from "@/lib/supabase/types";

function firstOf<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v ?? undefined;
}

/** Winner of a season's stage-scoped decisive finished match (cup final /
 *  super cup) — phase-bt: everything lives in one season row, filtered by stage. */
async function finishedWinnerName(
  supabase: Awaited<ReturnType<typeof createClient>>,
  seasonId: string,
  stage: CompetitionStage,
  fromBracketFinal: boolean
): Promise<string | null> {
  if (fromBracketFinal) {
    const { data: nodes } = await supabase
      .from("tournament_nodes")
      .select("round_number, match:matches!tournament_nodes_match_id_fkey(status, home_team_id, away_team_id, home_score, away_score, home_team:teams!matches_home_team_id_fkey(name), away_team:teams!matches_away_team_id_fkey(name))")
      .eq("season_id", seasonId)
      .eq("stage", stage)
      .order("round_number", { ascending: false })
      .limit(1);
    const m = firstOf((nodes ?? [])[0]?.match as Record<string, unknown> | Record<string, unknown>[] | undefined);
    if (!m || m.status !== "finished") return null;
    const home = firstOf(m.home_team as { name: string } | { name: string }[])?.name ?? null;
    const away = firstOf(m.away_team as { name: string } | { name: string }[])?.name ?? null;
    return (m.home_score as number) > (m.away_score as number) ? home : away;
  }
  const { data: matches } = await supabase
    .from("matches")
    .select("status, home_score, away_score, stage, home_team:teams!matches_home_team_id_fkey(name), away_team:teams!matches_away_team_id_fkey(name)")
    .eq("season_id", seasonId)
    .eq("stage", stage)
    .eq("status", "finished")
    .limit(1);
  const m = (matches ?? [])[0];
  if (!m) return null;
  const home = firstOf(m.home_team as { name: string } | { name: string }[])?.name ?? null;
  const away = firstOf(m.away_team as { name: string } | { name: string }[])?.name ?? null;
  return m.home_score > m.away_score ? home : away;
}

export default async function EditSeasonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: season }, { data: sports }, { data: schools }, { data: seasonsData }] = await Promise.all([
    supabase.from("seasons").select("*, sport:sports(*)").eq("id", id).single(),
    supabase.from("sports").select("*").order("name"),
    supabase.from("schools").select("*").order("name"),
    supabase.from("seasons").select("*").eq("is_tournament", false).eq("is_friendlies", false).order("start_date", { ascending: false }),
  ]);
  if (!season) notFound();
  const priorSeasons = (seasonsData ?? []) as Season[];
  const typed = season as Season & { sport?: Sport };
  const isLeague = !typed.is_tournament && !typed.is_friendlies;
  const isFootballLeague = typed.sport?.slug === "football" && isLeague;
  // Basketball leagues get the schedule generator on its own — the cup/Super Cup
  // stages below are football-specific competition lineage, and basketball's
  // post-season runs through the separate best-of-N playoff series engine.
  const isBasketballLeague = typed.sport?.slug === "basketball" && isLeague;

  let panel: React.ReactNode = null;

  // Every stage this league already has fixtures/nodes for (phase-bt) — used
  // to decide which panels to show, since a league doesn't always know its
  // own stages up front (a Draw button can create one on the fly).
  const stagesPresent = isFootballLeague
    ? (async () => {
        const { data } = await supabase.from("matches").select("stage").eq("season_id", id);
        return seasonCupStages(typed, (data ?? []) as { stage?: CompetitionStage | null }[]);
      })()
    : Promise.resolve<CompetitionStage[]>([]);
  const stages = await stagesPresent;

  // FA Cup — group-stage draw, pooled from this league's own registrations.
  if (isFootballLeague && stages.includes("fa_cup")) {
    const [{ data: cupRows }, { data: cupMatches }] = await Promise.all([
      supabase.from("season_teams").select("group_label, team:teams(id, name, short_name)").eq("season_id", id),
      supabase.from("matches").select("id, status, stage").eq("season_id", id),
    ]);

    const byGroup = new Map<string, { id: string; name: string; short_name: string }[]>();
    for (const r of (cupRows ?? []) as { group_label: string | null; team: unknown }[]) {
      const t = firstOf(r.team as { id: string; name: string; short_name: string } | { id: string; name: string; short_name: string }[]);
      if (!t || !r.group_label) continue;
      if (!byGroup.has(r.group_label)) byGroup.set(r.group_label, []);
      byGroup.get(r.group_label)!.push(t);
    }
    const groups = [...byGroup.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, teams]) => ({ label, teams }));

    const faCupMatches = ((cupMatches ?? []) as { id: string; status: string; stage?: CompetitionStage | null }[]).filter(
      (m) => matchStage(m) === "fa_cup"
    );
    const poolSize = groups.reduce((n, g) => n + g.teams.length, 0);
    const playedCount = faCupMatches.filter((m) => m.status !== "scheduled").length;

    panel = (
      <div className="mt-10">
        <GroupStagePanel
          seasonId={id}
          poolSize={poolSize}
          groups={groups}
          locked={playedCount > 0}
          lockedReason={`${playedCount} group game(s) already played — the draw is locked.`}
        />
      </div>
    );
  }

  if (isBasketballLeague) {
    const { data: teamRows } = await supabase
      .from("season_teams")
      .select("team:teams(*)")
      .eq("season_id", id);
    const teamCount = (teamRows ?? [])
      .map((r) => firstOf(r.team as Team | Team[]))
      .filter((t): t is Team => !!t && t.is_active !== false).length;

    panel = (
      <div className="mt-10">
        <LeagueFixturesCard seasonId={id} teamCount={teamCount} standalone />
      </div>
    );
  }

  if (isFootballLeague && !stages.includes("fa_cup")) {
    const { data: teamRows } = await supabase.from("season_teams").select("team:teams(*)").eq("season_id", id);
    const teams = (teamRows ?? [])
      .map((r) => firstOf(r.team as Team | Team[]))
      .filter((t): t is Team => !!t && t.is_active !== false);

    // Ranked from whichever season actually decides cup qualification — this
    // league's own table, or a borrowed prior season's (standings_source_season_id).
    const standingsSource = await resolveStandingsSource(supabase, typed);
    const ranked = await rankedTeamIds(supabase, typed);
    const { data: rankedTeamRows } = ranked.length
      ? await supabase.from("teams").select("id, name, short_name").in("id", ranked)
      : { data: [] };
    const teamById = new Map((rankedTeamRows ?? []).map((t) => [t.id, t as StageTeam]));
    const asStage = (teamId: string): StageTeam | null => teamById.get(teamId) ?? null;
    const qualified = ranked.slice(0, 4).map(asStage).filter((t): t is StageTeam => !!t);
    const eliminated = ranked.slice(4, 6).map(asStage).filter((t): t is StageTeam => !!t);
    const standingsSourceName = standingsSource.id !== typed.id ? standingsSource.name : null;

    const cupExists = stages.includes("cup");
    const superExists = stages.includes("super_cup");

    const cupChampionName = cupExists ? await finishedWinnerName(supabase, id, "cup", true) : null;

    let superParticipants: { a: string; b: string } | null = null;
    let superChampionName: string | null = null;
    if (superExists) {
      const { data: sm } = await supabase
        .from("matches")
        .select("status, home_score, away_score, stage, home_team:teams!matches_home_team_id_fkey(name), away_team:teams!matches_away_team_id_fkey(name)")
        .eq("season_id", id)
        .eq("stage", "super_cup")
        .limit(1);
      const m = (sm ?? [])[0];
      if (m) {
        const home = firstOf(m.home_team as { name: string } | { name: string }[])?.name ?? "?";
        const away = firstOf(m.away_team as { name: string } | { name: string }[])?.name ?? "?";
        superParticipants = { a: home, b: away };
        if (m.status === "finished") superChampionName = m.home_score > m.away_score ? home : away;
      }
    }

    panel = (
      <div className="mt-10">
        <FootballCompetitionPanel
          leagueSeasonId={id}
          leagueName={typed.name}
          teamCount={teams.length}
          qualified={qualified}
          eliminated={eliminated}
          standingsSourceName={standingsSourceName}
          cupDrawn={cupExists}
          cupChampionName={cupChampionName}
          superDrawn={superExists}
          superParticipants={superParticipants}
          superChampionName={superChampionName}
        />
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold mb-6">Edit Season</h1>
      <div className="max-w-lg">
        <SeasonForm season={typed} sports={(sports ?? []) as Sport[]} schools={(schools ?? []) as School[]} priorSeasons={priorSeasons} />
      </div>
      {panel}
      {/* Any real league (any sport, any school) can roll forward into a new
          season — not just the ones with a football-style cup/CL lineage. */}
      {isLeague && (
        <div className="mt-10">
          <StartNextSeasonPanel seasonId={id} seasonName={typed.name} />
        </div>
      )}
    </div>
  );
}
