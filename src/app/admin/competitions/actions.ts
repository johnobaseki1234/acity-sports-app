"use server";

import { createClient } from "@/lib/supabase/server";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";
import { revalidatePath } from "next/cache";
import { computeStandings } from "@/lib/utils/standings";
import { generateDoubleRoundRobin, matchweekCount, pairingKey } from "@/lib/football/roundRobin";
import { drawGroups, generateGroupStage } from "@/lib/football/groupStage";
import { seedAghaCup, seedChampionsLeague, runProgression } from "@/lib/competitions/seeding";
import type { Match, Season, Team } from "@/lib/supabase/types";

export type CompetitionResult = { ok: true; message?: string } | { ok: false; error: string };

function firstOf<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v ?? undefined;
}

type SupabaseServer = Awaited<ReturnType<typeof createClient>>;
type LoadedLeague =
  | { ok: false; error: string }
  | { ok: true; season: Season; supabase: SupabaseServer; userId: string };

/**
 * Loads a league season, optionally restricted to specific sports. The
 * round-robin scheduler itself is sport-agnostic — a basketball league and a
 * football league both want "everyone plays everyone twice" — so fixture
 * generation allows both. Cup/knockout stages stay football-only, since those
 * flows encode football-specific competition lineage.
 */
async function loadLeagueSeason(
  seasonId: string,
  allowedSports: string[] = ["football"]
): Promise<LoadedLeague> {
  // Every competition generator (fixtures, group draw, cup/CL seeding, super
  // cup) funnels through here, so one guard covers the lot.
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase, userId } = admin.ctx;
  const { data } = await supabase
    .from("seasons")
    .select("*, sport:sports(slug, name)")
    .eq("id", seasonId)
    .single();
  const season = data as (Season & { sport?: { slug: string; name: string } }) | null;
  if (!season) return { ok: false, error: "Season not found." };
  const slug = firstOf(season.sport as { slug: string } | { slug: string }[] | undefined)?.slug;
  if (!slug || !allowedSports.includes(slug)) {
    const label = allowedSports.join(" or ");
    return { ok: false, error: `This is only for ${label} leagues.` };
  }
  if (season.is_tournament) return { ok: false, error: "Pick the league season, not a cup/tournament." };
  if (season.is_friendlies) return { ok: false, error: "Friendlies containers have no league schedule." };
  return { ok: true, season, supabase, userId };
}

const loadFootballLeague = (seasonId: string) => loadLeagueSeason(seasonId, ["football"]);

/**
 * Generates a full double round-robin for a league — every team plays every
 * other twice (home + away) across the right number of matchweeks, in a
 * randomised order. FINISHED matches are preserved (results kept, only their
 * matchweek relabelled to the new schedule); unplayed league fixtures are
 * replaced. Never touches friendlies or playoff/cup games — the
 * `playoff_series_id` filter below is what keeps basketball's best-of-N series
 * out of scope.
 */
