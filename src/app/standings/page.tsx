"use client";

import { useEffect } from "react";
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

  return null;
}
