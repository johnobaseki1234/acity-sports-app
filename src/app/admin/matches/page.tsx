import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Plus, CalendarRange } from "lucide-react";
import type { Match } from "@/lib/supabase/types";
import { MatchesListClient } from "@/components/admin/MatchesListClient";

const MATCH_SELECT = `*, home_team:teams!matches_home_team_id_fkey(*), away_team:teams!matches_away_team_id_fkey(*), season:seasons(*, sport:sports(*))`;

export default async function MatchesPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("matches")
    .select(MATCH_SELECT)
    .order("scheduled_at", { ascending: false })
    .limit(50);
  const matches = (data ?? []) as Match[];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Matches</h1>
        <Link href="/admin/matches/new" className="btn-primary gap-2"><Plus className="h-4 w-4" /> Schedule</Link>
      </div>

      {matches.length === 0 ? (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl py-14 text-center shadow-lg">
          <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-3xl bg-fenrix-volt/10 text-fenrix-volt">
            <CalendarRange className="h-8 w-8" strokeWidth={1.75} />
          </div>
          <p className="text-zinc-500 dark:text-zinc-400">No matches scheduled yet.</p>
        </div>
      ) : (
        <MatchesListClient matches={matches} />
      )}
    </div>
  );
}
