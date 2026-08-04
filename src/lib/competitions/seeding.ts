/**
 * Competition seeding + lifecycle progression.
 *
 * Every function here takes an injected Supabase client instead of creating
 * one. That's the whole point: the same logic runs from an admin's session (a
 * button press) or from a service-role route (fire-and-forget when a match
 * finishes, whoever the scorer is). Server actions in
 * `app/admin/competitions/actions.ts` are thin wrappers over these.
 *
 * Phase-bt: cup competitions no longer live in child `seasons` rows. Every
 * bracket node and fixture is written into the LEAGUE season itself, tagged
 * with a `stage` ('cup' | 'super_cup' | 'fa_cup' | 'champions_league'), so
 * "ACPL Season 1" is one record containing its league, its Agha Cup and its
 * Super Cup.
 *
 * Football only — single fixture per bracket node. The basketball best-of-N
 * playoff series engine is deliberately NOT touched by anything in this file.
 */

import { computeStandings } from "@/lib/utils/standings";
import { crossOverSemifinals } from "@/lib/football/groupStage";
import { matchStage, seasonCupStages, stageLabel } from "@/lib/competitions/labels";
import type { CompetitionStage, Match, Season, Team } from "@/lib/supabase/types";

// The shape both the server and admin clients satisfy. Kept loose on purpose —
// typing it to one client would defeat the injection.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type AnySupabase = any;

export type SeedResult = { ok: true; message?: string } | { ok: false; error: string };

function firstOf<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v ?? undefined;
}

function shuffle<T>(input: readonly T[]): T[] {
  const a = input.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * The season whose league table actually decides cup qualification. Normally
 * a league's own — but `standings_source_season_id` lets a season borrow a
 * DIFFERENT season's final standings (e.g. a new term's Agha Cup still owed
 * against last term's table, because last term's cup never got played before
 * the break). The cup itself still lives on `season`'s own row either way.
 */
export async function resolveStandingsSource(supabase: AnySupabase, season: Season): Promise<Season> {
  if (!season.standings_source_season_id || season.standings_source_season_id === season.id) return season;
  const { data } = await supabase.from("seasons").select("*").eq("id", season.standings_source_season_id).maybeSingle();
  return (data as Season | null) ?? season;
}

/** Ranked team ids (best first) from a season's LEAGUE-stage standings —
 *  or, when configured, from a different season's standings entirely (see
 *  `resolveStandingsSource`). Cup games never influence the league table. */
export async function rankedTeamIds(supabase: AnySupabase, season: Season): Promise<string[]> {
  const source = await resolveStandingsSource(supabase, season);
  const [{ data: teamRows }, { data: matchRows }] = await Promise.all([
    supabase.from("season_teams").select("team:teams(*)").eq("season_id", source.id),
    supabase
      .from("matches")
      .select("*")
      .eq("season_id", source.id)
      .neq("match_type", "friendly")
      .is("playoff_series_id", null),
  ]);
  const teams = (teamRows ?? [])
    .map((r: { team: unknown }) => firstOf(r.team as Team | Team[]))
    .filter((t: Team | undefined): t is Team => !!t && t.is_active !== false);
  const leagueMatches = ((matchRows ?? []) as Match[]).filter((m) => matchStage(m) === "league");
  const table = computeStandings({ teams, matches: leagueMatches, season: source });
  return table.map((row) => row.team_id);
}

/** True when every real fixture in the list is finished (and there is at least one). */
export function allFinished(matches: { status: string; match_type?: string | null; playoff_series_id?: string | null }[]): boolean {
  const real = matches.filter((m) => m.match_type !== "friendly" && !m.playoff_series_id);
  return real.length > 0 && real.every((m) => m.status === "finished");
}

/** Creates a fixture and links it to a bracket node. */
async function fixtureForNode(
  supabase: AnySupabase,
  nodeId: string,
  f: { seasonId: string; stage: CompetitionStage; homeId: string; awayId: string; at: Date; venue: string; matchday: number }
): Promise<void> {
  const { data: match } = await supabase
    .from("matches")
    .insert({
      season_id: f.seasonId,
      stage: f.stage,
      home_team_id: f.homeId,
      away_team_id: f.awayId,
      scheduled_at: f.at.toISOString(),
      venue: f.venue,
      matchday: f.matchday,
      status: "scheduled",
      match_type: "league",
    })
    .select("id")
    .single();
  if (match) await supabase.from("tournament_nodes").update({ match_id: match.id }).eq("id", nodeId);
}