export async function generateLeagueFixtures(input: {
  seasonId: string;
  startDate: string;
  daysBetweenWeeks?: number;
}): Promise<CompetitionResult> {
  const loaded = await loadLeagueSeason(input.seasonId, ["football", "basketball"]);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const { season, supabase, userId } = loaded;

  if (!input.startDate || Number.isNaN(new Date(input.startDate).getTime())) {
    return { ok: false, error: "Set a valid start date." };
  }
  const gap = input.daysBetweenWeeks && input.daysBetweenWeeks > 0 ? input.daysBetweenWeeks : 7;

  const { data: teamRows } = await supabase
    .from("season_teams")
    .select("team:teams(id, is_active)")
    .eq("season_id", season.id);
  const teamIds = (teamRows ?? [])
    .map((r) => firstOf(r.team as { id: string; is_active: boolean } | { id: string; is_active: boolean }[]))
    .filter((t): t is { id: string; is_active: boolean } => !!t && t.is_active !== false)
    .map((t) => t.id);
  if (teamIds.length < 2) return { ok: false, error: "Enrol at least 2 active teams first." };

  // Existing league fixtures (exclude friendlies + any playoff/cup-linked games).
  const { data: existing } = await supabase
    .from("matches")
    .select("id, home_team_id, away_team_id, status, match_type, playoff_series_id")
    .eq("season_id", season.id);
  const leagueMatches = (existing ?? []).filter(
    (m) => m.match_type !== "friendly" && !m.playoff_series_id
  );
  const finished = leagueMatches.filter((m) => m.status === "finished");
  const unplayed = leagueMatches.filter((m) => m.status !== "finished");

  const fixtures = generateDoubleRoundRobin(teamIds, { randomize: true });
  const roundByPair = new Map<string, number>();
  for (const f of fixtures) roundByPair.set(pairingKey(f.homeId, f.awayId), f.round);

  // Relabel each preserved finished match to its slot in the new schedule.
  const consumedPairs = new Set<string>();
  for (const m of finished) {
    const key = pairingKey(m.home_team_id, m.away_team_id);
    const round = roundByPair.get(key);
    consumedPairs.add(key);
    if (round) {
      await supabase.from("matches").update({ matchday: round }).eq("id", m.id);
    }
  }

  // Replace all unplayed league fixtures with the freshly generated ones.
  const unplayedIds = unplayed.map((m) => m.id as string);
  if (unplayedIds.length > 0) {
    await supabase.from("matches").delete().in("id", unplayedIds);
  }

  const start = new Date(input.startDate);
  const toInsert = fixtures
    .filter((f) => !consumedPairs.has(pairingKey(f.homeId, f.awayId)))
    .map((f) => {
      const when = new Date(start);
      when.setDate(when.getDate() + (f.round - 1) * gap);
      when.setHours(16, 0, 0, 0);
      return {
        season_id: season.id,
        home_team_id: f.homeId,
        away_team_id: f.awayId,
        scheduled_at: when.toISOString(),
        venue: "TBD",
        matchday: f.round,
        status: "scheduled" as const,
        match_type: "league" as const,
      };
    });
  if (toInsert.length > 0) {
    const { error } = await supabase.from("matches").insert(toInsert);
    if (error) return { ok: false, error: error.message };
  }

  const weeks = matchweekCount(teamIds.length);
  await supabase.from("seasons").update({ regular_season_matchweeks: weeks }).eq("id", season.id);

  await auditLog(userId, "competition.generate_fixtures", { type: "season", id: season.id, label: season.name }, {
    fixtures: fixtures.length,
    weeks,
    finished_preserved: finished.length,
    unplayed_replaced: unplayed.length,
  });
  revalidatePath(`/admin/seasons/${season.id}`);
  revalidatePath("/admin/matches", "layout");
  return {
    ok: true,
    message: `${fixtures.length} fixtures across ${weeks} matchweeks — ${finished.length} finished result(s) preserved.`,
  };
}

/**
 * Draws an FA Cup group stage: splits the parent league's teams into groups
 * and generates a SINGLE round-robin inside each (every team plays the others
 * once). Built for Ashesi's AFA — 6 teams, 2 groups of 3, 2 games each.
 *
 * Re-runnable by design: a re-draw reshuffles the groups and regenerates the
 * fixtures, but refuses outright once any group game has been played, so a
 * live competition can never be reshuffled underneath itself.
 */
