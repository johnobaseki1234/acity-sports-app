import { createClient } from "@/lib/supabase/server";
import { PendingAccountsPanel } from "@/components/admin/PendingAccountsPanel";
import type { Profile } from "@/lib/supabase/types";

export default async function AdminUsersPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  return (
    <div className="space-y-6">
      <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Pending Accounts</h1>
      <PendingAccountsPanel profiles={(data ?? []) as Profile[]} />
    </div>
  );
}
