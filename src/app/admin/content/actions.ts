"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function deleteContent(id: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("site_content").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin/content");
  revalidatePath("/");
  return {};
}

export async function toggleContentActive(id: string, next: boolean): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("site_content").update({ is_active: next }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin/content");
  revalidatePath("/");
  return {};
}

/** Saves the singleton homepage promo config (countdown + featured flyer). */
export async function updateSiteSettings(input: {
  is_countdown_active: boolean;
  countdown_target_time: string | null; // ISO or null
  countdown_label: string;
  featured_tournament_id: string | null;
  flyer_image_url: string | null;
  flyer_title: string | null;
}): Promise<{ error?: string }> {
  if (input.is_countdown_active) {
    const target = input.countdown_target_time ? new Date(input.countdown_target_time).getTime() : NaN;
    if (Number.isNaN(target)) return { error: "Set a valid countdown date & time before enabling it." };
    if (target <= Date.now()) return { error: "The countdown target is in the past — pick a future moment." };
  }

  const supabase = await createClient();
  // select() after update so a save that matched no rows (e.g. an expired
  // session failing the admin RLS check — which is NOT an error to Postgres)
  // is surfaced instead of silently pretending it worked.
  const { data, error } = await supabase
    .from("site_settings")
    .update({
      is_countdown_active: input.is_countdown_active,
      countdown_target_time: input.countdown_target_time,
      countdown_label: input.countdown_label.trim() || "Tournament kickoff in",
      featured_tournament_id: input.featured_tournament_id,
      flyer_image_url: input.flyer_image_url?.trim() || null,
      flyer_title: input.flyer_title?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1)
    .select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) {
    return { error: "The save didn't reach the database — your admin session may have expired. Reload the page and sign in again." };
  }

  revalidatePath("/admin/content");
  revalidatePath("/");
  return {};
}