export async function drawGroupStage(input: {
  /** The cup season (competition_kind 'fa_cup'). */
  seasonId: string;
  groupCount?: number;
  startDate: string;
  daysBetweenRounds?: number;
  venue?: string;
}): Promise<CompetitionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { data } = await supabase
    .from("seasons")
    .select("*, sport:sports(slug)")
    .eq("id", input.seasonId)
    .single();
  const season = data as (Season & { sport?: { slug: string } }) | null;
  if (!season) return { ok: false, error: "Season not found." };
  if (season.competition_kind !== "fa_cup") {
    return { ok: false, error: "This is only for FA Cup (group-stage) competitions." };
  }
  if (!season.parent_season_id) {
    return { ok: false, error: "This cup isn't linked to a parent league — no team pool to draw from." };
  }
  if (!input.startDate || Number.isNaN(new Date(input.startDate).getTime())) {
    return { ok: false, error: "Set a valid first-round date." };
  }
  const groupCount = input.groupCount && input.groupCount >= 2 ? input.groupCount : 2;
  const gap = input.daysBetweenRounds && input.daysBetweenRounds > 0 ? input.daysBetweenRounds : 7;

  // Guard: never reshuffle a group stage that's already underway.
  const { data: existingMatches } = await supabase
    .from("matches")
    .select("id, status")
    .eq("season_id", season.id);
  const played = (existingMatches ?? []).filter((m) => m.status !== "scheduled");
  if (played.length > 0) {
    return {
      ok: false,
      error: `${played.length} group game(s) already in progress or finished — the draw can't be redone.`,
    };
  }

  // Team pool comes from the parent league's registrations.
  const { data: poolRows } = await supabase
    .from("season_teams")
    .select("team:teams(id, is_active)")
    .eq("season_id", season.parent_season_id);
  const teamIds = (poolRows ?? [])
    .map((r) => firstOf(r.team as { id: string; is_active: boolean } | { id: string; is_active: boolean }[]))
    .filter((t): t is { id: string; is_active: boolean } => !!t && t.is_active !== false)
    .map((t) => t.id);
  if (teamIds.length < groupCount * 2) {
    return { ok: false, error: `Need at least ${groupCount * 2} active teams in the parent league.` };
  }

  const groups = drawGroups(teamIds, groupCount, { randomize: true });

  // Re-register every team into the cup with its new group label. Clearing
  // first keeps a re-draw from leaving a team in a group it no longer plays in.
  await supabase.from("season_teams").delete().eq("season_id", season.id);
  const registrations = Object.entries(groups).flatMap(([group_label, ids]) =>
    ids.map((team_id) => ({ season_id: season.id, team_id, group_label }))
  );
  const { error: regError } = await supabase.from("season_teams").insert(registrations);
  if (regError) return { ok: false, error: regError.message };

  // Wipe the old (all-unplayed, per the guard above) fixtures and rebuild.
  const oldIds = (existingMatches ?? []).map((m) => m.id as string);
  if (oldIds.length > 0) await supabase.from("matches").delete().in("id", oldIds);

  const fixtures = generateGroupStage(groups, { randomize: true });
  const start = new Date(input.startDate);
  const toInsert = fixtures.map((f) => {
    const when = new Date(start);
    when.setDate(when.getDate() + (f.round - 1) * gap);
    when.setHours(16, 0, 0, 0);
    return {
      season_id: season.id,
      home_team_id: f.homeId,
      away_team_id: f.awayId,
      scheduled_at: when.toISOString(),
      venue: input.venue?.trim() || "TBD",
      matchday: f.round,
      status: "scheduled" as const,
      match_type: "league" as const,
    };
  });
  if (toInsert.length > 0) {
    const { error } = await supabase.from("matches").insert(toInsert);
    if (error) return { ok: false, error: error.message };
  }

  const rounds = Math.max(...fixtures.map((f) => f.round), 0);
  await supabase.from("seasons").update({ regular_season_matchweeks: rounds }).eq("id", season.id);

  await auditLog(admin.ctx.userId, "competition.draw_groups", { type: "season", id: season.id, label: season.name }, {
    groupCount,
    fixtures: fixtures.length,
    rounds,
  });
  revalidatePath(`/admin/seasons/${season.id}`, "layout");
  revalidatePath("/admin/matches", "layout");
  const shape = Object.entries(groups)
    .map(([g, ids]) => `${g}:${ids.length}`)
    .join(" · ");
  return {
    ok: true,
    message: `Drawn ${groupCount} groups (${shape}) — ${fixtures.length} group games across ${rounds} rounds.`,
  };
}

/** The league's current top-N team ids by standings (best first). */
async function leagueStandingIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  season: Season
): Promise<string[]> {
  const [{ data: teamRows }, { data: matchRows }] = await Promise.all([
    supabase.from("season_teams").select("team:teams(*)").eq("season_id", season.id),
    supabase.from("matches").select("*").eq("season_id", season.id).neq("match_type", "friendly").is("playoff_series_id", null),
  ]);
  const teams = (teamRows ?? [])
    .map((r) => firstOf(r.team as Team | Team[]))
    .filter((t): t is Team => !!t && t.is_active !== false);
  const table = computeStandings({ teams, matches: (matchRows ?? []) as Match[], season });
  return table.map((row) => row.team_id);
}

