"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export type MatchActionResult = { ok: true } | { ok: false; error: string };

/**
 * Fully deletes a match — any status, not just "scheduled". Explicitly clears
 * match_events and match_lineups first rather than relying on an assumed
 * cascade, so the delete is safe regardless of the FK's actual ON DELETE
 * behavior. A linked tournament_nodes.match_id auto-nulls (ON DELETE SET
 * NULL, phase-aa) and a linked playoff_series recomputes automatically (the
 * phase-bb trigger fires on the DELETE), so the match disappears cleanly from
 * fixtures, standings, brackets, and series wherever it was counted.
 */
export async function deleteMatchCompletely(matchId: string): Promise<MatchActionResult> {
  const supabase = await createClient();

  const { data: match } = await supabase
    .from("matches")
    .select("id, season_id")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return { ok: false, error: "Match not found." };

  const { error: eventsError } = await supabase.from("match_events").delete().eq("match_id", matchId);
  if (eventsError) return { ok: false, error: `Failed clearing events: ${eventsError.message}` };

  const { error: lineupsError } = await supabase.from("match_lineups").delete().eq("match_id", matchId);
  if (lineupsError) return { ok: false, error: `Failed clearing lineups: ${lineupsError.message}` };

  const { error: matchError } = await supabase.from("matches").delete().eq("id", matchId);
  if (matchError) return { ok: false, error: matchError.message };

  revalidatePath("/admin/matches", "layout");
  revalidatePath("/fixtures", "layout");
  revalidatePath("/standings", "layout");
  revalidatePath("/tournaments", "layout");
  revalidatePath("/", "layout");
  return { ok: true };
}
