"use server";

import { revalidatePath } from "next/cache";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";

export async function addMatchPhoto(
  matchId: string,
  photoUrl: string,
  caption: string
): Promise<{ error?: string }> {
  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };

  const { error } = await admin.ctx.supabase.from("match_photos").insert({
    match_id: matchId,
    photo_url: photoUrl,
    caption: caption.trim() || null,
    uploaded_by: admin.ctx.userId,
  });
  if (error) return { error: error.message };

  await auditLog(admin.ctx.userId, "match_photo.add", { type: "match_photos", id: matchId });
  revalidatePath(`/admin/matches/${matchId}/photos`);
  revalidatePath(`/match/${matchId}`);
  revalidatePath("/");
  revalidatePath(`/recap/${matchId}`);
  return {};
}

export async function deleteMatchPhoto(id: string, matchId: string): Promise<{ error?: string }> {
  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };

  const { error } = await admin.ctx.supabase.from("match_photos").delete().eq("id", id);
  if (error) return { error: error.message };

  await auditLog(admin.ctx.userId, "match_photo.delete", { type: "match_photos", id });
  revalidatePath(`/admin/matches/${matchId}/photos`);
  revalidatePath(`/match/${matchId}`);
  revalidatePath("/");
  revalidatePath(`/recap/${matchId}`);
  return {};
}
