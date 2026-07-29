/**
 * Competition seeding + lifecycle progression.
 *
 * Every function here takes an injected Supabase client instead of creating
 * one. That's the whole point: the same logic runs from an admin's session (a
 * button press) or from a service-role route (fire-and-forget when a match
 * finishes, whoever the scorer is). Server actions in
 * `app/admin/competitions/actions.ts` are thin wrappers over these.
 *
 * Football only — single fixture per bracket node. The basketball best-of-N
 * playoff series engine is deliberately NOT touched by anything in this file.
 */

import { computeStandings } from "@/lib/utils/standings";
import { crossOverSemifinals } from "@/lib/football/groupStage";
import type { Match, Season, Team } from "@/lib/supabase/types";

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

/** Ranked team ids (best first) from a season's standings. */
export async function rankedTeamIds(supabase: AnySupabase, season: Season): Promise<string[]> {
  const [{ data: teamRows }, { data: matchRows }] = await Promise.all([
    supabase.from("season_teams").select("team:teams(*)").eq("season_id", season.id),
    supabase
      .from("matches")
      .select("*")
      .eq("season_id", season.id)
      .neq("match_type", "friendly")
      .is("playoff_series_id", null),
  ]);
  const teams = (teamRows ?? [])
    .map((r: { team: unknown }) => firstOf(r.team as Team | Team[]))
    .filter((t: Team | undefined): t is Team => !!t && t.is_active !== false);
  const table = computeStandings({ teams, matches: (matchRows ?? []) as Match[], season });
  return table.map((row) => row.team_id);
}

/** True when every real fixture in a season is finished (and there is at least one). */
export function allFinished(matches: { status: string; match_type?: string | null; playoff_series_id?: string | null }[]): boolean {
  const real = matches.filter((m) => m.match_type !== "friendly" && !m.playoff_series_id);
  return real.length > 0 && real.every((m) => m.status === "finished");
}