/**
 * Agha Cup — single-elimination knockout of the league's top 4, with a
 * RANDOMISED semifinal draw. Thin wrapper: all the actual seeding logic lives
 * in `lib/competitions/seeding.ts` so it can also run from the service-role
 * sync route (a School_Scorer finishing a match can't write tournament_nodes
 * directly — admin-only RLS — but the route can).
 */
export async function generateAghaCup(input: {
  leagueSeasonId: string;
  round1At: string;
  venue: string;
}): Promise<CompetitionResult> {
  const loaded = await loadFootballLeague(input.leagueSeasonId);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const { season, supabase, userId } = loaded;

  const res = await seedAghaCup(supabase, season, new Date(input.round1At), input.venue);
  if (!res.ok) return res;

  await auditLog(userId, "competition.seed_agha_cup", { type: "season", id: season.id, label: season.name });
  revalidatePath(`/admin/seasons/${season.id}`);
  revalidatePath("/admin/matches", "layout");
  return { ok: true, message: "Agha Cup drawn — semifinals randomised from the top 4." };
}

/**
 * Seeds Ashesi's Champions League off the finished league table: top 2 go
 * straight to two-legged semifinals, 3rd–6th play single qualifying games for
 * the remaining two places, and the final is a single match. Thin wrapper —
 * see generateAghaCup's note on why the logic lives in lib/competitions/seeding.ts.
 */
export async function generateChampionsLeague(input: {
  leagueSeasonId: string;
  round1At: string;
  venue?: string;
}): Promise<CompetitionResult> {
  const loaded = await loadLeagueSeason(input.leagueSeasonId, ["football"]);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const { season, supabase, userId } = loaded;

  if (!input.round1At || Number.isNaN(new Date(input.round1At).getTime())) {
    return { ok: false, error: "Set a valid qualifying-round date." };
  }

  const res = await seedChampionsLeague(supabase, season, new Date(input.round1At), input.venue ?? "TBD");
  if (!res.ok) return res;

  await auditLog(userId, "competition.seed_champions_league", { type: "season", id: season.id, label: season.name });
  revalidatePath(`/admin/seasons/${season.id}`, "layout");
  revalidatePath("/admin/matches", "layout");
  return {
    ok: true,
    message: "Champions League seeded — top 2 into two-legged semifinals, 3v5 and 4v6 qualifiers scheduled.",
  };
}

/**
 * Advances a league's whole competition lifecycle as far as results allow —
 * seeds the cup / Champions League once the table is final, seeds an FA Cup
 * knockout once its group stage finishes, and schedules any bracket tie whose
 * teams have resolved. Thin wrapper over `runProgression`; the "Advance
 * competitions" button and the service-role sync route (called automatically
 * from the scorer console) both end up here.
 */
export async function syncCompetitionProgression(input: {
  /** Any season in the lineage — a finished cup game resolves up to its league. */
  leagueSeasonId: string;
  nextRoundAt?: string;
  venue?: string;
}): Promise<CompetitionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const res = await runProgression(admin.ctx.supabase, input.leagueSeasonId, {
    nextRoundAt: input.nextRoundAt,
    venue: input.venue,
  });
  await auditLog(admin.ctx.userId, "competition.sync_progression", { type: "season", id: input.leagueSeasonId }, {
    ok: res.ok,
    message: "message" in res ? res.message : ("error" in res ? res.error : undefined),
  });
  revalidatePath("/admin/seasons", "layout");
  revalidatePath("/admin/matches", "layout");
  return res;
}

/**
 * Determines and schedules the ACLF Super Cup: a SINGLE match between the
 * league champion and the Agha Cup champion. If they're the same team, the
 * opponent becomes the Agha Cup runner-up. No series.
 */
