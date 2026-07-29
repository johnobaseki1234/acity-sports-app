import { redirect } from "next/navigation";
import { getUserRole } from "@/lib/supabase/roles";

export default async function ScorerLayout({ children }: { children: React.ReactNode }) {
  const { userId, role } = await getUserRole();
  if (!userId) redirect("/login");
  if (role !== "System_Admin" && role !== "School_Scorer") redirect("/");

  return (
    <div className="min-h-screen bg-fenrix-charcoal text-white">
      {children}
    </div>
  );
}
