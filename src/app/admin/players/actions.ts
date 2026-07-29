"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export type ActionResult = { ok: boolean; error?: string };

/** Hide/show a player. Hidden players drop out of public rosters/search but
 *  keep every match event and stat line in the ledger. */
export async function setPlayerHidden(playerId: string, hidden: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("players").update({ is_active: !hidden }).eq("id", playerId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Hard-delete a player only when they carry no historical footprint — any
 * logged event (as scorer or assister) or lineup slot would be orphaned by a
 * delete, so those players must be hidden instead.
 */
export async function deletePlayer(playerId: string): Promise<ActionResult> {
  const supabase = await createClient();

  const [{ count: eventCount }, { count: assistCount }, { count: lineupCount }] = await Promise.all([
    supabase.from("match_events").select("id", { count: "exact", head: true }).eq("player_id", playerId),
    supabase.from("match_events").select("id", { count: "exact", head: true }).eq("assist_player_id", playerId),
    supabase.from("match_lineups").select("id", { count: "exact", head: true }).eq("player_id", playerId),
  ]);

  const footprint = (eventCount ?? 0) + (assistCount ?? 0) + (lineupCount ?? 0);
  if (footprint > 0) {
    return {
      ok: false,
      error: `This player has match history (${footprint} record${footprint === 1 ? "" : "s"}) and can't be deleted — hide them instead to remove them from public lists while keeping their stats intact.`,
    };
  }

  const { error } = await supabase.from("players").delete().eq("id", playerId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}
