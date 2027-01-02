import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Match, MatchLineup, Player } from "@/lib/supabase/types";
import { FOOTBALL_FORMATION, FOOTBALL_SIZE } from "@/lib/tournament/formations";
import { fetchSuspendedPlayerIds } from "@/lib/discipline/suspensions";

type Side = "home" | "away";
type Picks = Record<Side, string[]>;

export function useStartingLineups(db: SupabaseClient, match: Match, basketball: boolean, home: Player[], away: Player[]) {
  const [submitted, setSubmitted] = useState<MatchLineup[]>([]);
  const [picks, setPicks] = useState<Picks>({ home: [], away: [] });
  const [suspended, setSuspended] = useState(new Set<string>());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const size = basketball ? 5 : FOOTBALL_SIZE;
  const load = useCallback(async () => {
    const [result, bans] = await Promise.all([
      db.from("match_lineups").select("*").eq("match_id", match.id)
        .eq("is_starter", true).not("submitted_at", "is", null).order("player_id"),
      fetchSuspendedPlayerIds(db, match.season_id, { requireConfirmation: match.status === "scheduled" }),
    ]);
    if (result.error || !result.data) throw new Error("Lineups unavailable");
    return { rows: result.data as MatchLineup[], bans };
  }, [db, match.id, match.season_id, match.status]);

  const apply = useCallback(({ rows, bans }: Awaited<ReturnType<typeof load>>) => {
    setSubmitted(rows);
    setSuspended(bans);
    setFailed(false);
  }, []);

  // Focus, realtime and manual retries can overlap with the pregame check.
  // Only the newest request may replace a coach submission or clear an error.
  const reload = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const fresh = await load();
      if (request !== latest.current) return;
      apply(fresh);
      return fresh;
    } catch {
      if (request === latest.current) setFailed(true);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [apply, load]);

  useEffect(() => {
    const refresh = () => { void reload(); };
    refresh();
    if (match.status !== "scheduled") return () => { latest.current++; };
    window.addEventListener("focus", refresh);
    const channel = db.channel("starters-" + match.id).on("postgres_changes", {
      event: "*", schema: "public", table: "match_lineups", filter: "match_id=eq." + match.id,
    }, refresh).subscribe();
    return () => {
      latest.current++;
      window.removeEventListener("focus", refresh);
      void db.removeChannel(channel);
    };
  }, [reload, match.status, match.id, db]);

  function eligibleStarter(p: Player) {
    return p.is_active !== false && p.status !== "retired" && p.status !== "alumni" && !suspended.has(p.id);
  }
  function coach(side: Side) {
    const rows = submitted.filter(r => r.team_id === (side === "home" ? match.home_team_id : match.away_team_id));
    const roster = side === "home" ? home : away;
    if (rows.length !== size || new Set(rows.map(r => r.player_id)).size !== size ||
        rows.some(row => !roster.some(p => p.id === row.player_id && eligibleStarter(p)))) return [];
    if (basketball) return rows.map(r => r.player_id);
    const ids = FOOTBALL_FORMATION.map(slot => rows.find(r => r.slot_id === slot.id)?.player_id ?? "");
    return ids.every(Boolean) ? ids : [];
  }
  const coaches = { home: coach("home"), away: coach("away") };
  const coachSides = { home: !!coaches.home.length, away: !!coaches.away.length };
  const starters = {
    home: coachSides.home ? coaches.home : picks.home,
    away: coachSides.away ? coaches.away : picks.away,
  };
  const ready = !loading && !failed && (["home","away"] as const).every(side => {
    const ids = starters[side];
    const roster = side === "home" ? home : away;
    return ids.length === size && ids.filter(Boolean).length === size && new Set(ids).size === size &&
      ids.every(id => roster.some(p => p.id === id && eligibleStarter(p)));
  });
  async function verify() {
    const fresh = await reload();
    return !!fresh && JSON.stringify(fresh.rows) === JSON.stringify(submitted) &&
      ![...starters.home, ...starters.away].some(id => fresh.bans.has(id));
  }

  return { submitted, starters, coachSides, eligibleStarter, ready, verify, failed, loading, setPicks, reload };
}
