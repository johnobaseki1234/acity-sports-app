"use client";

import { coverStyle } from "@/lib/match/cover";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { SportIcon } from "@/components/ui/SportIcon";
import { formatMatchDate, formatMatchTime, periodShortTag } from "@/lib/utils/match";
import { matchCompetitionName } from "@/lib/competitions/labels";
import { getShootoutScore, resolveMatchResult } from "@/lib/utils/matchResult";
import type { Match } from "@/lib/supabase/types";

type Props = { covers?: Record<string, string>; matches: Match[] };

const STATUS_ORDER: Record<string, number> = {
  live: 0,
  halftime: 0,
  scheduled: 1,
  finished: 2,
  postponed: 3,
  cancelled: 3,
};

/** Horizontally scrollable tape: live matches lead, then soonest upcoming — touch-swipe on mobile, mouse-drag on desktop. */
export function LiveMatchTape({ matches: initialMatches, covers }: Props) {
  const supabase = createClient();
  const [matches, setMatches] = useState(initialMatches);
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ active: false, startX: 0, startScroll: 0, moved: false });

  useEffect(() => setMatches(initialMatches), [initialMatches]);

  useEffect(() => {
    const ids = new Set(initialMatches.map((m) => m.id));
    const channel = supabase
      .channel("live-match-tape")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "matches" },
        (payload) => {
          if (!ids.has(payload.new.id)) return;
          setMatches((prev) => prev.map((m) => (m.id === payload.new.id ? { ...m, ...payload.new } : m)));
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMatches]);

  const ordered = useMemo(() => {
    return [...matches].sort((a, b) => {
      const so = (STATUS_ORDER[a.status] ?? 4) - (STATUS_ORDER[b.status] ?? 4);
      if (so !== 0) return so;
      const dir = a.status === "finished" ? -1 : 1;
      return dir * (new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime());
    });
  }, [matches]);

  function onPointerDown(e: React.PointerEvent) {
    if (!trackRef.current) return;
    drag.current = { active: true, startX: e.clientX, startScroll: trackRef.current.scrollLeft, moved: false };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current.active || !trackRef.current) return;
    const dx = e.clientX - drag.current.startX;
    if (Math.abs(dx) > 4) drag.current.moved = true;
    trackRef.current.scrollLeft = drag.current.startScroll - dx;
  }

  function endDrag() {
    drag.current.active = false;
  }

  function onClickCapture(e: React.MouseEvent) {
    if (drag.current.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  if (ordered.length === 0) return null;

  return (
    <div
      ref={trackRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
      onClickCapture={onClickCapture}
      className="flex gap-2.5 overflow-x-auto scrollbar-hide pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 cursor-grab active:cursor-grabbing select-none"
    >
      {ordered.map((m) => (
        <TapeCard key={m.id} match={m} cover={covers?.[m.id]} />
      ))}
    </div>
  );
}

function TapeCard({ match, cover }: { cover?: string; match: Match }) {
  const isLive = match.status === "live" || match.status === "halftime";
  const isFinished = match.status === "finished";
  const showScore = isLive || isFinished;
  const tag = periodShortTag(match);
  const result = resolveMatchResult(match);
  const shootout = getShootoutScore(match);
  const homeWon = isFinished && result.winnerId === match.home_team_id;
  const awayWon = isFinished && result.winnerId === match.away_team_id;

  return (
    <Link
      style={coverStyle(cover)}
      href={`/match/${match.id}`}
      draggable={false}
      className={`shrink-0 w-[168px] rounded-2xl border p-3 transition-colors ${
        isLive
          ? "border-fenrix-volt/50 bg-fenrix-volt/[0.06]"
          : "border-white/10 bg-zinc-900/70 hover:border-white/20"
      }`}
    >
      <div className="flex items-center gap-1.5 mb-2.5">
        <SportIcon slug={match.season?.sport?.slug} className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
        <span className="truncate text-[10px] font-bold uppercase tracking-wide text-zinc-500">
          {match.match_type === "friendly" ? "Friendly" : matchCompetitionName(match) || "Fixture"}
        </span>
      </div>

      <div
        role={isLive ? "status" : undefined}
        aria-live={isLive ? "polite" : undefined}
        aria-atomic={isLive ? "true" : undefined}
      >
        <TapeTeam name={match.home_team?.short_name ?? match.home_team?.name ?? "Home"} color={match.home_team?.primary_color} score={showScore ? match.home_score : undefined} won={homeWon} lost={awayWon} />
        <TapeTeam name={match.away_team?.short_name ?? match.away_team?.name ?? "Away"} color={match.away_team?.primary_color} score={showScore ? match.away_score : undefined} won={awayWon} lost={homeWon} />
      </div>
      {shootout && (
        <div className="mt-1 text-[10px] font-black uppercase tracking-wide text-fenrix-volt tabular-nums">
          {shootout.home}-{shootout.away} pen
        </div>
      )}

      <div className="mt-2.5 pt-2 border-t border-white/10">
        {isLive ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-fenrix-volt text-black text-[10px] font-black px-2 py-0.5">
            <span className="h-1.5 w-1.5 rounded-full bg-black animate-pulse" />
            {tag || "LIVE"}
          </span>
        ) : isFinished ? (
          <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">Full-time</span>
        ) : (
          <span className="text-[10px] font-bold text-zinc-500 tabular-nums">
            {formatMatchDate(match.scheduled_at)} · {formatMatchTime(match.scheduled_at)}
          </span>
        )}
      </div>
    </Link>
  );
}

function TapeTeam({ name, color, score, won, lost }: { name: string; color?: string; score?: number; won?: boolean; lost?: boolean }) {
  const tone = won ? "text-fenrix-volt" : lost ? "text-zinc-500" : "text-white";
  return (
    <div className="flex items-center justify-between gap-2 py-0.5">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: color ?? "#52525b" }} />
        <span className={`truncate text-xs font-bold ${tone}`}>{name}</span>
      </div>
      {score !== undefined && <span className={`shrink-0 text-sm font-black tabular-nums ${tone}`}>{score}</span>}
    </div>
  );
}
