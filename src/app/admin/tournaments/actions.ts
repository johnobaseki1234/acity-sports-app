"use server";

import { createClient } from "@/lib/supabase/server";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";
import { revalidatePath } from "next/cache";
import { planBracket, type BracketSize, BRACKET_SIZES } from "@/lib/tournaments/bracket";
import { isBestOf, type BestOf } from "@/lib/basketball/playoffSeries";

export type BracketActionResult = { ok: true } | { ok: false; error: string };

function firstOf<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v ?? undefined;
}

/**
 * Creates a standalone tournament — a season flagged `is_tournament`, so it
 * can be seeded from teams across ANY school and is excluded from the public
 * Standings tab / league picker. Deliberately minimal (name, sport, optional
 * single school, date window): a knockout event doesn't need matchweeks,
 * squad-size, or a playoff-format setting the way a real league does.
 */
export async function createTournament(input: {
  name: string;
  sportId: string;
  schoolId: string | null;
  startDate: string;
  endDate: string;
}): Promise<{ ok: true; seasonId: string } | { ok: false; error: string }> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Give the tournament a name." };
  if (!input.sportId) return { ok: false, error: "Pick a sport." };
  if (!input.startDate || !input.endDate) return { ok: false, error: "Set a start and end date." };

  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { data, error } = await supabase
    .from("seasons")
    .insert({
      name,
      sport_id: input.sportId,
      school_id: input.schoolId,
      start_date: input.startDate,
      end_date: input.endDate,
      is_active: true,
      is_tournament: true,
      standings_config: { points_win: 0, points_draw: 0, points_loss: 0 }, // unused by a knockout event
      playoff_format: "best_of_3",
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Failed to create tournament." };

  await auditLog(admin.ctx.userId, "tournament.create", { type: "season", id: data.id, label: name });
  revalidatePath("/admin/tournaments", "layout");
  return { ok: true, seasonId: data.id };
}

/**
 * Generates the full single-elimination tree for a season: round-1 nodes with
 * the seeded teams, later rounds as empty placeholders pre-linked via
 * parent_node_id, real fixtures created for every playable round-1 matchup,
 * and byes pre-advanced. Regenerating replaces the season's existing bracket
 * (only allowed while no bracket match has been played).
 */
export async function generateBracket(input: {
  seasonId: string;
  size: BracketSize;
  /** Team ids in seed order — index 0 is seed 1. May be shorter than size (byes). */
  seededTeamIds: string[];
  /** ISO datetime for round-1 kick-offs. */
  round1At: string;
  venue: string;
  /** Basketball only: best-of-N series length for every matchup. Ignored for
   *  other sports, which keep the single-game-per-node model. */
  bestOf?: BestOf;
}): Promise<BracketActionResult> {
  const { seasonId, size, seededTeamIds, round1At, venue } = input;
  if (!BRACKET_SIZES.includes(size)) return { ok: false, error: "Bracket size must be 4, 8 or 16." };
  if (!seasonId) return { ok: false, error: "Pick a tournament (league) first." };
  if (!round1At || Number.isNaN(new Date(round1At).getTime())) {
    return { ok: false, error: "Set a valid round-1 date & time." };
  }

  let plan;
  try {
    plan = planBracket(size, seededTeamIds);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Invalid bracket setup." };
  }

  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  // Basketball playoffs use best-of-N SERIES; every other sport keeps one game
  // per node. Detect the sport up front to branch the generation.
  const { data: seasonRow } = await supabase
    .from("seasons")
    .select("id, sport:sports(slug)")
    .eq("id", seasonId)
    .single();
  const sportSlug = firstOf(seasonRow?.sport as { slug: string }[] | { slug: string } | null)?.slug;
  const isBasketball = sportSlug === "basketball";
  const bestOf: BestOf = isBasketball ? (input.bestOf && isBestOf(input.bestOf) ? input.bestOf : 5) : 5;

  // Guard: never wipe a bracket that already has results on the board.
  const { data: existing } = await supabase
    .from("tournament_nodes")
    .select("match_id")
    .eq("season_id", seasonId)
    .not("match_id", "is", null);
  if (existing && existing.length > 0) {
    const ids = existing.map((n) => n.match_id as string);
    const { count } = await supabase
      .from("matches")
      .select("id", { count: "exact", head: true })
      .in("id", ids)
      .neq("status", "scheduled");
    if (count && count > 0) {
      return {
        ok: false,
        error: "This tournament's bracket already has matches in progress or finished — it can't be regenerated.",
      };
    }
    // Clean, unplayed regeneration: remove the old scheduled fixtures too.
    await supabase.from("matches").delete().in("id", ids).eq("status", "scheduled");
  }

  // Basketball: also block/clean unplayed series games from a prior bracket.
  const { data: priorSeries } = await supabase
    .from("playoff_series")
    .select("id")
    .eq("season_id", seasonId);
  const priorSeriesIds = (priorSeries ?? []).map((s) => s.id as string);
  if (priorSeriesIds.length > 0) {
    const { data: seriesGames } = await supabase
      .from("matches")
      .select("id, status")
      .in("playoff_series_id", priorSeriesIds);
    const played = (seriesGames ?? []).filter((m) => m.status !== "scheduled");
    if (played.length > 0) {
      return {
        ok: false,
        error: "This tournament's playoff series already have games in progress or finished — it can't be regenerated.",
      };
    }
    const gameIds = (seriesGames ?? []).map((m) => m.id as string);
    if (gameIds.length > 0) await supabase.from("matches").delete().in("id", gameIds);
  }

  // Deleting the nodes cascades to playoff_series (FK on delete cascade).
  const { error: clearError } = await supabase.from("tournament_nodes").delete().eq("season_id", seasonId);
  if (clearError) return { ok: false, error: clearError.message };

  // Enrol every seeded team into this season — required for a standalone
  // tournament (its roster starts empty, teams may come from any school) and
  // harmless for a real league's playoff bracket (they're almost certainly
  // enrolled already; upsert with ignoreDuplicates is a no-op there).
  const { error: enrolError } = await supabase
    .from("season_teams")
    .upsert(
      seededTeamIds.map((team_id) => ({ season_id: seasonId, team_id })),
      { onConflict: "season_id,team_id", ignoreDuplicates: true }
    );
  if (enrolError) return { ok: false, error: enrolError.message };

  // Insert final-first (plan is round-descending), resolving parent ids as we go.
  const dbIdByIndex = new Map<number, string>();
  for (let i = 0; i < plan.length; i++) {
    const node = plan[i];
    const { data, error } = await supabase
      .from("tournament_nodes")
      .insert({
        season_id: seasonId,
        round_number: node.round,
        position: node.position,
        team_a_id: node.teamAId,
        team_b_id: node.teamBId,
        seed_a: node.seedA,
        seed_b: node.seedB,
        parent_node_id: node.parentIndex === null ? null : dbIdByIndex.get(node.parentIndex)!,
      })
      .select("id")
      .single();
    if (error || !data) {
      // Roll the partial tree back so a failed run leaves nothing behind.
      await supabase.from("tournament_nodes").delete().eq("season_id", seasonId);
      return { ok: false, error: error?.message ?? "Failed to create bracket nodes." };
    }
    dbIdByIndex.set(i, data.id);
  }

  if (isBasketball) {
    // One best-of-N series per node. A bye series is already decided; a fully
    // seeded round-1 series is ready to schedule (in_progress at 0–0); later
    // rounds stay pending until their feeders resolve. Games are scheduled
    // one at a time via scheduleSeriesGame — no round-1 fixtures created here.
    const seriesRows = plan.map((node, i) => {
      const both = !!node.teamAId && !!node.teamBId;
      const status = node.isBye ? "complete" : both ? "in_progress" : "pending";
      const winner = node.isBye ? node.teamAId ?? node.teamBId : null;
      return {
        season_id: seasonId,
        node_id: dbIdByIndex.get(i)!,
        round_number: node.round,
        position: node.position,
        best_of: bestOf,
        team_a_id: node.teamAId,
        team_b_id: node.teamBId,
        seed_a: node.seedA,
        seed_b: node.seedB,
        winner_team_id: winner,
        status,
      };
    });
    const { error: seriesError } = await supabase.from("playoff_series").insert(seriesRows);
    if (seriesError) {
      await supabase.from("tournament_nodes").delete().eq("season_id", seasonId);
      return { ok: false, error: seriesError.message };
    }
    revalidatePath("/admin/tournaments", "layout");
    return { ok: true };
  }

  // Non-basketball: create real fixtures for playable round-1 matchups.
  for (let i = 0; i < plan.length; i++) {
    const node = plan[i];
    if (node.round !== 1 || node.isBye || !node.teamAId || !node.teamBId) continue;
    const result = await createFixtureForNode(supabase, dbIdByIndex.get(i)!, {
      seasonId,
      teamAId: node.teamAId,
      teamBId: node.teamBId,
      scheduledAt: round1At,
      venue,
      matchday: 1,
    });
    if (!result.ok) return result;
  }

  revalidatePath("/admin/tournaments", "layout");
  return { ok: true };
}

/**
 * Schedules the next required game of a basketball playoff series as a real
 * `matches` row linked to the series. Smart-gated: the series must be live
 * (both teams known, not decided), the previous game must be finished, and no
 * game may be queued past the best-of length. Home/away alternates by game
 * number. The series record recomputes by trigger once the game finishes.
 */
export async function scheduleSeriesGame(input: {
  seriesId: string;
  scheduledAt: string;
  venue: string;
}): Promise<BracketActionResult> {
  const { seriesId, scheduledAt, venue } = input;
  if (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) {
    return { ok: false, error: "Set a valid date & time." };
  }
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  const { data: series, error } = await supabase
    .from("playoff_series")
    .select("id, season_id, round_number, best_of, team_a_id, team_b_id, status")
    .eq("id", seriesId)
    .single();
  if (error || !series) return { ok: false, error: "Series not found." };
  if (series.status === "complete") return { ok: false, error: "This series is already decided." };
  if (!series.team_a_id || !series.team_b_id) {
    return { ok: false, error: "Both teams must be decided before scheduling a game." };
  }

  const { data: games } = await supabase
    .from("matches")
    .select("id, status, series_game_number")
    .eq("playoff_series_id", seriesId)
    .order("series_game_number", { ascending: true });
  const gameList = games ?? [];
  const unfinished = gameList.filter((g) => g.status !== "finished");
  if (unfinished.length > 0) {
    return { ok: false, error: "Finish the current game before scheduling the next one." };
  }
  if (gameList.length >= series.best_of) {
    return { ok: false, error: "No more games can be scheduled for this series." };
  }

  const gameNumber = gameList.length + 1;
  // Alternate home-court by game number (game 1 → team A hosts).
  const teamAHome = gameNumber % 2 === 1;
  const homeTeamId = teamAHome ? series.team_a_id : series.team_b_id;
  const awayTeamId = teamAHome ? series.team_b_id : series.team_a_id;

  const { error: insertError } = await supabase.from("matches").insert({
    season_id: series.season_id,
    home_team_id: homeTeamId,
    away_team_id: awayTeamId,
    scheduled_at: new Date(scheduledAt).toISOString(),
    venue: venue || "TBD",
    matchday: series.round_number,
    status: "scheduled",
    match_type: "tournament",
    playoff_series_id: seriesId,
    series_game_number: gameNumber,
  });
  if (insertError) return { ok: false, error: insertError.message };

  revalidatePath("/admin/tournaments", "layout");
  revalidatePath(`/series/${seriesId}`);
  return { ok: true };
}

/** Creates the real fixture for a bracket node whose two teams are known. */
export async function createNodeFixture(input: {
  nodeId: string;
  scheduledAt: string;
  venue: string;
}): Promise<BracketActionResult> {
  const { nodeId, scheduledAt, venue } = input;
  if (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) {
    return { ok: false, error: "Set a valid date & time." };
  }
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  const { data: node, error } = await supabase
    .from("tournament_nodes")
    .select("id, season_id, round_number, team_a_id, team_b_id, match_id")
    .eq("id", nodeId)
    .single();
  if (error || !node) return { ok: false, error: "Bracket slot not found." };
  if (node.match_id) return { ok: false, error: "This matchup already has a fixture." };
  if (!node.team_a_id || !node.team_b_id) {
    return { ok: false, error: "Both teams must be decided before scheduling this matchup." };
  }

  const result = await createFixtureForNode(supabase, node.id, {
    seasonId: node.season_id,
    teamAId: node.team_a_id,
    teamBId: node.team_b_id,
    scheduledAt,
    venue,
    matchday: node.round_number,
  });
  if (!result.ok) return result;

  revalidatePath("/admin/tournaments", "layout");
  return { ok: true };
}

/** Deletes a season's bracket (nodes + any still-scheduled fixtures/series games). */
export async function deleteBracket(seasonId: string): Promise<BracketActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  const { data: nodes } = await supabase
    .from("tournament_nodes")
    .select("match_id")
    .eq("season_id", seasonId)
    .not("match_id", "is", null);
  const matchIds = (nodes ?? []).map((n) => n.match_id as string);

  // Basketball series games (linked via playoff_series, not node.match_id).
  const { data: seriesRows } = await supabase
    .from("playoff_series")
    .select("id")
    .eq("season_id", seasonId);
  const seriesIds = (seriesRows ?? []).map((s) => s.id as string);
  let seriesGameIds: string[] = [];
  if (seriesIds.length > 0) {
    const { data: seriesGames } = await supabase
      .from("matches")
      .select("id, status")
      .in("playoff_series_id", seriesIds);
    const played = (seriesGames ?? []).filter((m) => m.status !== "scheduled");
    if (played.length > 0) {
      return { ok: false, error: "Playoff series games have already been played — the bracket can't be deleted." };
    }
    seriesGameIds = (seriesGames ?? []).map((m) => m.id as string);
  }

  if (matchIds.length > 0) {
    const { count } = await supabase
      .from("matches")
      .select("id", { count: "exact", head: true })
      .in("id", matchIds)
      .neq("status", "scheduled");
    if (count && count > 0) {
      return { ok: false, error: "Bracket matches have already been played — the bracket can't be deleted." };
    }
    await supabase.from("matches").delete().in("id", matchIds).eq("status", "scheduled");
  }
  if (seriesGameIds.length > 0) {
    await supabase.from("matches").delete().in("id", seriesGameIds);
  }

  // Deleting nodes cascades to playoff_series.
  const { error } = await supabase.from("tournament_nodes").delete().eq("season_id", seasonId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/tournaments", "layout");
  return { ok: true };
}

type SupabaseServer = Awaited<ReturnType<typeof createClient>>;

async function createFixtureForNode(
  supabase: SupabaseServer,
  nodeId: string,
  fixture: {
    seasonId: string;
    teamAId: string;
    teamBId: string;
    scheduledAt: string;
    venue: string;
    matchday: number;
  }
): Promise<BracketActionResult> {
  const { data: match, error } = await supabase
    .from("matches")
    .insert({
      season_id: fixture.seasonId,
      home_team_id: fixture.teamAId,
      away_team_id: fixture.teamBId,
      scheduled_at: new Date(fixture.scheduledAt).toISOString(),
      venue: fixture.venue || "TBD",
      matchday: fixture.matchday,
      status: "scheduled",
    })
    .select("id")
    .single();
  if (error || !match) return { ok: false, error: error?.message ?? "Failed to create fixture." };

  const { error: linkError } = await supabase
    .from("tournament_nodes")
    .update({ match_id: match.id })
    .eq("id", nodeId);
  if (linkError) return { ok: false, error: linkError.message };
  return { ok: true };
}
