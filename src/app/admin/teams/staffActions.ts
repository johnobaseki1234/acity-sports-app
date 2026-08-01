"use server";

import { revalidatePath } from "next/cache";
import type { StaffRole } from "@/lib/supabase/types";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";

export type StaffResult = { ok: true } | { ok: false; error: string };

/** Adds a coach/staff member to a team. Staff are never players. */
export async function addTeamStaff(input: {
  teamId: string;
  name: string;
  role: StaffRole;
}): Promise<StaffResult> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Enter a name." };
  if (!input.teamId) return { ok: false, error: "Missing team." };

  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  // Only one head coach per team — promoting a new one retires the previous.
  if (input.role === "head_coach") {
    await supabase
      .from("team_staff")
      .update({ is_active: false })
      .eq("team_id", input.teamId)
      .eq("role", "head_coach")
      .eq("is_active", true);
  }

  const { error } = await supabase.from("team_staff").insert({
    team_id: input.teamId,
    name,
    role: input.role,
  });
  if (error) return { ok: false, error: error.message };

  await auditLog(admin.ctx.userId, "staff.add", { type: "team", id: input.teamId, label: name }, { role: input.role });
  revalidatePath(`/admin/teams/${input.teamId}`);
  revalidatePath("/team", "layout");
  return { ok: true };
}

export async function removeTeamStaff(staffId: string, teamId: string): Promise<StaffResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { error } = await supabase.from("team_staff").delete().eq("id", staffId);
  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, "staff.remove", { type: "team", id: teamId, label: staffId });
  revalidatePath(`/admin/teams/${teamId}`);
  revalidatePath("/team", "layout");
  return { ok: true };
}

/**
 * Sets (or clears) a player's permanent squad role. A team may hold at most one
 * captain and one vice-captain, so assigning a role first clears whoever held
 * it — otherwise the DB's unique index would reject the write.
 */
export async function setSquadRole(input: {
  playerId: string;
  teamId: string;
  role: "captain" | "vice_captain" | null;
}): Promise<StaffResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  if (input.role) {
    // A player can't be captain and vice-captain at once, and the role is
    // exclusive within the team.
    const { error: clearError } = await supabase
      .from("players")
      .update({ squad_role: null })
      .eq("team_id", input.teamId)
      .eq("squad_role", input.role);
    if (clearError) return { ok: false, error: clearError.message };
  }

  const { error } = await supabase
    .from("players")
    .update({ squad_role: input.role })
    .eq("id", input.playerId);
  if (error) return { ok: false, error: error.message };

  await auditLog(admin.ctx.userId, "player.squad_role", { type: "player", id: input.playerId }, { team_id: input.teamId, role: input.role });
  revalidatePath(`/admin/teams/${input.teamId}`);
  revalidatePath("/team", "layout");
  return { ok: true };
}
