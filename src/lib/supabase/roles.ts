import { createClient } from "@/lib/supabase/server";

export type UserRole = "System_Admin" | "School_Scorer" | "Student_User";

export type RoleResult = {
  userId: string | null;
  role: UserRole | null;
  schoolId: string | null;
};

export async function getUserRole(): Promise<RoleResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return { userId: null, role: null, schoolId: null };

  const { data } = await supabase
    .from("user_roles")
    .select("role, school_id")
    .eq("user_id", user.id)
    .single();

  return {
    userId: user.id,
    role: (data?.role as UserRole) ?? null,
    schoolId: data?.school_id ?? null,
  };
}
