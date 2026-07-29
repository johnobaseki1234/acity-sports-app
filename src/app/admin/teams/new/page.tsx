import { createClient } from "@/lib/supabase/server";
import { TeamForm } from "@/components/admin/TeamForm";
import type { Season } from "@/lib/supabase/types";

export default async function NewTeamPage() {
  const supabase = await createClient();
  const { data: seasons } = await supabase
    .from("seasons")
    .select("*, sport:sports(*)")
    .eq("is_active", true)
    .order("name");

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold mb-6">New Team</h1>
      <TeamForm seasons={(seasons ?? []) as Season[]} />
    </div>
  );
}
