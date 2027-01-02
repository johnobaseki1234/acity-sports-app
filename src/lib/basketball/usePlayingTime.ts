"use client";

import { useEffect, useMemo, useState } from "react";
import type { Match, MatchEvent } from "@/lib/supabase/types";
import { playingTime } from "./playingTime";

export function usePlayingTime(match: Match | undefined, events: MatchEvent[]) {
  const [now, setNow] = useState<number | null>(null);
  const running = match?.status === "live" && match.clock_running;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, match?.period_start_time]);
  return useMemo(() => match && (!running || now != null)
    ? playingTime(match, events, now ?? 0) : null, [match, events, running, now]);
}
