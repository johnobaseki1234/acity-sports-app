"use server";

import { revalidatePath } from "next/cache";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";

function slugify(name: string) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function addSchool(formData: FormData): Promise<{ error?: string }> {
  const name = (formData.get("name") as string | null)?.trim();
  const shortName = (formData.get("shortName") as string | null)?.trim();
  const primaryColor = (formData.get("primaryColor") as string | null) ?? "#CCFF00";
  const logoUrl = (formData.get("logoUrl") as string | null)?.trim();

  if (!name) return { error: "School name is required." };

  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };
  const { supabase } = admin.ctx;
  const { error } = await supabase.from("schools").insert({
    name,
    short_name: shortName || name.slice(0, 3).toUpperCase(),
    slug: slugify(name),
    primary_color: primaryColor,
    logo_url: logoUrl || null,
  });

  if (error) return { error: error.message };

  await auditLog(admin.ctx.userId, "school.create", { type: "school", label: name });
  revalidatePath("/admin/network");
  return {};
}

export async function updateSchool(schoolId: string, formData: FormData): Promise<{ error?: string }> {
  const name = (formData.get("name") as string | null)?.trim();
  const shortName = (formData.get("shortName") as string | null)?.trim();
  const primaryColor = (formData.get("primaryColor") as string | null) ?? "#CCFF00";
  const logoUrl = (formData.get("logoUrl") as string | null)?.trim();

  if (!name) return { error: "School name is required." };

  const admin = await checkAdmin();
  if (!admin.ok) return { error: admin.error };
  const { supabase } = admin.ctx;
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

  await auditLog(admin.ctx.userId, "school.update", { type: "school", id: schoolId, label: name });
  revalidatePath("/admin/network");
  return {};
}

export type ActionResult = { ok: boolean; error?: string };

/** Hide/show a school. Hidden schools drop out of onboarding + public
 *  directories but their leagues, teams, and match history stay intact. */
export async function setSchoolHidden(schoolId: string, hidden: boolean): Promise<ActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { error } = await admin.ctx.supabase.from("schools").update({ is_active: !hidden }).eq("id", schoolId);
  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, hidden ? "school.hide" : "school.unhide", { type: "school", id: schoolId });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Hard-delete a school only when it has no leagues (seasons) attached —
 *  otherwise those leagues would be orphaned. Hide it instead. */
export async function deleteSchool(schoolId: string): Promise<ActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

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
  await auditLog(admin.ctx.userId, "school.delete", { type: "school", id: schoolId });
  revalidatePath("/", "layout");
  return { ok: true };
}
