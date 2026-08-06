"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { getActiveSeasons } from "@/lib/utils/leagues";

/** Sends visitors straight to their followed league's standings, falling back
 *  to the first active season's sport (not a hardcoded basketball). */
export default function StandingsRootPage() {
  const router = useRouter();
  const { leagueIds } = useLeagueOfInterest();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const seasons = await getActiveSeasons(supabase);
      if (cancelled) return;
      const preferred =
        seasons.find((s) => leagueIds.includes(s.id)) ?? seasons[0];
      const target = preferred?.sport?.slug
        ? `/standings/${preferred.sport.slug}${
            leagueIds.includes(preferred.id) ? `?season=${preferred.id}` : ""
          }`
        : "/standings/basketball";
      router.replace(target);
    })();
    return () => {
      cancelled = true;
    };
  }, [leagueIds, router]);

  // This page always redirects on mount (to the visitor's followed league, or
  // basketball as a default) — but that redirect only runs once JS hydrates.
  // A crawler reading the raw HTML, or a user on a slow connection in the gap
  // before the redirect fires, needs real content here rather than a blank
  // page (audit fix: /standings had no <h1>).
  return (
    <div className="min-h-screen flex items-center justify-center">
      <h1 className="sr-only">Standings | Fenrix Sports</h1>
      <Link href="/standings/basketball" className="text-sm text-zinc-400 hover:text-fenrix-volt">
        View standings
      </Link>
    </div>
  );
}
