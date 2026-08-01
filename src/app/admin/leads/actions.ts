"use server";

import { revalidatePath } from "next/cache";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";

export async function deleteDemoRequest(id: string): Promise<{ error?: string }> {
  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };
  const { error } = await admin.ctx.supabase.from("demo_requests").delete().eq("id", id);
  if (error) return { error: error.message };
  await auditLog(admin.ctx.userId, "lead.delete", { type: "demo_request", id });
  revalidatePath("/admin/leads");
  return {};
}
