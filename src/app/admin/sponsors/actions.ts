"use server";

import { revalidatePath } from "next/cache";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";

export async function deleteSponsor(id: string): Promise<{ error?: string }> {
  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };
  const { error } = await admin.ctx.supabase.from("sponsor_slots").delete().eq("id", id);
  if (error) return { error: error.message };
  await auditLog(admin.ctx.userId, "sponsor.delete", { type: "sponsor_slots", id });
  revalidatePath("/admin/sponsors");
  revalidatePath("/");
  return {};
}

export async function toggleSponsorActive(id: string, next: boolean): Promise<{ error?: string }> {
  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };
  const { error } = await admin.ctx.supabase.from("sponsor_slots").update({ is_active: next }).eq("id", id);
  if (error) return { error: error.message };
  await auditLog(admin.ctx.userId, next ? "sponsor.activate" : "sponsor.deactivate", { type: "sponsor_slots", id });
  revalidatePath("/admin/sponsors");
  revalidatePath("/");
  return {};
}
