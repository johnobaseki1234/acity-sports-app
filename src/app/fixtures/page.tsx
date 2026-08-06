import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import { CalendarDays } from "lucide-react";
import { FixturesCalendar } from "@/components/fixtures/FixturesCalendar";
import { getActiveSeasons } from "@/lib/utils/leagues";
import type { Match } from "@/lib/supabase/types";

// Fixtures are identical for every visitor and change on the order of minutes,
// so serve a statically-rendered page and refresh it at most once a minute
// instead of a cold set of Supabase reads on every hit (audit M4). Was
// force-dynamic — the opposite of what this read-only calendar needs.
export const revalidate = 60;

export const metadata: Metadata = {
  title: "Fixtures",
  description: "The full schedule of upcoming and past fixtures across every active Fenrix sport.",
};

const MATCH_SELECT = `
  *,
  home_team:teams!matches_home_team_id_fkey(*),
  away_team:teams!matches_away_team_id_fkey(*),
  season:seasons(*, sport:sports(*))
`;

export default async function FixturesPage() {
  const supabase = createPublicClient();
  const [{ data }, seasons] = await Promise.all([
    supabase.from("matches").select(MATCH_SELECT).order("scheduled_at", { ascending: true }),
    // Tournament games belong in the calendar too — only standings/league picker hide them.
    getActiveSeasons(supabase, { includeTournaments: true }),
  ]);

  const allMatches = (data ?? []) as Match[];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2.5 text-4xl font-black tracking-tight text-white">
          <CalendarDays className="h-8 w-8 text-fenrix-volt" />
          Fixtures
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">Pick a date to see the day&apos;s games — the full season, one day at a time.</p>
      </div>

      <FixturesCalendar allMatches={allMatches} seasons={seasons} />
    </div>
  );
}
