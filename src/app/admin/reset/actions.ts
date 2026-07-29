"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

/**
 * Competition-data reset (phase-bf).
 *
 * Wipes everything a season PRODUCES (fixtures, results, events, brackets,
 * series) while preserving everything a league IS (teams, players, rosters,
 * coaches, schools, sports, seasons, site config, accounts).
 *
 * Standings, leaderboards and player stats are all derived views over
 * match_events / matches, so clearing those tables resets every statistic
 * without touching a single identity record.
 *
 * Guarded three ways: admin-only (RLS + explicit role check), a dry-run
 * preview the UI must show first, and an exact typed confirmation phrase.
 */

import {
  RESET_CONFIRMATION_PHRASE,
  WIPE_ORDER,
  PRESERVED_TABLES,
  type ResetPreview,
} from "./constants";

type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function assertAdmin() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return { supabase, error: "You must be signed in." as const };
  const { data: role } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (role?.role !== "admin") return { supabase, error: "Admins only." as const };
  return { supabase, error: null };
}

/** Dry run — exactly what a reset would delete, and what it would keep. */
export async function previewCompetitionReset(): Promise<ActionResult<ResetPreview>> {
  const { supabase, error } = await assertAdmin();
  if (error) return { ok: false, error };

  const counts: Record<string, number> = {};
  let total = 0;
  for (const table of WIPE_ORDER) {
    const { count } = await supabase.from(table).select("*", { count: "exact", head: true });
    counts[table] = count ?? 0;
    total += count ?? 0;
  }

  const preserved: Record<string, number> = {};
  for (const table of PRESERVED_TABLES) {
    const { count } = await supabase.from(table).select("*", { count: "exact", head: true });
    preserved[table] = count ?? 0;
  }

  return { ok: true, data: { counts, total, preserved } };
}

/**
 * Executes the reset. Requires the exact confirmation phrase; anything else is
 * rejected before a single row is touched.
 */
export async function resetCompetitionData(
  confirmation: string
): Promise<ActionResult<{ deleted: Record<string, number> }>> {
  if (confirmation.trim() !== RESET_CONFIRMATION_PHRASE) {
    return { ok: false, error: "Confirmation phrase did not match — nothing was deleted." };
  }
  const { supabase, error } = await assertAdmin();
  if (error) return { ok: false, error };

  const deleted: Record<string, number> = {};
  for (const table of WIPE_ORDER) {
    const { count } = await supabase.from(table).select("*", { count: "exact", head: true });
    // `neq(id, <impossible uuid>)` is the PostgREST idiom for "delete all rows"
    // while still sending an explicit filter (an unfiltered DELETE is refused).
    const { error: delError } = await supabase
      .from(table)
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (delError) {
      return { ok: false, error: `Failed clearing ${table}: ${delError.message}` };
    }
    deleted[table] = count ?? 0;
  }

  revalidatePath("/", "layout");
  return { ok: true, data: { deleted } };
}
