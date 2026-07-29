"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { getActiveSeasons } from "@/lib/utils/leagues";

/** Sends visitors straight to their followed league's standings, falling back to basketball. */
export default function StandingsRootPage() {
  const router = useRouter();
  const { leagueIds } = useLeagueOfInterest();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let target = "/standings/basketball";
      if (leagueIds.length > 0) {
        const supabase = createClient();
        const seasons = await getActiveSeasons(supabase);
        const preferred = seasons.find((s) => leagueIds.includes(s.id));
        if (preferred?.sport?.slug) {
          target = `/standings/${preferred.sport.slug}?season=${preferred.id}`;
        }
      }
      if (!cancelled) router.replace(target);
    })();
    return () => {
      cancelled = true;
    };
  }, [leagueIds, router]);

  return null;
}
