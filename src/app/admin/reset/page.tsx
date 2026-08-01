import { createClient } from "@/lib/supabase/server";
import { ResetCompetitionPanel, type ResettableSeason } from "@/components/admin/ResetCompetitionPanel";
import type { Season } from "@/lib/supabase/types";

export const metadata = { title: "Reset Competition Data — Fenrix Admin" };

export default async function ResetPage() {
  const supabase = await createClient();

  // Only top-level competitions are resettable targets. A cup/super-cup stage
  // is cleared as part of resetting its parent league, so offering it on its
  // own would let an admin strand a bracket half-reset.
  const { data } = await supabase
    .from("seasons")
    .select("id, name, is_active, start_date, parent_season_id, sport:sports(name, slug)")
    .is("parent_season_id", null)
    .order("is_active", { ascending: false })
    .order("start_date", { ascending: false });

  const seasons: ResettableSeason[] = ((data ?? []) as unknown as (Season & {
    sport?: { name: string; slug: string };
  })[]).map((s) => ({
    id: s.id,
    name: s.name,
    isActive: !!s.is_active,
    sportName: s.sport?.name ?? "",
  }));

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Season Reset</h1>
        <p className="text-sm text-zinc-400 mt-1.5">
          Start one competition over without rebuilding your league. Everything that season produced
          is cleared; every identity record — and every other competition in the network — stays.
        </p>
      </div>
      <ResetCompetitionPanel seasons={seasons} />
    </div>
  );
}
