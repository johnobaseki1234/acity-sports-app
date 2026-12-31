"use client";

import { coverStyle } from "@/lib/match/cover";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Radio, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SportIcon } from "@/components/ui/SportIcon";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { formatMatchDate, formatMatchTime, periodShortTag } from "@/lib/utils/match";
import { matchCompetitionName } from "@/lib/competitions/labels";
import { getShootoutScore, penaltyWinnerText, resolveMatchResult } from "@/lib/utils/matchResult";
import type { Match, Team } from "@/lib/supabase/types";

/**
 * MARQUEE MATCH — the one game that owns the top of Home.
 *
 * Home used to open with a rail of identical small chips, so a live derby and a
 * mid-table filler competed for the same 168px. This promotes the single most
 * important fixture (live first, else the next kickoff) into a broadcast-scale
 * hero, and the rest drop to a secondary rail beneath it — the dominance
 * hierarchy a sports home page is supposed to have.
 *
 * Live scores update in place over the same realtime channel the tape uses;
 * every value shown is real match data, nothing is generated.
 */

export function MarqueeMatch({ match: initial, cover }: { cover?: string; match: Match }) {
  const supabase = createClient();
  const [match, setMatch] = useState(initial);

  useEffect(() => setMatch(initial), [initial]);

  useEffect(() => {
    const channel = supabase
      .channel(`marquee-${initial.id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${initial.id}` },
        (payload) => setMatch((prev) => ({ ...prev, ...payload.new }))
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.id]);

  const isLive = match.status === "live" || match.status === "halftime";
  const isFinished = match.status === "finished";
  const showScore = isLive || isFinished;
  const tag = periodShortTag(match);
  const result = resolveMatchResult(match);
  const shootout = getShootoutScore(match);
  const penaltyText = isFinished ? penaltyWinnerText(match) : null;
  const homeWon = isFinished && result.winnerId === match.home_team_id;
  const awayWon = isFinished && result.winnerId === match.away_team_id;

  const homeColor = match.home_team?.primary_color ?? "#1f2937";
  const awayColor = match.away_team?.primary_color ?? "#1f2937";

  return (
    <Link
      href={`/match/${match.id}`}
      className="group fx-tap block overflow-hidden rounded-2xl border border-white/10 bg-fenrix-charcoal transition-colors hover:border-fenrix-volt/40"
    >
      <div className="relative" style={coverStyle(cover)}>
        {/* Team-coloured ambient wash — identity without overwhelming the score. */}
        <div aria-hidden hidden={Boolean(cover)} className="pointer-events-none absolute inset-0">
          <div className="absolute -left-16 -top-20 h-56 w-56 rounded-full blur-3xl opacity-40" style={{ background: homeColor }} />
          <div className="absolute -right-16 -bottom-20 h-56 w-56 rounded-full blur-3xl opacity-40" style={{ background: awayColor }} />
        </div>

        <div className="relative px-4 pt-3.5 sm:px-6 sm:pt-5">
          {/* Context + status */}
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <SportIcon slug={match.season?.sport?.slug} className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span className="truncate text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                {match.match_type === "friendly" ? "Friendly" : matchCompetitionName(match) || "Fixture"}
              </span>
            </span>
            {isLive ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-fenrix-volt px-2.5 py-1 text-[11px] font-black text-black">
                <Radio className="h-3 w-3 animate-pulse" />
                {tag || "LIVE"}
              </span>
            ) : isFinished ? (
              <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-zinc-400">
                Full-time
              </span>
            ) : (
              <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-bold tabular-nums text-zinc-300">
                {formatMatchDate(match.scheduled_at)} · {formatMatchTime(match.scheduled_at)}
              </span>
            )}
          </div>

          {/* Teams & score */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-5 sm:gap-5 sm:py-7">
            <MarqueeSide team={match.home_team} align="right" won={homeWon} lost={awayWon} />
            <div className="shrink-0 text-center">
              {showScore ? (
                <div
                  role={isLive ? "status" : undefined}
                  aria-live={isLive ? "polite" : undefined}
                  aria-atomic={isLive ? "true" : undefined}
                  aria-label={isLive ? `${match.home_team?.name ?? "Home"} ${match.home_score ?? 0}, ${match.away_team?.name ?? "Away"} ${match.away_score ?? 0}` : undefined}
                  className="flex items-center justify-center gap-2 sm:gap-3"
                >
                  <Digit value={match.home_score ?? 0} lead={homeWon || (isLive && (match.home_score ?? 0) > (match.away_score ?? 0))} dim={awayWon} />
                  <span className="text-2xl font-light leading-none text-zinc-600 sm:text-4xl">–</span>
                  <Digit value={match.away_score ?? 0} lead={awayWon || (isLive && (match.away_score ?? 0) > (match.home_score ?? 0))} dim={homeWon} />
                </div>
              ) : (
                <span className="text-2xl font-black tracking-tight text-zinc-500 sm:text-3xl">VS</span>
              )}
              {shootout && (
                <div className="mt-1 text-[10px] font-black uppercase tracking-wider text-fenrix-volt tabular-nums">
                  {shootout.home}-{shootout.away} pen
                </div>
              )}
              {penaltyText && (
                <div className="mt-1 max-w-[220px] text-[10px] font-black uppercase leading-tight tracking-wider text-fenrix-volt">
                  {penaltyText}
                </div>
              )}
            </div>
            <MarqueeSide team={match.away_team} align="left" won={awayWon} lost={homeWon} />
          </div>
        </div>

        {/* Broadcast CTA footer */}
        <div className="relative flex items-center justify-between gap-2 border-t border-white/10 bg-white/[0.02] px-4 py-2.5 sm:px-6">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            {isLive ? "Live match centre" : isFinished ? "Match report" : "Match preview"}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-black text-fenrix-volt">
            Open <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

function MarqueeSide({ team, align, won, lost }: { team?: Team; align: "left" | "right"; won?: boolean; lost?: boolean }) {
  const items = align === "right" ? "items-end text-right" : "items-start text-left";
  const color = team?.primary_color ?? "#3f3f46";
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${items}`}>
      {team?.logo_url ? (
        <div
          className="relative h-12 w-12 rounded-xl bg-white/5 overflow-hidden sm:h-16 sm:w-16"
          style={{ boxShadow: `0 0 0 1px ${color}44, 0 8px 24px -10px ${color}` }}
        >
          <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="64px" />
        </div>
      ) : (
        <span
          className="grid h-12 w-12 place-items-center rounded-xl text-sm font-black uppercase tracking-wider text-white sm:h-16 sm:w-16"
          style={{ background: color, boxShadow: `0 0 0 1px ${color}44, 0 8px 24px -10px ${color}` }}
        >
          {team?.short_name?.slice(0, 3)}
        </span>
      )}
      <span className={`max-w-full truncate text-sm font-black leading-tight sm:hidden ${won ? "text-fenrix-volt" : lost ? "text-zinc-500" : "text-white"}`}>
        {team?.short_name ?? team?.name}
      </span>
      <span className={`hidden max-w-full truncate text-lg font-bold leading-tight sm:block ${won ? "text-fenrix-volt" : lost ? "text-zinc-500" : "text-white"}`}>
        {team?.name ?? team?.short_name}
      </span>
    </div>
  );
}

/** Big score digit that pops briefly when it changes; leader shown in Volt. */
function Digit({ value, lead, dim }: { value: number; lead: boolean; dim?: boolean }) {
  const [flash, setFlash] = useState(false);
  const prev = useRef(value);

  useEffect(() => {
    if (prev.current === value) return;
    prev.current = value;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 450);
    return () => clearTimeout(t);
  }, [value]);

  return (
    <span
      className={`text-5xl font-black leading-none tracking-tighter tabular-nums transition-transform duration-300 sm:text-7xl ${
        lead ? "text-fenrix-volt" : dim ? "text-zinc-500" : "text-zinc-300"
      } ${flash ? "scale-[1.18]" : "scale-100"}`}
    >
      {value}
    </span>
  );
}
