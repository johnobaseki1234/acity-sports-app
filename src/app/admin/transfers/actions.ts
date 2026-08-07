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

/**
 * Clears the transfer system back to a clean slate for a new window.
 *
 * Players are NOT moved — everyone stays on the team they are on now, which is
 * exactly "everybody goes to their teams". What it wipes is the *market state*:
 * the completed-transfer history, every recruit request, the free-agent flags,
 * and it closes the window. The league office re-opens and re-runs transfers
 * from scratch afterwards.
 *
 * Guarded by an admin check and a typed confirmation ("RESET"), because it is
 * an irreversible bulk delete.
 */
const ALL_ROWS_SENTINEL = "00000000-0000-0000-0000-000000000000";

export async function resetTransfers(
  confirmation: string
): Promise<TransferActionResult & { cleared?: { requests: number; transfers: number; freeAgents: number } }> {
  if ((confirmation ?? "").trim().toUpperCase() !== "RESET") {
    return { ok: false, error: 'Type RESET to confirm — nothing was cleared.' };
  }
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  // Count first, so the confirmation toast can report what actually happened.
  const [{ count: reqCount }, { count: xferCount }, { count: faCount }] = await Promise.all([
    supabase.from("transfer_requests").select("*", { count: "exact", head: true }),
    supabase.from("transfers").select("*", { count: "exact", head: true }),
    supabase.from("players").select("*", { count: "exact", head: true }).eq("is_free_agent", true),
  ]);

  // Requests + history: bulk-delete. PostgREST refuses an unfiltered delete, so
  // every real row (non-sentinel id) is the explicit target.
  const { error: reqErr } = await supabase.from("transfer_requests").delete().neq("id", ALL_ROWS_SENTINEL);
  if (reqErr) return { ok: false, error: `Clearing requests failed: ${reqErr.message}` };

  const { error: xferErr } = await supabase.from("transfers").delete().neq("id", ALL_ROWS_SENTINEL);
  if (xferErr) return { ok: false, error: `Clearing transfer history failed: ${xferErr.message}` };

  // Everyone off free-agency — they belong to their current roster team.
  const { error: faErr } = await supabase
    .from("players")
    .update({ is_free_agent: false })
    .eq("is_free_agent", true);
  if (faErr) return { ok: false, error: `Clearing free agents failed: ${faErr.message}` };

  // Close the window — a fresh reset should not leave recruiting open.
  await supabase
    .from("site_settings")
    .update({ transfer_window_open: false, updated_at: new Date().toISOString() })
    .eq("id", 1);

  await auditLog(admin.ctx.userId, "transfers.reset", { type: "site_settings", id: "1" }, {
    requests: reqCount ?? 0,
    transfers: xferCount ?? 0,
    free_agents: faCount ?? 0,
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    cleared: { requests: reqCount ?? 0, transfers: xferCount ?? 0, freeAgents: faCount ?? 0 },
  };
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
