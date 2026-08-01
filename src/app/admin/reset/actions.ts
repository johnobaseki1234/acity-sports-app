"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

/**
 * Per-SEASON competition-data reset.
 *
 * Wipes everything a season PRODUCES (its fixtures, results, events, lineups,
 * brackets, series) while preserving everything a league IS (teams, players,
 * rosters, coaches, schools, sports, seasons, site config, accounts).
 *
 * Standings, leaderboards and player stats are all derived views over
 * match_events / matches, so clearing those rows resets every statistic for
 * this competition without touching a single identity record.
 *
 * SCOPE IS THE WHOLE POINT. An earlier version issued unfiltered deletes and
 * cleared every match in the database — every school, every league, every
 * archived season — behind a generic confirmation phrase. Fenrix is a
 * multi-school network, so a reset must never be able to reach a competition
 * the admin did not name. Every delete below is bounded to the target season
 * and the child stages it spawned, and the admin has to type that season's own
 * name to arm it.
 *
 * Guarded four ways: admin-only (RLS + an explicit role check), an explicit
 * season target, a dry-run preview the UI must show first, and a confirmation
 * phrase that is the season's name rather than a reusable constant.
 */

import {
  WIPE_ORDER,
  PRESERVED_TABLES,
  type ResetPreview,
  type ResetScopeSeason,
  type WipeTable,
} from "./constants";

type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Supa = Awaited<ReturnType<typeof createClient>>;

/**
 * `user_roles.role` is constrained to System_Admin / School_Scorer /
 * Student_User. This previously compared against the string "admin", which no
 * row can ever hold — so the guard rejected everyone, including real admins,
 * and the whole tool was dead.
 */
async function assertAdmin(): Promise<{ supabase: Supa; error: string | null }> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return { supabase, error: "You must be signed in." };
  const { data: role } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (role?.role !== "System_Admin") return { supabase, error: "System admins only." };
  return { supabase, error: null };
}

/**
 * The seasons a reset of `seasonId` covers: the season itself plus any child
 * stage it spawned (Agha Cup, Super Cup, Champions League — see
 * `seasons.parent_season_id`). Resetting a league without its own cup would
 * leave a bracket pointing at fixtures that no longer exist.
 */
async function resolveScope(
  supabase: Supa,
  seasonId: string
): Promise<ResetScopeSeason[] | null> {
  const { data: target } = await supabase
    .from("seasons")
    .select("id, name")
    .eq("id", seasonId)
    .maybeSingle();
  if (!target) return null;

  const { data: children } = await supabase
    .from("seasons")
    .select("id, name")
    .eq("parent_season_id", seasonId);

  return [
    { id: target.id as string, name: target.name as string, isChild: false },
    ...((children ?? []) as { id: string; name: string }[]).map((c) => ({
      id: c.id,
      name: c.name,
      isChild: true,
    })),
  ];
}

/** Match ids belonging to any season in scope — the anchor for every delete. */
async function matchIdsInScope(supabase: Supa, seasonIds: string[]): Promise<string[]> {
  const { data } = await supabase.from("matches").select("id").in("season_id", seasonIds);
  return ((data ?? []) as { id: string }[]).map((m) => m.id);
}

/** Row count for one table, already scoped. */
async function scopedCount(
  supabase: Supa,
  table: WipeTable,
  seasonIds: string[],
  matchIds: string[]
): Promise<number> {
  if (table === "match_events" || table === "match_lineups") {
    if (matchIds.length === 0) return 0;
    const { count } = await supabase
      .from(table)
      .select("*", { count: "exact", head: true })
      .in("match_id", matchIds);
    return count ?? 0;
  }
  const { count } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true })
    .in("season_id", seasonIds);
  return count ?? 0;
}

/** Dry run — exactly what a reset of this season would delete, and what it keeps. */
export async function previewCompetitionReset(
  seasonId: string
): Promise<ActionResult<ResetPreview>> {
  if (!UUID_RE.test(seasonId ?? "")) return { ok: false, error: "Pick a season first." };

  const { supabase, error } = await assertAdmin();
  if (error) return { ok: false, error };

  const scope = await resolveScope(supabase, seasonId);
  if (!scope) return { ok: false, error: "That season no longer exists." };

  const seasonIds = scope.map((s) => s.id);
  const matchIds = await matchIdsInScope(supabase, seasonIds);

  const counts: Record<string, number> = {};
  let total = 0;
  for (const table of WIPE_ORDER) {
    const n = await scopedCount(supabase, table, seasonIds, matchIds);
    counts[table] = n;
    total += n;
  }

  const preserved: Record<string, number> = {};
  for (const table of PRESERVED_TABLES) {
    const { count } = await supabase.from(table).select("*", { count: "exact", head: true });
    preserved[table] = count ?? 0;
  }

  // Proof, in the UI, that this reset is bounded: how many fixtures elsewhere
  // in the network it will not go near.
  const { count: allMatches } = await supabase
    .from("matches")
    .select("*", { count: "exact", head: true });
  const untouchedMatchesElsewhere = Math.max(0, (allMatches ?? 0) - matchIds.length);

  return {
    ok: true,
    data: {
      confirmationPhrase: scope[0].name,
      scope,
      counts,
      total,
      preserved,
      untouchedMatchesElsewhere,
    },
  };
}

/**
 * Executes the reset for one season (and its stages). Requires the target
 * season's exact name; anything else is rejected before a row is touched.
 */
export async function resetCompetitionData(
  seasonId: string,
  confirmation: string
): Promise<ActionResult<{ deleted: Record<string, number>; scope: ResetScopeSeason[] }>> {
  if (!UUID_RE.test(seasonId ?? "")) return { ok: false, error: "Pick a season first." };

  const { supabase, error } = await assertAdmin();
  if (error) return { ok: false, error };

  const scope = await resolveScope(supabase, seasonId);
  if (!scope) return { ok: false, error: "That season no longer exists." };

  // The phrase is re-derived here from the database, never trusted from the
  // client — a tampered preview must not be able to lower the bar.
  if ((confirmation ?? "").trim() !== scope[0].name.trim()) {
    return {
      ok: false,
      error: "Confirmation did not match the season name — nothing was deleted.",
    };
  }

  const seasonIds = scope.map((s) => s.id);
  const matchIds = await matchIdsInScope(supabase, seasonIds);

  const deleted: Record<string, number> = {};
  for (const table of WIPE_ORDER) {
    const before = await scopedCount(supabase, table, seasonIds, matchIds);

    // Every delete carries an explicit scope filter. There is no unfiltered
    // branch: with no matches in scope, the child tables are simply skipped.
    let delError: { message: string } | null = null;
    if (table === "match_events" || table === "match_lineups") {
      if (matchIds.length === 0) {
        deleted[table] = 0;
        continue;
      }
      ({ error: delError } = await supabase.from(table).delete().in("match_id", matchIds));
    } else {
      ({ error: delError } = await supabase.from(table).delete().in("season_id", seasonIds));
    }

    if (delError) return { ok: false, error: `Failed clearing ${table}: ${delError.message}` };
    deleted[table] = before;
  }

  revalidatePath("/", "layout");
  return { ok: true, data: { deleted, scope } };
}
