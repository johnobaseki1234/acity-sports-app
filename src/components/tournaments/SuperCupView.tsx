import Link from "next/link";
import { Radio, Trophy } from "lucide-react";
import { formatMatchDate, formatMatchTime } from "@/lib/utils/match";
import type { Match } from "@/lib/supabase/types";

type Props = {
  /** The actual Super Cup fixture, once an admin has scheduled it. */
  match: Match | null;
  /** Live-derived participants (league champion / cup champion or runner-up).
   *  Populate as soon as the league + Agha Cup are decided, even before the
   *  fixture is scheduled — so the bracket fills itself. */
  homeName?: string | null;
  awayName?: string | null;
  /** True when the away side is the cup RUNNER-UP (same-team rule fired). */
  awayIsRunnerUp?: boolean;
};

/** Single-match Super Cup decider — league champion vs cup champion. No series. */
export function SuperCupView({ match, homeName, awayName, awayIsRunnerUp }: Props) {
  const finished = match?.status === "finished";
  const live = match?.status === "live" || match?.status === "halftime";

  // Names resolve from the scheduled fixture if present, else the live-derived
  // champions, else TBD placeholders.
  const home = match?.home_team?.name ?? homeName ?? null;
  const away = match?.away_team?.name ?? awayName ?? null;
  const homeWon = finished && (match?.home_score ?? 0) > (match?.away_score ?? 0);
  const awayWon = finished && (match?.away_score ?? 0) > (match?.home_score ?? 0);

  const card = (
    <div className={`rounded-3xl border p-6 sm:p-8 bg-zinc-900/70 ${live ? "border-fenrix-volt/50 live-glow" : "border-white/10"}`}>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 sm:gap-8">
        <div className="text-right min-w-0">
          <p className={`text-xl sm:text-3xl font-black tracking-tight truncate ${home ? (homeWon ? "text-fenrix-volt" : "text-white") : "text-zinc-600 italic"}`}>
            {home ?? "TBD"}
          </p>
          <p className="text-[11px] font-bold text-zinc-500 uppercase tracking-wide">League Champion</p>
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          <span className={`text-4xl sm:text-6xl font-black tabular-nums ${homeWon ? "text-fenrix-volt" : "text-zinc-600"}`}>
            {finished || live ? match!.home_score : "–"}
          </span>
          <span className="text-2xl font-black text-zinc-600">:</span>
          <span className={`text-4xl sm:text-6xl font-black tabular-nums ${awayWon ? "text-fenrix-volt" : "text-zinc-600"}`}>
            {finished || live ? match!.away_score : "–"}
          </span>
        </div>
        <div className="text-left min-w-0">
          <p className={`text-xl sm:text-3xl font-black tracking-tight truncate ${away ? (awayWon ? "text-fenrix-volt" : "text-white") : "text-zinc-600 italic"}`}>
            {away ?? "TBD"}
          </p>
          <p className="text-[11px] font-bold text-zinc-500 uppercase tracking-wide">
            {awayIsRunnerUp ? "Cup Runner-up" : "Cup Champion"}
          </p>
        </div>
      </div>

      <div className="mt-5 flex justify-center">
        <span
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-black uppercase tracking-wide ${
            finished ? "bg-fenrix-volt text-black" : live ? "bg-fenrix-volt/15 text-fenrix-volt border border-fenrix-volt/30" : "bg-white/5 border border-white/10 text-zinc-400"
          }`}
        >
          {finished && <Trophy className="h-4 w-4" />}
          {live && <Radio className="h-4 w-4 animate-pulse" />}
          {finished
            ? `${homeWon ? home : away} — Super Cup Champions`
            : live
              ? "Live now"
              : match
                ? `${formatMatchDate(match.scheduled_at)} · ${formatMatchTime(match.scheduled_at)}${match.venue && match.venue !== "TBD" ? ` · ${match.venue}` : ""}`
                : home && away
                  ? "Fixture to be scheduled"
                  : "Awaiting League & Cup champions"}
        </span>
      </div>
    </div>
  );

  if (match) return <Link href={`/match/${match.id}`} className="block">{card}</Link>;
  return card;
}
