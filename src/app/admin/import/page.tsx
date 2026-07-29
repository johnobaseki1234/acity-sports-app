import { createClient } from "@/lib/supabase/server";
import { BulkImportClient } from "./BulkImportClient";
import type { Season } from "@/lib/supabase/types";

export const metadata = { title: "Bulk Import — Fenrix Admin" };

export default async function BulkImportPage() {
  const supabase = await createClient();
  const { data: seasons } = await supabase
    .from("seasons")
    .select("*, sport:sports(*)")
    .eq("is_active", true)
    .order("name");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Bulk Import</h1>
        <p className="text-sm text-zinc-400 mt-1.5">
          Upload a roster CSV — teams are created automatically and enrolled in the league you pick.
        </p>
      </div>
      <BulkImportClient seasons={(seasons ?? []) as Season[]} />
    </div>
  );
}
