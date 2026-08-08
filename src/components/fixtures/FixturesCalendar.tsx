"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Clock, CalendarX } from "lucide-react";
import { formatMatchTime, getStatusLabel } from "@/lib/utils/match";
import { SportIcon } from "@/components/ui/SportIcon";
import { FriendlyBadge } from "@/components/ui/FriendlyBadge";
import { formatMatchScoreline, penaltyWinnerText, resolveMatchResult } from "@/lib/utils/matchResult";
import type { Match, MatchStatus, Season } from "@/lib/supabase/types";

type Props = { allMatches: Match[]; seasons: Season[] };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const STATUS_FILTERS = [
  { label: "All", value: "all" },
  { label: "Upcoming", value: "scheduled" },
  { label: "Live", value: "live" },
  { label: "Results", value: "finished" },
] as const;

/** Local YYYY-MM-DD key (calendar days are local, not UTC). */
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Monday-based weekday index (0 = Mon … 6 = Sun). */
function mondayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/**
 * Sports calendar for Fixtures. The full schedule stays in the DB; the UI only
 * renders the SELECTED day's matches, so a 30-match season never becomes an
 * endless scroll. Date navigation + per-day match counts make any day reachable.
 */
export function FixturesCalendar({ allMatches, seasons }: Props) {
  const activeSeasonIds = useMemo(() => new Set(seasons.map((s) => s.id)), [seasons]);

  // Only matches from currently-active seasons (hides ended-season history).
  const scopedMatches = useMemo(
    () => allMatches.filter((m) => {
      const sid = (m.season as { id?: string } | undefined)?.id;
      return sid && activeSeasonIds.has(sid);
    }),
    [allMatches, activeSeasonIds]
  );

  // Sport filter chips, derived from the sports present in active seasons.
  const sports = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of seasons) {
      const slug = s.sport?.slug;
      if (slug && !map.has(slug)) map.set(slug, s.sport?.name ?? slug);
    }
    return [...map.entries()].map(([slug, name]) => ({ slug, name }));
  }, [seasons]);

  const [sport, setSport] = useState<string>("all");
  const [status, setStatus] = useState<string>("all");
  const today = useMemo(() => new Date(), []);
  const [selected, setSelected] = useState<Date>(today);
  const [viewMonth, setViewMonth] = useState<Date>(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const sportMatches = useMemo(
    () => (sport === "all" ? scopedMatches : scopedMatches.filter((m) => (m.season as { sport?: { slug?: string } } | undefined)?.sport?.slug === sport)),
    [scopedMatches, sport]
  );

  // date key -> matches (for counts + selected-day rendering).
  const byDay = useMemo(() => {
    const map = new Map<string, Match[]>();
    for (const m of sportMatches) {
      const k = dayKey(new Date(m.scheduled_at));
      (map.get(k) ?? map.set(k, []).get(k)!).push(m);
    }
    return map;
  }, [sportMatches]);

  // Build the calendar grid for the viewed month (leading blanks for alignment).
  const cells = useMemo(() => {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const daysInMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0).getDate();
    const lead = mondayIndex(first);
    const out: (Date | null)[] = [];
    for (let i = 0; i < lead; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(new Date(viewMonth.getFullYear(), viewMonth.getMonth(), d));
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [viewMonth]);

  const selectedKey = dayKey(selected);
  const todayKey = dayKey(today);

  const dayMatches = useMemo(() => {
    const list = byDay.get(selectedKey) ?? [];
    const filtered = list.filter((m) => {
      if (status === "all") return true;
      if (status === "live") return m.status === "live" || m.status === "halftime";
      return m.status === status;
    });
    return [...filtered].sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime());
  }, [byDay, selectedKey, status]);

  function shiftMonth(delta: number) {
    setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
  }

  return (
    <div className="space-y-5">
      {/* Sport filter chips */}
      <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
        <Chip label="All" active={sport === "all"} onClick={() => setSport("all")} />
        {sports.map((s) => (
          <Chip key={s.slug} label={s.name} icon={s.slug} active={sport === s.slug} onClick={() => setSport(s.slug)} />
        ))}
      </div>

      {/* Calendar */}
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => shiftMonth(-1)} className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 transition" aria-label="Previous month">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-black uppercase tracking-wider text-white">
            {MONTHS[viewMonth.getMonth()]} {viewMonth.getFullYear()}
          </span>
          <button onClick={() => shiftMonth(1)} className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 transition" aria-label="Next month">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((w) => (
            <div key={w} className="text-center text-[10px] font-black uppercase tracking-wider text-zinc-600 py-1">{w}</div>
          ))}
          {cells.map((d, i) => {
            if (!d) return <div key={`e${i}`} />;
            const k = dayKey(d);
            const count = byDay.get(k)?.length ?? 0;
            const hasLive = (byDay.get(k) ?? []).some((m) => m.status === "live" || m.status === "halftime");
            const isSel = k === selectedKey;
            const isToday = k === todayKey;
            return (
              <button
                key={k}
                onClick={() => setSelected(d)}
                className={`relative aspect-square rounded-xl flex flex-col items-center justify-center transition ${
                  isSel ? "bg-fenrix-volt text-black font-black" : count > 0 ? "bg-white/5 hover:bg-white/10 text-white" : "text-zinc-600 hover:bg-white/5"
                }`}
              >
                <span className={`text-sm tabular-nums ${isToday && !isSel ? "text-fenrix-volt font-black" : ""}`}>{d.getDate()}</span>
                {count > 0 && (
                  <span className={`mt-0.5 flex items-center gap-0.5`}>
                    <span className={`h-1 w-1 rounded-full ${hasLive ? "bg-red-500 animate-pulse" : isSel ? "bg-black/60" : "bg-fenrix-volt"}`} />
                    <span className={`text-[9px] font-bold ${isSel ? "text-black/70" : "text-zinc-500"}`}>{count}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Status sub-filter */}
      <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
        {STATUS_FILTERS.map((s) => (
          <Chip key={s.value} label={s.label} active={status === s.value} onClick={() => setStatus(s.value)} small />
        ))}
      </div>

      {/* Selected day header */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-black uppercase tracking-wider text-white">
          {selectedKey === todayKey ? "Today · " : ""}
          {WEEKDAYS[mondayIndex(selected)]}, {MONTHS[selected.getMonth()]} {selected.getDate()}
        </h2>
        <span className="text-xs font-bold text-zinc-500">{dayMatches.length} {dayMatches.length === 1 ? "match" : "matches"}</span>
      </div>

      {/* Selected day matches only */}
      {dayMatches.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 py-14 text-center">
          <CalendarX className="h-9 w-9 text-zinc-700 mx-auto mb-2.5" />
          <p className="font-semibold text-zinc-500 text-sm">No matches on this day</p>
          <p className="text-xs text-zinc-600 mt-1">Pick another date with a marker above.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {dayMatches.map((m) => (
            <CalendarFixtureRow key={m.id} match={m} />
          ))}
        </div>
      )}
    </div>
  );
}

function Chip({ label, icon, active, onClick, small }: { label: string; icon?: string; active: boolean; onClick: () => void; small?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 inline-flex items-center gap-1.5 rounded-full font-semibold transition ${small ? "px-3.5 py-1.5 text-xs" : "px-4 py-2 text-sm"} ${
        active ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25" : "bg-white/5 border border-white/10 text-zinc-300 hover:bg-white/10"
      }`}
    >
      {icon && <SportIcon slug={icon} className="h-3.5 w-3.5" />}
      {label}
    </button>
  );
}

function CalendarFixtureRow({ match }: { match: Match }) {
  const showScore = match.status === "live" || match.status === "halftime" || match.status === "finished";
  const sportSlug = (match.season as { sport?: { slug?: string } } | undefined)?.sport?.slug;
  const leagueName = (match.season as { name?: string } | undefined)?.name;
  const result = resolveMatchResult(match);
  const isFinished = match.status === "finished";
  const homeWin = isFinished && result.winnerId === match.home_team_id;
  const awayWin = isFinished && result.winnerId === match.away_team_id;
  const penaltyText = isFinished ? penaltyWinnerText(match) : null;

  return (
    <Link href={`/match/${match.id}`} className="block rounded-2xl border border-white/10 bg-zinc-900/70 p-4 hover:border-white/20 transition-colors">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="flex items-center gap-1.5 min-w-0 text-xs">
          {sportSlug && <SportIcon slug={sportSlug} className="h-3.5 w-3.5 text-zinc-500 shrink-0" strokeWidth={2} />}
          <span className="font-bold uppercase tracking-wide text-zinc-400 truncate">
            {match.match_type === "friendly" ? "Friendly" : leagueName ?? "Fixture"}
          </span>
          <span className="text-zinc-600">· {formatMatchTime(match.scheduled_at)}</span>
          {match.match_type === "friendly" && <FriendlyBadge />}
        </span>
        <StatusBadge status={match.status} />
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className={`text-right font-bold truncate ${homeWin ? "text-fenrix-volt" : awayWin ? "text-zinc-500" : "text-white"}`}>{match.home_team?.name}</div>
        <div className="text-center font-black tabular-nums text-lg min-w-16 text-white">
          {showScore ? formatMatchScoreline(match) : <span className="text-zinc-500">vs</span>}
        </div>
        <div className={`font-bold truncate ${awayWin ? "text-fenrix-volt" : homeWin ? "text-zinc-500" : "text-white"}`}>{match.away_team?.name}</div>
      </div>

      {penaltyText && (
        <div className="mt-2 text-center text-[11px] font-black uppercase tracking-wider text-fenrix-volt">
          {penaltyText}
        </div>
      )}

      {match.venue && match.venue !== "TBD" && (
        <div className="mt-2 text-center text-[11px] text-zinc-500">{match.venue}</div>
      )}
    </Link>
  );
}

function StatusBadge({ status }: { status: MatchStatus }) {
  if (status === "live") {
    return (
      <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-bold px-2.5 py-1">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" /> LIVE
      </span>
    );
  }
  if (status === "halftime") {
    return (
      <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-bold px-2.5 py-1">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" /> HALF-TIME
      </span>
    );
  }
  if (status === "finished") {
    return <span className="shrink-0 inline-flex items-center rounded-full bg-zinc-700/50 text-zinc-100 text-[11px] font-bold px-2.5 py-1">FULL-TIME</span>;
  }
  if (status === "postponed" || status === "cancelled") {
    return <span className="shrink-0 inline-flex items-center rounded-full border border-zinc-600 text-zinc-300 text-[11px] font-bold px-2.5 py-1">{getStatusLabel(status).toUpperCase()}</span>;
  }
  return (
    <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-zinc-500/60 text-zinc-200 text-[11px] font-bold px-2.5 py-1">
      <Clock className="h-3 w-3" strokeWidth={2.25} /> UPCOMING
    </span>
  );
}
