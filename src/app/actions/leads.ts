"use server";

import { createClient } from "@/lib/supabase/server";

export type DemoRequestInput = {
  name: string;
  schoolEmail: string;
  role: "coach" | "director" | "student" | "other";
};

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Public lead-capture for the "Bring Fenrix to your school" drawer billboard. */
export async function submitDemoRequest(input: DemoRequestInput): Promise<ActionResult> {
  const name = input.name.trim();
  const schoolEmail = input.schoolEmail.trim();
  if (!name) return { ok: false, error: "Your name is required." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(schoolEmail)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (!["coach", "director", "student", "other"].includes(input.role)) {
    return { ok: false, error: "Pick a role." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("demo_requests").insert({
    name,
    school_email: schoolEmail,
    role: input.role,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
