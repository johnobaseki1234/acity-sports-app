"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps server-rendered pages current without the user pressing refresh.
 *
 * Most Fenrix pages (fixtures, standings, team, player, tournaments) are React
 * Server Components, so new match events don't reach them until the route is
 * re-rendered. This mounts once in the root layout and calls `router.refresh()`
 * whenever the underlying data changes, or when the user returns to a tab they
 * left open.
 *
 * `router.refresh()` re-fetches the server component tree and reconciles it in
 * place: no full page load, no lost scroll position, and client state (open
 * tabs, drawers) survives.
 *
 * Deliberately NOT active on the live match screen or the scorer console —
 * both already own richer realtime subscriptions that patch individual rows,
 * and a route-level refresh underneath them would be redundant work.
 */
export function LiveDataRefresher() {
  const router = useRouter();
  const pathname = usePathname();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pages that manage their own realtime updates opt out entirely.
  const selfManaged = pathname.startsWith("/match/") || pathname.startsWith("/scorer/");

  useEffect(() => {
    if (selfManaged) return;

    const supabase = createClient();

    // Coalesce bursts — a lineup submission or a score cascade fires many rows
    // at once, and one refresh covers all of them.
    const scheduleRefresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 600);
    };

    const channel = supabase
      .channel("fenrix-global-refresh")
      .on("postgres_changes", { event: "*", schema: "public", table: "match_events" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_lineups" }, scheduleRefresh)
      .subscribe();

    // Coming back to a backgrounded tab: the socket may have been asleep, so
    // refresh once on return rather than trusting we caught every event.
    const onVisible = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      supabase.removeChannel(channel);
    };
  }, [router, selfManaged]);

  return null;
}