/** Both legs of a two-legged tie; leg 2 reverses home advantage. */
async function twoLeggedFixtures(
  supabase: AnySupabase,
  node: { id: string; season_id: string; stage: CompetitionStage; team_a_id: string; team_b_id: string; round_number: number },
  firstLegAt: Date,
  venue: string,
  daysBetweenLegs = 7
): Promise<void> {
  const leg2At = new Date(firstLegAt);
  leg2At.setDate(leg2At.getDate() + daysBetweenLegs);
  const base = {
    season_id: node.season_id,
    stage: node.stage,
    venue,
    status: "scheduled",
    match_type: "league",
    matchday: node.round_number,
  };

  const { data: leg1 } = await supabase
    .from("matches")
    .insert({ ...base, home_team_id: node.team_a_id, away_team_id: node.team_b_id, scheduled_at: firstLegAt.toISOString() })
    .select("id")
    .single();
  const { data: leg2 } = await supabase
    .from("matches")
    .insert({ ...base, home_team_id: node.team_b_id, away_team_id: node.team_a_id, scheduled_at: leg2At.toISOString() })
    .select("id")
    .single();
  if (leg1 && leg2) {
    await supabase.from("tournament_nodes").update({ match_id: leg1.id, leg2_match_id: leg2.id }).eq("id", node.id);
  }
}

/** True if the season already has a bracket for this stage. */
async function hasStageBracket(supabase: AnySupabase, seasonId: string, stage: CompetitionStage): Promise<boolean> {
  const { count } = await supabase
    .from("tournament_nodes")
    .select("id", { count: "exact", head: true })
    .eq("season_id", seasonId)
    .eq("stage", stage);
  return (count ?? 0) > 0;
}

/** Refuses to (re)seed a stage that already has a played game; clears any
 *  stale scheduled fixtures + nodes for that stage only. */
async function assertStageNotPlayed(supabase: AnySupabase, seasonId: string, stage: CompetitionStage): Promise<SeedResult> {
  const { data } = await supabase.from("matches").select("id, status, stage").eq("season_id", seasonId);
  const inStage = ((data ?? []) as { id: string; status: string; stage?: CompetitionStage | null }[]).filter(
    (m) => matchStage(m) === stage
  );
  const played = inStage.filter((m) => m.status !== "scheduled");
  if (played.length > 0) return { ok: false, error: `${played.length} ${stageLabel(stage)} game(s) already played — it can't be reseeded.` };
  const stale = inStage.map((m) => m.id);
  if (stale.length > 0) await supabase.from("matches").delete().in("id", stale);
  await supabase.from("tournament_nodes").delete().eq("season_id", seasonId).eq("stage", stage);
  return { ok: true };
}

/**
 * A simple 4-team knockout: two semifinals feeding one final, written into the
 * league season under the given stage. Used by the Agha Cup (randomised top 4)
 * and the FA Cup knockout (cross-over from groups). Semi at position 0 fills
 * the final's A slot, position 1 fills B — matching the phase-aa trigger's
 * even/odd rule.
 */
async function seedFourTeamKnockout(
  supabase: AnySupabase,
  seasonId: string,
  stage: CompetitionStage,
  pairs: [string, string][],
  at: Date,
  venue: string
): Promise<SeedResult> {
  const { data: finalNode, error } = await supabase
    .from("tournament_nodes")
    .insert({ season_id: seasonId, stage, round_number: 2, position: 0 })
    .select("id")
    .single();
  if (error || !finalNode) return { ok: false, error: error?.message ?? "Failed to create the final." };

  for (let i = 0; i < pairs.length; i++) {
    const [a, b] = pairs[i];
    const { data: semi, error: semiErr } = await supabase
      .from("tournament_nodes")
      .insert({
        season_id: seasonId,
        stage,
        round_number: 1,
        position: i,
        team_a_id: a,
        team_b_id: b,
        seed_a: i * 2 + 1,
        seed_b: i * 2 + 2,
        parent_node_id: finalNode.id,
      })
      .select("id")
      .single();
    if (semiErr || !semi) {
      // Roll back only this stage's nodes — never another competition's bracket.
      await supabase.from("tournament_nodes").delete().eq("season_id", seasonId).eq("stage", stage);
      return { ok: false, error: semiErr?.message ?? "Failed to create a semifinal." };
    }
    await fixtureForNode(supabase, semi.id, { seasonId, stage, homeId: a, awayId: b, at, venue, matchday: 1 });
  }
  return { ok: true };
}

