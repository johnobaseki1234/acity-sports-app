import { useEffect, useState } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import type { Match, Sport, Team } from "@/lib/supabase/types";

export type DisplayTeam = Pick<Team, "name" | "short_name" | "logo_url">;
export type DisplayMatch = Pick<Match,
  "status" | "current_period" | "period_start_time" | "started_at" | "clock_running" |
  "period_length_minutes" | "home_score" | "away_score" | "home_shootout_score" | "away_shootout_score"
> & {
  home: DisplayTeam | null;
  away: DisplayTeam | null;
  season: { sport: Pick<Sport, "slug" | "periods"> | null } | null;
};

const fields = `
  status,current_period,period_start_time,started_at,clock_running,period_length_minutes,
  home_score,away_score,home_shootout_score,away_shootout_score,
  home:teams!matches_home_team_id_fkey(name,short_name,logo_url),
  away:teams!matches_away_team_id_fkey(name,short_name,logo_url),
  season:seasons(sport:sports(slug,periods))
`;

export function useDisplayMatch(matchId: string) {
  const [snapshot, setSnapshot] = useState<{ match: DisplayMatch | null; at: number }>();
  const [failed, setFailed] = useState(false);
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const client = createPublicClient();
    let stopped = false;
    let pending = false;
    let request: AbortController | undefined;

    // Realtime is a signal only. Always re-read the public projection, including
    // after a rejoin. Serialize bursts so a slow response can't undo a newer one.
    async function refresh() {
      if (stopped || !navigator.onLine) return;
      if (request) {
        pending = true;
        return;
      }
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 9000);
      try {
        const { data, error } = await client.from("matches").select(fields)
          .eq("id", matchId).abortSignal(controller.signal).maybeSingle<DisplayMatch>();
        if (stopped || controller.signal.aborted || error) {
          if (!stopped) setFailed(true);
          return;
        }
        const at = Date.now();
        setSnapshot({ match: data, at });
        setNow(at);
        setFailed(false);
      } catch {
        if (!stopped) setFailed(true);
      } finally {
        clearTimeout(timeout);
        request = undefined;
        if (pending) {
          pending = false;
          void refresh();
        }
      }
    }

    function offline() {
      request?.abort();
      setFailed(true);
      setConnected(false);
    }
    function visible() {
      if (!document.hidden) void refresh();
    }
    if (navigator.onLine) void refresh();
    else offline();
    const channel = client.channel("display-" + matchId)
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "matches", filter: "id=eq." + matchId,
      }, refresh)
      .subscribe(status => {
        if (stopped) return;
        setConnected(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") void refresh();
      });
    const timer = setInterval(() => setNow(Date.now()), 1000);
    // A silent game is normal. A failed or overdue public read is stale.
    const poll = setInterval(refresh, 15000);
    window.addEventListener("offline", offline);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      request?.abort();
      clearInterval(timer);
      clearInterval(poll);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", visible);
      void client.removeChannel(channel);
    };
  }, [matchId]);

  const stale = failed || (!!snapshot && now - snapshot.at > 25000);
  return { match: snapshot?.match, now, stale, connected };
}
