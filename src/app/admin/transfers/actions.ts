"use server";

import { revalidatePath } from "next/cache";
import type { TransferType } from "@/lib/supabase/types";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";

export type TransferPayload = {
  player_id: string;
  from_team_id: string | null;
  to_team_id: string | null;
  season_id: string | null;
  transfer_type: TransferType;
  transfer_date: string;
  notes: string;
  /** Also update the player's roster to the destination team. */
  move_player: boolean;
};

export type TransferActionResult = { ok: true } | { ok: false; error: string };

export async function logTransfer(payload: TransferPayload): Promise<TransferActionResult> {
  if (!payload.player_id) return { ok: false, error: "Pick a player." };
  if (!payload.to_team_id && payload.transfer_type !== "free") {
    return { ok: false, error: "Pick a destination team (or mark the transfer as Free)." };
  }
  if (payload.from_team_id && payload.from_team_id === payload.to_team_id) {
    return { ok: false, error: "From and To teams must be different." };
  }
  if (!payload.transfer_date) return { ok: false, error: "Pick a transfer date." };

  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { error } = await supabase.from("transfers").insert({
    player_id: payload.player_id,
    from_team_id: payload.from_team_id,
    to_team_id: payload.to_team_id,
    season_id: payload.season_id,
    transfer_type: payload.transfer_type,
    transfer_date: payload.transfer_date,
    notes: payload.notes.trim() || null,
  });
  if (error) return { ok: false, error: error.message };

  if (payload.move_player && payload.to_team_id) {
    const { error: moveError } = await supabase
      .from("players")
      .update({ team_id: payload.to_team_id })
      .eq("id", payload.player_id);
    if (moveError) {
      return { ok: false, error: `Transfer logged, but moving the player failed: ${moveError.message}` };
    }
  }

  await auditLog(admin.ctx.userId, "transfer.log", { type: "transfer", id: payload.player_id }, { to_team: payload.to_team_id, type_: payload.transfer_type });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteTransfer(id: string): Promise<TransferActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { error } = await admin.ctx.supabase.from("transfers").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, "transfer.delete", { type: "transfer", id });
  revalidatePath("/", "layout");
  return { ok: true };
}

// ── Transfer requests (phase-af) ────────────────────────────────────────────

/** League-office switch — closed = coach invite RPC refuses server-side too. */
export async function setTransferWindow(open: boolean): Promise<TransferActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { data, error } = await supabase
    .from("site_settings")
    .update({ transfer_window_open: open, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "Save didn't apply — re-login and try again." };
  await auditLog(admin.ctx.userId, open ? "transfer_window.open" : "transfer_window.close", { type: "site_settings", id: "1" });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Records the player's answer (relayed to the league office in person). */
export async function setRequestStatus(
  id: string,
  status: "approved_by_player" | "rejected"
): Promise<TransferActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { data, error } = await supabase
    .from("transfer_requests")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending", "approved_by_player"])
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "Request not found or already settled." };
  await auditLog(admin.ctx.userId, "transfer_request.set_status", { type: "transfer_request", id }, { status });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Atomic completion: roster move + free-agency clear + ledger entry + stamp,
 *  all inside one SECURITY DEFINER function (single DB transaction). */
export async function completeRequest(id: string): Promise<TransferActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { error } = await admin.ctx.supabase.rpc("complete_transfer_request", { p_request_id: id });
  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, "transfer_request.complete", { type: "transfer_request", id });
  revalidatePath("/", "layout");
  return { ok: true };
}