/** Agha Cup — randomised single-elim knockout of the league's top 4, seeded
 *  straight into the league season under stage 'cup'. */
export async function seedAghaCup(
  supabase: AnySupabase,
  league: Season,
  at: Date,
  venue: string
): Promise<SeedResult> {
  const ranked = await rankedTeamIds(supabase, league);
  if (ranked.length < 4) return { ok: false, error: "Need at least 4 ranked teams to seed the Agha Cup." };

  const guard = await assertStageNotPlayed(supabase, league.id, "cup");
  if (!guard.ok) return guard;

  const draw = shuffle(ranked.slice(0, 4));
  return seedFourTeamKnockout(supabase, league.id, "cup", [[draw[0], draw[1]], [draw[2], draw[3]]], at, venue);
}

/**
 * FA Cup knockout — cross-over semifinals seeded from the finished group
 * tables (A1 v B2, B1 v A2), so the group winners can only meet in the final.
 * Group fixtures live in the same season under the same stage, so the knockout
 * nodes are added alongside them rather than wiping anything.
 */
export async function seedFaCupKnockout(
  supabase: AnySupabase,
  league: Season,
  at: Date,
  venue: string
): Promise<SeedResult> {
  if (await hasStageBracket(supabase, league.id, "fa_cup")) {
    return { ok: false, error: "The FA Cup knockout is already seeded." };
  }

  const [{ data: regRows }, { data: seasonMatches }] = await Promise.all([
    supabase.from("season_teams").select("group_label, team:teams(*)").eq("season_id", league.id),
    supabase.from("matches").select("*").eq("season_id", league.id),
  ]);

  const teamsByGroup = new Map<string, Team[]>();
  for (const r of (regRows ?? []) as { group_label: string | null; team: unknown }[]) {
    const t = firstOf(r.team as Team | Team[]);
    if (!t || !r.group_label) continue;
    if (!teamsByGroup.has(r.group_label)) teamsByGroup.set(r.group_label, []);
    teamsByGroup.get(r.group_label)!.push(t);
  }
  if (teamsByGroup.size < 2) return { ok: false, error: "No group stage has been drawn yet." };

  const matches = ((seasonMatches ?? []) as Match[]).filter((m) => matchStage(m) === "fa_cup");

  const standings: Record<string, string[]> = {};
  for (const [label, teams] of teamsByGroup) {
    const ids = new Set(teams.map((t) => t.id));
    const within = matches.filter((m) => ids.has(m.home_team_id) && ids.has(m.away_team_id));
    if (within.length === 0 || !within.every((m) => m.status === "finished")) {
      return { ok: false, error: "Group stage isn't finished yet." };
    }
    standings[label] = computeStandings({ teams, matches: within, season: league }).map((r) => r.team_id);
  }

  const seeded = crossOverSemifinals(standings, 2);
  if (seeded.length < 4) return { ok: false, error: "Couldn't resolve four qualifiers from the groups." };

  // crossOverSemifinals returns [A1, B2, B1, A2] — consecutive pairs are ties.
  const pairs: [string, string][] = [
    [seeded[0].teamId, seeded[1].teamId],
    [seeded[2].teamId, seeded[3].teamId],
  ];
  return seedFourTeamKnockout(supabase, league.id, "fa_cup", pairs, at, venue);
}

