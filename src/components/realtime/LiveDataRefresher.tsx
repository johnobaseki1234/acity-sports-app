"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps server-rendered pages current without the user pressing refresh.
 *
 * Most Fenrix pages (fixtures, standings, team, player, tournaments) are React
 * Server Components, so new results don't reach them until the route is
 * re-rendered. This mounts once in the root layout and calls `router.refresh()`
 * when the underlying data changes, or when the user returns to a tab they
 * left open.
 *
 * `router.refresh()` re-fetches the server component tree and reconciles it in
 * place: no full page load, no lost scroll position, and client state (open
 * tabs, drawers) survives.
 *
 * ── Why this is throttled so aggressively ───────────────────────────────────
 * This component is mounted for EVERY visitor on EVERY page. It previously
 * subscribed to `match_events` and `match_lineups` as well, with a 600ms
 * debounce and no ceiling. A scored basketball game writes 150–250 ledger
 * rows, so with 200 people watching that was ~40,000 full RSC re-renders —
 * each one re-running that route's Supabase queries. It degraded worst at
 * exactly the moment the most people were watching.
 *
 * Two changes bound it:
 *
 *   1. Only `matches` is subscribed. Nothing outside a match page renders
 *      individual events or lineups — standings, fixtures, team and player
 *      pages all key off the match row, whose score the ledger trigger already
 *      recomputes on every event. The two high-volume tables bought nothing.
 *   2. A debounce plus a hard minimum interval caps refreshes at a fixed rate
 *      per client no matter how fast events arrive, and a hidden tab does no
 *      work at all until the user comes back.
 *
 * Deliberately NOT active on the live match screen or the scorer consoles —
 * they already own richer realtime subscriptions that patch individual rows,
 * and a route-level refresh underneath them would be redundant work.
 */

/** Wait this long after a change before refreshing, to swallow bursts. */
const DEBOUNCE_MS = 4_000;
/** Never refresh more often than this, however many changes arrive. */
const MIN_INTERVAL_MS = 15_000;

export function LiveDataRefresher() {
  const router = useRouter();
  const pathname = usePathname();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRefresh = useRef(0);

  // Pages that manage their own realtime updates opt out entirely.
  const selfManaged =
    pathname.startsWith("/match/") ||
    pathname.startsWith("/scorer/") ||
    pathname.startsWith("/score/");

  useEffect(() => {
    if (selfManaged) return;

    const supabase = createClient();

    const doRefresh = () => {
      lastRefresh.current = Date.now();
      router.refresh();
    };

    /** Schedule a refresh, honouring both the debounce and the rate floor. */
    const scheduleRefresh = () => {
      // A backgrounded tab is not being read — do no work at all. The
      // visibility handler resyncs when the user comes back.
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (timer.current) clearTimeout(timer.current);
      const sinceLast = Date.now() - lastRefresh.current;
      // Push the fire time out far enough to respect the floor, so a burst of
      // 200 events still costs exactly one refresh per MIN_INTERVAL_MS.
      const wait = Math.max(DEBOUNCE_MS, MIN_INTERVAL_MS - sinceLast);
      timer.current = setTimeout(doRefresh, wait);
    };

    const channel = supabase
      .channel("fenrix-global-refresh")
      // `matches` only. Score changes reach this row via the ledger trigger,
      // so subscribing to match_events as well would multiply the traffic
      // without surfacing anything a non-match page renders.
      .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, scheduleRefresh)
      .subscribe();

    // Coming back to a backgrounded tab: the socket may have been asleep, so
    // resync on return rather than trusting we caught every message — still
    // rate-floored, so tab-flicking can't hammer the server.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (timer.current) clearTimeout(timer.current);
      const sinceLast = Date.now() - lastRefresh.current;
      timer.current = setTimeout(doRefresh, Math.max(0, MIN_INTERVAL_MS - sinceLast));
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
