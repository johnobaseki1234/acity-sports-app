"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function deleteDemoRequest(id: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("demo_requests").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin/leads");
  return {};
}