/** Creates a fixture and links it to a bracket node. */
async function fixtureForNode(
  supabase: AnySupabase,
  nodeId: string,
  f: { seasonId: string; homeId: string; awayId: string; at: Date; venue: string; matchday: number }
): Promise<void> {
  const { data: match } = await supabase
    .from("matches")
    .insert({
      season_id: f.seasonId,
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
  node: { id: string; season_id: string; team_a_id: string; team_b_id: string; round_number: number },
  firstLegAt: Date,
  venue: string,
  daysBetweenLegs = 7
): Promise<void> {
  const leg2At = new Date(firstLegAt);
  leg2At.setDate(leg2At.getDate() + daysBetweenLegs);
  const base = { season_id: node.season_id, venue, status: "scheduled", match_type: "league", matchday: node.round_number };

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

/** True if the season already has a bracket. */
async function hasBracket(supabase: AnySupabase, seasonId: string): Promise<boolean> {
  const { count } = await supabase
    .from("tournament_nodes")
    .select("id", { count: "exact", head: true })
    .eq("season_id", seasonId);
  return (count ?? 0) > 0;
}

/** Refuses to (re)seed a competition that already has a played game. */
async function assertNothingPlayed(supabase: AnySupabase, seasonId: string): Promise<SeedResult> {
  const { data } = await supabase.from("matches").select("id, status").eq("season_id", seasonId);
  const played = (data ?? []).filter((m: { status: string }) => m.status !== "scheduled");
  if (played.length > 0) return { ok: false, error: `${played.length} game(s) already played — it can't be reseeded.` };
  const stale = (data ?? []).map((m: { id: string }) => m.id);
  if (stale.length > 0) await supabase.from("matches").delete().in("id", stale);
  await supabase.from("tournament_nodes").delete().eq("season_id", seasonId);
  return { ok: true };
}

/** Registers teams into a season (no-op for ones already registered). */
async function enrol(supabase: AnySupabase, seasonId: string, teamIds: string[]): Promise<void> {
  await supabase
    .from("season_teams")
    .upsert(teamIds.map((team_id) => ({ season_id: seasonId, team_id })), {
      onConflict: "season_id,team_id",
      ignoreDuplicates: true,
    });
}

/**
 * A simple 4-team knockout: two semifinals feeding one final. Used by the Agha
 * Cup (randomised top 4) and the FA Cup knockout (cross-over from groups).
 * Semi at position 0 fills the final's A slot, position 1 fills B — matching
 * the phase-aa trigger's even/odd rule.
 */
async function seedFourTeamKnockout(
  supabase: AnySupabase,
  seasonId: string,
  pairs: [string, string][],
  at: Date,
  venue: string
): Promise<SeedResult> {
  const { data: finalNode, error } = await supabase
    .from("tournament_nodes")
    .insert({ season_id: seasonId, round_number: 2, position: 0 })
    .select("id")
    .single();
  if (error || !finalNode) return { ok: false, error: error?.message ?? "Failed to create the final." };

  for (let i = 0; i < pairs.length; i++) {
    const [a, b] = pairs[i];
    const { data: semi, error: semiErr } = await supabase
      .from("tournament_nodes")
      .insert({
        season_id: seasonId,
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
      await supabase.from("tournament_nodes").delete().eq("season_id", seasonId);
      return { ok: false, error: semiErr?.message ?? "Failed to create a semifinal." };
    }
    await fixtureForNode(supabase, semi.id, { seasonId, homeId: a, awayId: b, at, venue, matchday: 1 });
  }
  return { ok: true };
}

/** Finds a linked child season by competition_kind, creating it (empty) if missing. */
async function findOrCreateChild(
  supabase: AnySupabase,
  league: Season,
  kind: "cup" | "champions_league" | "super_cup",
  namePrefix: string
): Promise<{ id: string } | null> {
  const { data: existing } = await supabase
    .from("seasons")
    .select("id")
    .eq("parent_season_id", league.id)
    .eq("competition_kind", kind)
    .maybeSingle();
  if (existing?.id) return existing;

  const { data: created, error } = await supabase
    .from("seasons")
    .insert({
      name: `${namePrefix} · ${league.name}`,
      sport_id: league.sport_id,
      school_id: league.school_id ?? null,
      start_date: league.start_date,
      end_date: league.end_date,
      is_active: true,
      is_tournament: true,
      competition_kind: kind,
      parent_season_id: league.id,
      standings_config: { points_win: 0, points_draw: 0, points_loss: 0 },
      playoff_format: "best_of_3", // ignored for football; column is NOT NULL
    })
    .select("id")
    .single();
  if (error || !created) return null;
  return created;
}

/** Agha Cup — randomised single-elim knockout of the league's top 4. Creates
 *  the cup season on first run if it doesn't exist yet (an admin can press
 *  "Draw" without pre-provisioning a season). */
export async function seedAghaCup(
  supabase: AnySupabase,
  league: Season,
  at: Date,
  venue: string
): Promise<SeedResult> {
  const ranked = await rankedTeamIds(supabase, league);
  if (ranked.length < 4) return { ok: false, error: "Need at least 4 ranked teams to seed the Agha Cup." };

  const cup = await findOrCreateChild(supabase, league, "cup", "Agha Cup");
  if (!cup) return { ok: false, error: "Could not resolve the Agha Cup season." };

  const guard = await assertNothingPlayed(supabase, cup.id);
  if (!guard.ok) return guard;

  const draw = shuffle(ranked.slice(0, 4));
  await enrol(supabase, cup.id, draw);
  return seedFourTeamKnockout(supabase, cup.id, [[draw[0], draw[1]], [draw[2], draw[3]]], at, venue);
}

/**
 * FA Cup knockout — cross-over semifinals seeded from the finished group
 * tables (A1 v B2, B1 v A2), so the group winners can only meet in the final.
 * Group fixtures live in the same season, so the knockout nodes are added
 * alongside them rather than wiping anything.
 */
export async function seedFaCupKnockout(
  supabase: AnySupabase,
  cup: Season,
  at: Date,
  venue: string
): Promise<SeedResult> {
  const [{ data: regRows }, { data: cupMatches }] = await Promise.all([
    supabase.from("season_teams").select("group_label, team:teams(*)").eq("season_id", cup.id),
    supabase.from("matches").select("*").eq("season_id", cup.id),
  ]);

  const teamsByGroup = new Map<string, Team[]>();
  for (const r of (regRows ?? []) as { group_label: string | null; team: unknown }[]) {
    const t = firstOf(r.team as Team | Team[]);
    if (!t || !r.group_label) continue;
    if (!teamsByGroup.has(r.group_label)) teamsByGroup.set(r.group_label, []);
    teamsByGroup.get(r.group_label)!.push(t);
  }
  if (teamsByGroup.size < 2) return { ok: false, error: "No group stage has been drawn yet." };

  const matches = (cupMatches ?? []) as Match[];

  const standings: Record<string, string[]> = {};
  for (const [label, teams] of teamsByGroup) {
    const ids = new Set(teams.map((t) => t.id));
    const within = matches.filter((m) => ids.has(m.home_team_id) && ids.has(m.away_team_id));
    if (within.length === 0 || !within.every((m) => m.status === "finished")) {
      return { ok: false, error: "Group stage isn't finished yet." };
    }
    standings[label] = computeStandings({ teams, matches: within, season: cup }).map((r) => r.team_id);
  }

  const seeded = crossOverSemifinals(standings, 2);
  if (seeded.length < 4) return { ok: false, error: "Couldn't resolve four qualifiers from the groups." };

  // crossOverSemifinals returns [A1, B2, B1, A2] — consecutive pairs are ties.
  const pairs: [string, string][] = [
    [seeded[0].teamId, seeded[1].teamId],
    [seeded[2].teamId, seeded[3].teamId],
  ];
  return seedFourTeamKnockout(supabase, cup.id, pairs, at, venue);
}

// Champions League qualifying layout — see the phase-BH note: odd positions so
// winners land in each semifinal's B slot, leaving A for the league finisher.
const CL_QUALIFIERS = [
  { position: 1, hi: 2, lo: 4, semiPosition: 0 }, // 3rd v 5th → semi 1
  { position: 3, hi: 3, lo: 5, semiPosition: 1 }, // 4th v 6th → semi 2
];

/** Champions League — top 2 into two-legged semis, 3v5 / 4v6 qualifiers. */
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

  const cl = await findOrCreateChild(supabase, league, "champions_league", "Champions League");
  if (!cl) return { ok: false, error: "Could not resolve the Champions League season." };

  const guard = await assertNothingPlayed(supabase, cl.id);
  if (!guard.ok) return guard;

  await enrol(supabase, cl.id, ranked.slice(0, 6));

  const { data: finalNode, error: finalErr } = await supabase
    .from("tournament_nodes")
    .insert({ season_id: cl.id, round_number: 3, position: 0 })
    .select("id")
    .single();
  if (finalErr || !finalNode) return { ok: false, error: finalErr?.message ?? "Failed to create the final." };

  const semiIdByPosition = new Map<number, string>();
  for (const position of [0, 1]) {
    const { data: semi, error } = await supabase
      .from("tournament_nodes")
      .insert({
        season_id: cl.id,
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
      await supabase.from("tournament_nodes").delete().eq("season_id", cl.id);
      return { ok: false, error: error?.message ?? "Failed to create a semifinal." };
    }
    semiIdByPosition.set(position, semi.id);
  }

  for (const slot of CL_QUALIFIERS) {
    const { data: node, error } = await supabase
      .from("tournament_nodes")
      .insert({
        season_id: cl.id,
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
      await supabase.from("tournament_nodes").delete().eq("season_id", cl.id);
      return { ok: false, error: error?.message ?? "Failed to create a qualifier." };
    }
    await fixtureForNode(supabase, node.id, {
      seasonId: cl.id,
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
 */
export async function runProgression(
  supabase: AnySupabase,
  seasonId: string,
  opts: { nextRoundAt?: string; venue?: string } = {}
): Promise<SeedResult> {
  // Callers pass whichever season the finished match belonged to; walk up to
  // the league that owns the lifecycle.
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

  const { data: leagueMatches } = await supabase
    .from("matches")
    .select("id, status, scheduled_at, match_type, playoff_series_id")
    .eq("season_id", league.id);
  const fixtures = (leagueMatches ?? []) as {
    status: string;
    scheduled_at: string;
    match_type?: string | null;
    playoff_series_id?: string | null;
  }[];
  const leagueComplete = allFinished(fixtures);

  const anchor = (() => {
    if (opts.nextRoundAt && !Number.isNaN(new Date(opts.nextRoundAt).getTime())) return new Date(opts.nextRoundAt);
    const times = fixtures.map((m) => new Date(m.scheduled_at).getTime()).filter((t) => !Number.isNaN(t));
    const base = times.length > 0 ? new Date(Math.max(...times)) : new Date();
    base.setDate(base.getDate() + 7);
    base.setHours(16, 0, 0, 0);
    return base;
  })();
  const venue = opts.venue?.trim() || "TBD";
  const done: string[] = [];

  const { data: childRows } = await supabase
    .from("seasons")
    .select("*")
    .eq("parent_season_id", league.id);
  const children = (childRows ?? []) as Season[];

  // 1 + 2. Seed child competitions whose prerequisites are met.
  for (const child of children) {
    if (await hasBracket(supabase, child.id)) continue;

    let res: SeedResult | null = null;
    if (child.competition_kind === "cup" && leagueComplete) {
      res = await seedAghaCup(supabase, league, anchor, venue);
    } else if (child.competition_kind === "champions_league" && leagueComplete) {
      res = await seedChampionsLeague(supabase, league, anchor, venue);
    } else if (child.competition_kind === "fa_cup") {
      // The FA Cup runs independently of the league — its knockout unlocks as
      // soon as its own group stage finishes.
      res = await seedFaCupKnockout(supabase, child, anchor, venue);
    }
    if (res?.ok) done.push(`seeded ${child.name}`);
  }

  // 3. Schedule bracket nodes whose feeders have resolved.
  for (const child of children) {
    const { data: nodes } = await supabase
      .from("tournament_nodes")
      .select("id, season_id, round_number, team_a_id, team_b_id, match_id, leg2_match_id, two_legged")
      .eq("season_id", child.id);

    for (const node of (nodes ?? []) as {
      id: string;
      season_id: string;
      round_number: number;
      team_a_id: string | null;
      team_b_id: string | null;
      match_id: string | null;
      two_legged: boolean;
    }[]) {
      if (!node.team_a_id || !node.team_b_id || node.match_id) continue;

      const at = new Date(anchor);
      at.setDate(at.getDate() + (node.round_number - 1) * 7);

      if (node.two_legged) {
        await twoLeggedFixtures(
          supabase,
          { id: node.id, season_id: node.season_id, team_a_id: node.team_a_id, team_b_id: node.team_b_id, round_number: node.round_number },
          at,
          venue
        );
        done.push(`scheduled both legs of a ${child.name} tie`);
      } else {
        await fixtureForNode(supabase, node.id, {
          seasonId: node.season_id,
          homeId: node.team_a_id,
          awayId: node.team_b_id,
          at,
          venue,
          matchday: node.round_number,
        });
        done.push(`scheduled a ${child.name} fixture`);
      }
    }
  }

  if (done.length === 0) {
    return {
      ok: true,
      message: leagueComplete
        ? "Nothing new to advance — everything is already seeded and scheduled."
        : "League still in progress — child competitions seed once the last fixture is finished.",
    };
  }
  return { ok: true, message: done.join("; ") + "." };
}
