"use server";

import { revalidatePath } from "next/cache";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";
import { createAdminClient } from "@/lib/supabase/admin";

export async function approveProfile(id: string): Promise<{ error?: string }> {
  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };

  const { error } = await admin.ctx.supabase
    .from("profiles")
    .update({ status: "active", updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { error: error.message };

  await auditLog(admin.ctx.userId, "profile.approve", { type: "profiles", id });
  revalidatePath("/admin/users");
  return {};
}

/** Rejecting deletes both the profile row and the auth user, so a rejected
 *  applicant can freely register again rather than being stuck on a dead
 *  email. Requires the service-role client — deleting auth users isn't
 *  possible through the caller's own RLS-scoped session. */
export async function rejectProfile(id: string): Promise<{ error?: string }> {
  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };

  const service = createAdminClient();
  const { error: deleteProfileError } = await service.from("profiles").delete().eq("id", id);
  if (deleteProfileError) return { error: deleteProfileError.message };

  await service.auth.admin.deleteUser(id).catch(() => {});

  await auditLog(admin.ctx.userId, "profile.reject", { type: "profiles", id });
  revalidatePath("/admin/users");
  return {};
}
