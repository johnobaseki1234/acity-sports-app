"use server";

import { revalidatePath } from "next/cache";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";

export type ActionResult = { ok: boolean; error?: string };

/** Hide/show a player. Hidden players drop out of public rosters/search but
 *  keep every match event and stat line in the ledger. */
export async function setPlayerHidden(playerId: string, hidden: boolean): Promise<ActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { error } = await admin.ctx.supabase.from("players").update({ is_active: !hidden }).eq("id", playerId);
  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, hidden ? "player.hide" : "player.unhide", { type: "player", id: playerId });
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Hard-delete a player only when they carry no historical footprint — any
 * logged event (as scorer or assister) or lineup slot would be orphaned by a
 * delete, so those players must be hidden instead.
 */
export async function deletePlayer(playerId: string): Promise<ActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  const { data: player } = await supabase.from("players").select("name").eq("id", playerId).maybeSingle();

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
  await auditLog(admin.ctx.userId, "player.delete", { type: "player", id: playerId, label: player?.name });
  revalidatePath("/", "layout");
  return { ok: true };
}
