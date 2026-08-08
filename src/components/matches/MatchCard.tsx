"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import type { Match } from "@/lib/supabase/types";
import { formatMatchTime, periodShortTag } from "@/lib/utils/match";
import { SportIcon } from "@/components/ui/SportIcon";
import { FriendlyBadge } from "@/components/ui/FriendlyBadge";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { matchCompetitionName } from "@/lib/competitions/labels";
import { formatMatchScoreline, penaltyWinnerText, resolveMatchResult } from "@/lib/utils/matchResult";

type Props = { match: Match };

export function MatchCard({ match }: Props) {
  const router = useRouter();
  const isLive = match.status === "live" || match.status === "halftime";
  const isFinished = match.status === "finished";
  const showScore = isLive || isFinished;

  const homeName = match.home_team?.name ?? match.home_team?.short_name ?? "Home";
  const awayName = match.away_team?.name ?? match.away_team?.short_name ?? "Away";
  const result = resolveMatchResult(match);
  const homeWon = isFinished && result.winnerId === match.home_team_id;
  const awayWon = isFinished && result.winnerId === match.away_team_id;
  const penaltyText = isFinished ? penaltyWinnerText(match) : null;
  const cardLabel = showScore
    ? `${homeName} ${formatMatchScoreline(match)} ${awayName}`
    : `${homeName} vs ${awayName}, ${formatMatchTime(match.scheduled_at)}`;

  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={cardLabel}
      onClick={() => router.push(`/match/${match.id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          router.push(`/match/${match.id}`);
        }
      }}
      className={`group relative block cursor-pointer bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border rounded-3xl p-4 sm:p-5 shadow-lg transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl ${
        isLive
          ? "border-fenrix-volt/40 live-glow"
          : "border-zinc-200 dark:border-zinc-800 hover:border-fenrix-volt/40"
      }`}
    >
      {/* Team-colour accent bar */}
      <div className="absolute left-0 top-5 bottom-5 w-1 rounded-full overflow-hidden flex flex-col">
        <span className="flex-1" style={{ background: match.home_team?.primary_color ?? "#dc2626" }} />
        <span className="flex-1" style={{ background: match.away_team?.primary_color ?? "#991b1b" }} />
      </div>

      {/* Meta row */}
      <div className="flex items-center justify-between mb-3 pl-3">
        <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-400 dark:text-zinc-500 truncate">
          <SportIcon slug={match.season?.sport?.slug} className="h-4 w-4 shrink-0" />
          {match.match_type === "friendly" ? (
            <FriendlyBadge />
          ) : match.is_forfeit ? (
            <FriendlyBadge label="Forfeit" />
          ) : (
            <>
              <span className="truncate">{matchCompetitionName(match)}</span>
              {match.matchday ? <span className="text-zinc-300 dark:text-zinc-600">· MD{match.matchday}</span> : null}
            </>
          )}
        </span>
        <StatusBadge match={match} />
      </div>

      {/* Score row */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3 pl-3">
        <TeamSide team={match.home_team} won={homeWon} lost={awayWon} />

        <div className="text-center px-1 shrink-0">
          {showScore ? (
            <div
              role={isLive ? "status" : undefined}
              aria-live={isLive ? "polite" : undefined}
              aria-atomic={isLive ? "true" : undefined}
              className={`text-4xl sm:text-5xl font-black tracking-tight tabular-nums leading-none ${
                isLive ? "text-fenrix-volt dark:text-fenrix-volt" : "text-zinc-900 dark:text-white"
              }`}
            >
              <span className={homeWon ? "text-fenrix-volt dark:text-fenrix-volt" : awayWon ? "text-zinc-400 dark:text-zinc-500" : ""}>
                {match.home_score}
              </span>
              <span className="text-zinc-300 dark:text-zinc-600 mx-1 sm:mx-1.5 font-light">–</span>
              <span className={awayWon ? "text-fenrix-volt dark:text-fenrix-volt" : homeWon ? "text-zinc-400 dark:text-zinc-500" : ""}>
                {match.away_score}
              </span>
            </div>
          ) : (
            <div className="px-3 py-1.5 rounded-xl bg-black/5 dark:bg-white/5 text-sm font-bold text-zinc-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">
              {formatMatchTime(match.scheduled_at)}
            </div>
          )}
        </div>

        <TeamSide team={match.away_team} won={awayWon} lost={homeWon} />
      </div>

      {penaltyText && (
        <div className="mt-3 pl-3 text-center text-[11px] font-black uppercase tracking-wider text-fenrix-volt">
          {penaltyText}
        </div>
      )}

      {/* Venue */}
      {match.venue && (
        <div className="mt-3 pl-3 flex items-center justify-center gap-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
          <MapPin className="h-3 w-3" /> {match.venue}
        </div>
      )}
    </div>
  );
}

function TeamSide({
  team,
  won,
  lost,
}: {
  team?: { name: string; short_name: string; slug?: string; primary_color: string; logo_url?: string | null };
  won?: boolean;
  lost?: boolean;
}) {
  const textClass = won
    ? "text-fenrix-volt dark:text-fenrix-volt"
    : lost
      ? "text-zinc-400 dark:text-zinc-500"
      : "text-zinc-900 dark:text-white";
  return (
    <div className="min-w-0 flex flex-col items-center gap-2 text-center">
      {team?.logo_url ? (
        <div className="relative h-12 w-12 shrink-0 rounded-2xl overflow-hidden bg-white/5 border border-black/5 dark:border-white/10 shadow-md">
          <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="48px" />
        </div>
      ) : (
        <span
          className="grid place-items-center h-12 w-12 shrink-0 rounded-2xl text-xs font-black text-white shadow-md"
          style={{ background: team?.primary_color ?? "#52525b" }}
        >
          {team?.short_name?.slice(0, 3).toUpperCase()}
        </span>
      )}
      {team?.slug ? (
        <Link
          href={`/team/${team.slug}`}
          onClick={(e) => e.stopPropagation()}
          className={`block w-full font-bold text-xs sm:text-sm leading-tight truncate hover:underline ${textClass}`}
        >
          {team?.name ?? team?.short_name}
        </Link>
      ) : (
        <span className={`block w-full font-bold text-xs sm:text-sm leading-tight truncate ${textClass}`}>
          {team?.name ?? team?.short_name}
        </span>
      )}
    </div>
  );
}

function StatusBadge({ match }: { match: Match }) {
  const sportSlug = match.season?.sport?.slug;

  if (match.status === "live") {
    const isOT = sportSlug === "basketball" && match.current_period > 4;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-fenrix-volt/10 dark:bg-fenrix-volt/20 text-fenrix-volt dark:text-fenrix-volt text-[11px] font-bold px-2.5 py-1 animate-pulse">
        <span className="h-1.5 w-1.5 rounded-full bg-fenrix-volt dark:bg-fenrix-volt" />
        LIVE{isOT ? ` · OT${match.current_period - 4}` : ""}
      </span>
    );
  }
  if (match.status === "halftime") {
    // basketball → Q1 / HT / Q3 (which quarter just ended); football → HT; volleyball → SB
    const label = periodShortTag(match);
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-bold px-2.5 py-1">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
        {label}
      </span>
    );
  }
  if (match.status === "finished") {
    return (
      <span className="rounded-full bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-300 text-[11px] font-bold px-2.5 py-1">
        FINISHED
      </span>
    );
  }
  if (match.status === "postponed") {
    return <span className="rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-[11px] font-bold px-2.5 py-1">PPD</span>;
  }
  return (
    <span className="rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-[11px] font-bold px-2.5 py-1">
      UPCOMING
    </span>
  );
}
