import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Active card-accumulation suspensions are enforced server-side by a
 * `player_lineups` trigger (phase-by) — this is the client-side mirror so a
 * lineup builder can grey a suspended player out and explain why, instead of
 * letting the coach/scorer pick them and only find out from a failed save.
 */
export async function fetchSuspendedPlayerIds(
  supabase: SupabaseClient,
  seasonId: string | null | undefined,
  options?: { requireConfirmation?: boolean }
): Promise<Set<string>> {
  if (!seasonId) return new Set();

  const { data, error } = await supabase
    .from("player_suspensions")
    .select("player_id")
    .eq("season_id", seasonId)
    .is("cleared_at", null);

  if (options?.requireConfirmation && (error || !data)) throw new Error("Suspensions unavailable");
  if (!data) return new Set();
  return new Set((data as { player_id: string }[]).map((r) => r.player_id));
}