// Champions League qualifying layout — see the phase-BH note: odd positions so
// winners land in each semifinal's B slot, leaving A for the league finisher.
const CL_QUALIFIERS = [
  { position: 1, hi: 2, lo: 4, semiPosition: 0 }, // 3rd v 5th → semi 1
  { position: 3, hi: 3, lo: 5, semiPosition: 1 }, // 4th v 6th → semi 2
];

/** Champions League — top 2 into two-legged semis, 3v5 / 4v6 qualifiers,
 *  written into the league season under stage 'champions_league'. */
export async function seedChampionsLeague(
  supabase: AnySupabase,
  league: Season,
  at: Date,
  venue: string
): Promise<SeedResult> {
  const ranked = await rankedTeamIds(supabase, league);
  if (ranked.length < 6) {
    return { ok: false, error: `Need 6 ranked teams for the Champions League (have ${ranked.length}).` };
  }

  const guard = await assertStageNotPlayed(supabase, league.id, "champions_league");
  if (!guard.ok) return guard;

  const stage: CompetitionStage = "champions_league";

  const { data: finalNode, error: finalErr } = await supabase
    .from("tournament_nodes")
    .insert({ season_id: league.id, stage, round_number: 3, position: 0 })
    .select("id")
    .single();
  if (finalErr || !finalNode) return { ok: false, error: finalErr?.message ?? "Failed to create the final." };

  const semiIdByPosition = new Map<number, string>();
  for (const position of [0, 1]) {
    const { data: semi, error } = await supabase
      .from("tournament_nodes")
      .insert({
        season_id: league.id,
        stage,
        round_number: 2,
        position,
        team_a_id: ranked[position],
        seed_a: position + 1,
        parent_node_id: finalNode.id,
        two_legged: true,
      })
      .select("id")
      .single();
    if (error || !semi) {
      await supabase.from("tournament_nodes").delete().eq("season_id", league.id).eq("stage", stage);
      return { ok: false, error: error?.message ?? "Failed to create a semifinal." };
    }
    semiIdByPosition.set(position, semi.id);
  }

  for (const slot of CL_QUALIFIERS) {
    const { data: node, error } = await supabase
      .from("tournament_nodes")
      .insert({
        season_id: league.id,
        stage,
        round_number: 1,
        position: slot.position,
        team_a_id: ranked[slot.hi],
        team_b_id: ranked[slot.lo],
        seed_a: slot.hi + 1,
        seed_b: slot.lo + 1,
        parent_node_id: semiIdByPosition.get(slot.semiPosition)!,
      })
      .select("id")
      .single();
    if (error || !node) {
      await supabase.from("tournament_nodes").delete().eq("season_id", league.id).eq("stage", stage);
      return { ok: false, error: error?.message ?? "Failed to create a qualifier." };
    }
    await fixtureForNode(supabase, node.id, {
      seasonId: league.id,
      stage,
      homeId: ranked[slot.hi],
      awayId: ranked[slot.lo],
      at,
      venue,
      matchday: 1,
    });
  }
  return { ok: true };
}

/**
 * Advances a league's whole lifecycle as far as results allow. Idempotent and
 * safe to call on every match finish.
 *
 *  1. Seed the cup / Champions League once the league table is final.
 *  2. Seed the FA Cup knockout once its group stage is complete.
 *  3. Schedule any bracket node whose two teams have now resolved (including
 *     both legs of a two-legged tie) — this is what makes brackets fill
 *     themselves after the phase-aa trigger writes a winner into a parent slot.
 *
 * Which stages a league runs comes from `standings_config.stages` (declared by
 * the migration / the admin draw buttons), plus any stage that already has
 * matches on the season.
 */
