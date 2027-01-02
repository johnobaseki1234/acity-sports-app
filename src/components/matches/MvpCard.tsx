"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Trophy, Star } from "lucide-react";
import type { Match, MatchEvent, MatchLineup, Player, Sport } from "@/lib/supabase/types";
import { buildFootballPlayerLine } from "@/lib/football/matchRating";
import { playingTime } from "@/lib/basketball/playingTime";
import { calculateBasketballRating } from "@/lib/ratings/basketball";

type Props = {
  matchId: string;
  sportSlug: "football" | "basketball";
};

type MvpProfile = {
  id: string;
  name: string;
  jersey_number: string | number | null;
  position: string | null;
  team_name: string;
  team_slug: string | null;
  /** 0.0–10.0 match rating from the shared engine. */
  score: number;
};

/**
 * Match MVP crowned by the SAME rating engines the box score and match report
 * use (`lib/ratings/*`) — not a second, hand-rolled scoring system.
 *
 * The previous implementation duplicated the football/basketball weights inline
 * with an O(n²) assist lookup and heavy `any`, so it could disagree with every
 * other surface about who played best. This delegates to `buildFootballPlayerLine`
 * (football) and `calculateBasketballRating` (basketball), which are unit-tested.
 */
export default function MvpCard({ matchId, sportSlug }: Props) {
  const supabase = createClient();
  const [mvp, setMvp] = useState<MvpProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function calculateMvp() {
      // Match row carries the sport (periods/scoring_rules) the rating engine needs.
      const { data: match } = await supabase
        .from("matches")
        .select("*, season:seasons(*, sport:sports(*))")
        .eq("id", matchId)
        .single<Match>();

      const sport = match?.season?.sport as Sport | undefined;
      if (!match || !sport) {
        if (!cancelled) setLoading(false);
        return;
      }

      // Voided rows are struck from the ledger and must never reach a rating.
      const [{ data: events }, { data: lineups }, { data: roster }] = await Promise.all([
        supabase
          .from("match_events")
          .select("*")
          .eq("match_id", matchId)
          .is("voided_at", null),
        supabase.from("match_lineups").select("*").eq("match_id", matchId),
        supabase
          .from("players")
          .select("*, team:teams(name, slug)")
          .in("team_id", [match.home_team_id, match.away_team_id]),
      ]);

      if (cancelled) return;

      const evs = (events ?? []) as MatchEvent[];
      const lus = (lineups ?? []) as MatchLineup[];
      const players = (roster ?? []) as unknown as (Player & {
        team?: { name: string; slug: string | null };
      })[];

      if (evs.length === 0 || players.length === 0) {
        setLoading(false);
        return;
      }

      let best: MvpProfile | null = null;
      let bestScore = -Infinity;

      const consider = (player: (typeof players)[number], score: number) => {
        if (score > bestScore && score > 0) {
          bestScore = score;
          best = {
            id: player.id,
            name: player.name,
            jersey_number: player.jersey_number ?? null,
            position: player.position ?? null,
            team_name: player.team?.name ?? "Unknown Team",
            team_slug: player.team?.slug ?? null,
            score: Math.round(score * 10) / 10,
          };
        }
      };

      if (sportSlug === "football") {
        for (const player of players) {
          const line = buildFootballPlayerLine({ player, events: evs, lineups: lus, sport, match });
          if (line.rating.rating !== null) consider(player, line.rating.rating);
        }
      } else {
        const time = playingTime(match, evs, Date.now());
        for (const player of players) {
          if (time && !time.totals.get(player.id)) continue;
          const own = evs.filter((e) => e.player_id === player.id || e.assist_player_id === player.id);
          if (own.length === 0) continue;
          consider(player, calculateBasketballRating(own));
        }
      }

      setMvp(best);
      setLoading(false);
    }

    calculateMvp();
    return () => {
      cancelled = true;
    };
  }, [matchId, sportSlug, supabase]);

  if (loading) {
    return (
      <div className="w-full max-w-sm bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 animate-pulse h-36" />
    );
  }

  if (!mvp) return null;

  return (
    <div className="w-full max-w-sm bg-gradient-to-br from-amber-500/10 to-transparent border border-amber-500/20 rounded-2xl p-5 relative overflow-hidden shadow-xl">
      {/* Visual background accents */}
      <Trophy className="absolute right-[-10px] bottom-[-10px] h-32 w-32 text-amber-500/5 stroke-[1]" />

      <div className="flex justify-between items-start mb-4">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-md">
            Match MVP
          </span>
          <h4 className="text-lg font-extrabold text-zinc-900 dark:text-white mt-1.5 leading-none">
            <Link href={`/player/${mvp.id}`} className="hover:underline">
              {mvp.name}
            </Link>
          </h4>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {mvp.team_slug ? (
              <Link href={`/team/${mvp.team_slug}`} className="hover:underline">
                {mvp.team_name}
              </Link>
            ) : (
              mvp.team_name
            )}{" "}
            · #{mvp.jersey_number ?? "?"}
            {mvp.position ? ` (${mvp.position})` : ""}
          </p>
        </div>

        <div className="text-right">
          <div className="text-2xl font-black text-amber-500 font-mono">{mvp.score.toFixed(1)}</div>
          <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Match Rating
          </span>
        </div>
      </div>

      <div className="border-t border-zinc-200 dark:border-zinc-800/60 pt-3 flex items-center justify-between text-xs font-semibold text-zinc-600 dark:text-zinc-400">
        <span className="flex items-center gap-1">
          <Star className="h-3.5 w-3.5 text-amber-500" /> Performance Leader
        </span>
        <span className="text-[11px] bg-zinc-200/60 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 px-2 py-0.5 rounded-md font-mono">
          {sportSlug.toUpperCase()}
        </span>
      </div>
    </div>
  );
}
