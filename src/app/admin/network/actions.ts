"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

function slugify(name: string) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function addSchool(formData: FormData): Promise<{ error?: string }> {
  const name = (formData.get("name") as string | null)?.trim();
  const shortName = (formData.get("shortName") as string | null)?.trim();
  const primaryColor = (formData.get("primaryColor") as string | null) ?? "#CCFF00";
  const logoUrl = (formData.get("logoUrl") as string | null)?.trim();

  if (!name) return { error: "School name is required." };

  const supabase = await createClient();
  const { error } = await supabase.from("schools").insert({
    name,
    short_name: shortName || name.slice(0, 3).toUpperCase(),
    slug: slugify(name),
    primary_color: primaryColor,
    logo_url: logoUrl || null,
  });

  if (error) return { error: error.message };

  revalidatePath("/admin/network");
  return {};
}

export async function updateSchool(schoolId: string, formData: FormData): Promise<{ error?: string }> {
  const name = (formData.get("name") as string | null)?.trim();
  const shortName = (formData.get("shortName") as string | null)?.trim();
  const primaryColor = (formData.get("primaryColor") as string | null) ?? "#CCFF00";
  const logoUrl = (formData.get("logoUrl") as string | null)?.trim();

  if (!name) return { error: "School name is required." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("schools")
    .update({
      name,
      short_name: shortName || name.slice(0, 3).toUpperCase(),
      primary_color: primaryColor,
      logo_url: logoUrl || null,
    })
    .eq("id", schoolId);

  if (error) return { error: error.message };

  revalidatePath("/admin/network");
  return {};
}

export type ActionResult = { ok: boolean; error?: string };

/** Hide/show a school. Hidden schools drop out of onboarding + public
 *  directories but their leagues, teams, and match history stay intact. */
export async function setSchoolHidden(schoolId: string, hidden: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("schools").update({ is_active: !hidden }).eq("id", schoolId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Hard-delete a school only when it has no leagues (seasons) attached —
 *  otherwise those leagues would be orphaned. Hide it instead. */
export async function deleteSchool(schoolId: string): Promise<ActionResult> {
  const supabase = await createClient();

  const { count } = await supabase
    .from("seasons")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId);

  if (count && count > 0) {
    return {
      ok: false,
      error: `This school has ${count} league${count === 1 ? "" : "s"} attached and can't be deleted — hide it instead to remove it from public directories while keeping its history.`,
    };
  }

  const { error } = await supabase.from("schools").delete().eq("id", schoolId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}