export async function runProgression(
  supabase: AnySupabase,
  seasonId: string,
  opts: { nextRoundAt?: string; venue?: string } = {}
): Promise<SeedResult> {
  // Callers pass whichever season the finished match belonged to; walk up to
  // the league that owns the lifecycle (a no-op post-migration, kept so any
  // straggler child season resolves correctly).
  const { data: given } = await supabase
    .from("seasons")
    .select("id, parent_season_id")
    .eq("id", seasonId)
    .maybeSingle();
  const rootId = (given?.parent_season_id as string | null) ?? seasonId;

  const { data: leagueRow } = await supabase
    .from("seasons")
    .select("*, sport:sports(slug)")
    .eq("id", rootId)
    .maybeSingle();
  const league = leagueRow as Season | null;
  if (!league) return { ok: false, error: "Season not found." };
  // Standalone tournaments (and friendlies containers) have no league
  // lifecycle to advance — their brackets are managed from /admin/tournaments.
  // Matches the pre-phase-bt behaviour, where only child competitions of a
  // league were ever auto-progressed.
  if (league.is_tournament || league.is_friendlies) {
    return { ok: true, message: "Standalone tournament — nothing to auto-advance." };
  }

  const { data: seasonMatchesRaw } = await supabase
    .from("matches")
    .select("*")
    .eq("season_id", league.id);
  const seasonMatches = (seasonMatchesRaw ?? []) as Match[];
  const leagueComplete = allFinished(seasonMatches.filter((m) => matchStage(m) === "league"));

  const anchor = (() => {
    if (opts.nextRoundAt && !Number.isNaN(new Date(opts.nextRoundAt).getTime())) return new Date(opts.nextRoundAt);
    const times = seasonMatches.map((m) => new Date(m.scheduled_at).getTime()).filter((t) => !Number.isNaN(t));
    const base = times.length > 0 ? new Date(Math.max(...times)) : new Date();
    base.setDate(base.getDate() + 7);
    base.setHours(16, 0, 0, 0);
    return base;
  })();
  const venue = opts.venue?.trim() || "TBD";
  const done: string[] = [];

  const stages = seasonCupStages(league, seasonMatches);

  // 1 + 2. Seed stages whose prerequisites are met. Super Cup stays a manual
  // admin action (setupSuperCup) — it needs a decided cup final AND a date.
  for (const stage of stages) {
    if (await hasStageBracket(supabase, league.id, stage)) continue;

    let res: SeedResult | null = null;
    if (stage === "cup" && leagueComplete) {
      res = await seedAghaCup(supabase, league, anchor, venue);
    } else if (stage === "champions_league" && leagueComplete) {
      res = await seedChampionsLeague(supabase, league, anchor, venue);
    } else if (stage === "fa_cup") {
      // The FA Cup runs independently of the league — its knockout unlocks as
      // soon as its own group stage finishes.
      res = await seedFaCupKnockout(supabase, league, anchor, venue);
    }
    if (res?.ok) done.push(`seeded the ${stageLabel(stage)}`);
  }

  // 3. Schedule bracket nodes whose feeders have resolved.
  const { data: nodes } = await supabase
    .from("tournament_nodes")
    .select("id, season_id, stage, round_number, team_a_id, team_b_id, match_id, leg2_match_id, two_legged")
    .eq("season_id", league.id);

  for (const node of (nodes ?? []) as {
    id: string;
    season_id: string;
    stage?: CompetitionStage | null;
    round_number: number;
    team_a_id: string | null;
    team_b_id: string | null;
    match_id: string | null;
    two_legged: boolean;
  }[]) {
    if (!node.team_a_id || !node.team_b_id || node.match_id) continue;
    const stage = node.stage ?? "league";

    const at = new Date(anchor);
    at.setDate(at.getDate() + (node.round_number - 1) * 7);

    if (node.two_legged) {
      await twoLeggedFixtures(
        supabase,
        { id: node.id, season_id: node.season_id, stage, team_a_id: node.team_a_id, team_b_id: node.team_b_id, round_number: node.round_number },
        at,
        venue
      );
      done.push(`scheduled both legs of a ${stageLabel(stage)} tie`);
    } else {
      await fixtureForNode(supabase, node.id, {
        seasonId: node.season_id,
        stage,
        homeId: node.team_a_id,
        awayId: node.team_b_id,
        at,
        venue,
        matchday: node.round_number,
      });
      done.push(`scheduled a ${stageLabel(stage)} fixture`);
    }
  }

  if (done.length === 0) {
    return {
      ok: true,
      message: leagueComplete
        ? "Nothing new to advance — everything is already seeded and scheduled."
        : "League still in progress — cup stages seed once the last fixture is finished.",
    };
  }
  return { ok: true, message: done.join("; ") + "." };
}
