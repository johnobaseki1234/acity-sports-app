import { useEffect, useState } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import type { Match, MatchEvent, Sport, Team } from "@/lib/supabase/types";

type DisplayTeam = Pick<Team, "name" | "short_name" | "logo_url" | "primary_color" | "id">;
export type DisplayMatch = Pick<Match,
  "stage" | "scheduled_at" | "home_team_id" | "away_team_id" |
  "status" | "current_period" | "period_start_time" | "started_at" | "clock_running" |
  "period_length_minutes" | "home_score" | "away_score" | "home_shootout_score" | "away_shootout_score"
> & {
  home_team?: DisplayTeam;
  away_team?: DisplayTeam;
  season: { name: string; sport: Pick<Sport, "slug" | "periods"> | null } | null;
  events: MatchEvent[];
};

const fields = `
  status,current_period,period_start_time,started_at,clock_running,period_length_minutes,
  home_score,away_score,home_shootout_score,away_shootout_score,
  stage,scheduled_at,home_team_id,away_team_id,
  home_team:teams!matches_home_team_id_fkey(id,name,short_name,logo_url,primary_color),
  away_team:teams!matches_away_team_id_fkey(id,name,short_name,logo_url,primary_color),
  season:seasons(name,sport:sports(slug,periods)),
  events:match_events(id,event_type,team_id,period,match_minute,voided_at,created_at,
    player:players!match_events_player_id_fkey(name))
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
          .eq("id", matchId)
          .in("events.event_type", ["goal", "own_goal", "penalty_scored", "penalty_miss", "penalty_missed", "yellow_card", "red_card", "foul", "technical_foul"])
          .is("events.voided_at", null)
          .abortSignal(controller.signal).maybeSingle<DisplayMatch>();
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
      .on("postgres_changes", {
        event: "*", schema: "public", table: "match_events", filter: "match_id=eq." + matchId,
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