export async function setupSuperCup(input: {
  leagueSeasonId: string;
  scheduledAt: string;
  venue: string;
}): Promise<CompetitionResult> {
  const loaded = await loadFootballLeague(input.leagueSeasonId);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const { season, supabase, userId } = loaded;

  if (!input.scheduledAt || Number.isNaN(new Date(input.scheduledAt).getTime())) {
    return { ok: false, error: "Set a valid date & time." };
  }

  const ranked = await leagueStandingIds(supabase, season);
  const leagueChampion = ranked[0];
  if (!leagueChampion) return { ok: false, error: "No league standings yet — play some matches first." };

  // Agha Cup champion + runner-up from the cup final.
  const { data: cup } = await supabase
    .from("seasons")
    .select("id")
    .eq("parent_season_id", season.id)
    .eq("competition_kind", "cup")
    .maybeSingle();
  if (!cup) return { ok: false, error: "Generate and complete the Agha Cup first." };

  const { data: nodes } = await supabase
    .from("tournament_nodes")
    .select("round_number, team_a_id, team_b_id, match:matches(status, home_team_id, away_team_id, home_score, away_score)")
    .eq("season_id", cup.id)
    .order("round_number", { ascending: false });
  const finalNode = (nodes ?? [])[0];
  type FinalMatch = { status: string; home_team_id: string; away_team_id: string; home_score: number; away_score: number };
  const finalMatch = firstOf(finalNode?.match as FinalMatch | FinalMatch[] | undefined);
  if (!finalNode || !finalMatch || finalMatch.status !== "finished") {
    return { ok: false, error: "The Agha Cup final hasn't been decided yet." };
  }
  const cupChampion =
    finalMatch.home_score > finalMatch.away_score ? finalMatch.home_team_id : finalMatch.away_team_id;
  const cupRunnerUp =
    finalMatch.home_score > finalMatch.away_score ? finalMatch.away_team_id : finalMatch.home_team_id;

  // Same-team rule: champion of both → play the cup runner-up instead.
  const opponent = leagueChampion === cupChampion ? cupRunnerUp : cupChampion;
  if (!opponent) return { ok: false, error: "Could not resolve the Super Cup opponent." };
  if (opponent === leagueChampion) {
    return { ok: false, error: "Super Cup participants resolved to the same team — check cup results." };
  }

  // Find or create the super-cup season + its single match.
  const { data: existingSuper } = await supabase
    .from("seasons")
    .select("id")
    .eq("parent_season_id", season.id)
    .eq("competition_kind", "super_cup")
    .maybeSingle();

  let superSeasonId = existingSuper?.id as string | undefined;
  if (!superSeasonId) {
    const { data: created, error } = await supabase
      .from("seasons")
      .insert({
        name: `Super Cup · ${season.name}`,
        sport_id: season.sport_id,
        school_id: season.school_id ?? null,
        start_date: season.start_date,
        end_date: season.end_date,
        is_active: true,
        is_tournament: true,
        competition_kind: "super_cup",
        parent_season_id: season.id,
        standings_config: { points_win: 0, points_draw: 0, points_loss: 0 },
        playoff_format: "best_of_3",
      })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: error?.message ?? "Failed to create Super Cup." };
    superSeasonId = created.id;
  }
  if (!superSeasonId) return { ok: false, error: "Could not resolve the Super Cup season." };

  // Reset any prior unplayed super-cup match, then create the single decider.
  const { data: priorMatches } = await supabase
    .from("matches")
    .select("id, status")
    .eq("season_id", superSeasonId);
  const played = (priorMatches ?? []).filter((m) => m.status !== "scheduled");
  if (played.length > 0) {
    return { ok: false, error: "The Super Cup match has already been played." };
  }
  const priorIds = (priorMatches ?? []).map((m) => m.id as string);
  if (priorIds.length > 0) await supabase.from("matches").delete().in("id", priorIds);

  await supabase.from("season_teams").upsert(
    [leagueChampion, opponent].map((team_id) => ({ season_id: superSeasonId, team_id })),
    { onConflict: "season_id,team_id", ignoreDuplicates: true }
  );

  const { error: matchError } = await supabase.from("matches").insert({
    season_id: superSeasonId,
    home_team_id: leagueChampion,
    away_team_id: opponent,
    scheduled_at: new Date(input.scheduledAt).toISOString(),
    venue: input.venue || "TBD",
    status: "scheduled",
    match_type: "tournament",
  });
  if (matchError) return { ok: false, error: matchError.message };

  await auditLog(userId, "competition.setup_super_cup", { type: "season", id: superSeasonId, label: `Super Cup · ${season.name}` }, {
    league_champion: leagueChampion,
    opponent,
  });
  revalidatePath(`/admin/seasons/${season.id}`);
  revalidatePath(`/tournaments/${superSeasonId}`);
  return { ok: true, message: "Super Cup fixture created." };
}
