"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { getActiveSeasons, selectedLeagues } from "@/lib/utils/leagues";

export default function StandingsRootPage() {
  const router = useRouter();
  const { leagueIds, ready } = useLeagueOfInterest();
  const [state, setState] = useState<"loading" | "empty" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    async function load() {
      try {
        const seasons = (await getActiveSeasons(createClient(), { throwOnError: true }))
          .filter(s => s.sport?.slug);
        if (cancelled) return;
        const first = selectedLeagues(seasons, leagueIds)[0] ?? seasons[0];
        if (!first) return setState("empty");
        router.replace("/standings/" + first.sport!.slug + "?season=" + encodeURIComponent(first.id));
      } catch {
        if (!cancelled) setState("error");
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [ready, leagueIds, router, attempt]);

  return (
    <section className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
      <Trophy className="h-8 w-8 text-fenrix-volt" />
      <h1 className="text-2xl font-black">Standings</h1>
      <p role="status" className="text-sm text-zinc-400">
        {state === "loading" ? "Loading leagues..." : state === "empty" ? "No active leagues right now." : "Could not load leagues. Check your connection."}
      </p>
      {state === "error" && <button className="fx-btn fx-btn-md fx-btn-volt" onClick={() => {
        setState("loading");
        setAttempt(n => n + 1);
      }}>Try again</button>}
      {state === "empty" && <Link href="/fixtures" className="text-fenrix-volt">View fixtures</Link>}
    </section>
  );
}
