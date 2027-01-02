"use client";

import { useState } from "react";
import Link from "next/link";
import { Columns2, CalendarClock, Star, Medal, Trophy, Users, Sparkles } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { ShotDistribution } from "@/components/matches/ShotDistribution";
import { ratingTone } from "@/lib/ratings/football";
import type { ZoneEvent } from "@/lib/utils/singleGameStats";
import type { PlayerMatchLogRow } from "@/lib/stats/playerMatchLog";

/** One profile metric: value plus an optional annotation (league rank / qualifying note). */
export type StatLine = {
  label: string;
  value: number | string;
  sub?: string;
};

/** Per-match extras derived server-side: football rating + minutes, basketball points. */
export type MatchExtra = {
  rating?: number | null;
  minutes?: number;
  courtTime?: string;
  points?: number;
};

export type RatingSummary = {
  average: number;
  best: number;
  worst: number;
  rated: number;
};

/** Future awards ledger shape — rendered the moment rows exist, hidden until then. */
export type PlayerAward = { label: string; detail?: string };

export type SportStatBlock = {
  sportSlug: string;
  sportName: string;
  sportIcon: string;
  teamName: string;
  teamLogoUrl?: string | null;
  teamPrimaryColor?: string | null;
  leagueName?: string | null;
  playerId: string;
  stats: StatLine[];
  /** Volleyball only — Kills/Aces/Blocks/Digs/Sets per game. */
  gameAverages?: StatLine[];
  appearances: number;
  ratingSummary?: RatingSummary | null;
  matchExtras: Record<string, MatchExtra>;
  awards: PlayerAward[];
  trophies: PlayerAward[];
  coachName?: string | null;
  assistantCoachName?: string | null;
  captainName?: string | null;
  viceCaptainName?: string | null;
  teamForm?: ("W" | "D" | "L")[];
  zoneEvents: ZoneEvent[];
  matchLog: PlayerMatchLogRow[];
};

const RATING_TEXT: Record<ReturnType<typeof ratingTone>, string> = {
  elite: "text-fenrix-volt",
  good: "text-emerald-300",
  average: "text-zinc-100",
  poor: "text-fenrix-crimson",
};

const RESULT_STYLE: Record<"W" | "D" | "L", string> = {
  W: "bg-fenrix-volt/15 text-fenrix-volt",
  D: "bg-white/10 text-zinc-300",
  L: "bg-fenrix-crimson/15 text-fenrix-crimson",
};

export function PlayerStatsTabs({ blocks }: { blocks: SportStatBlock[] }) {
  const [active, setActive] = useState(0);

  if (blocks.length === 0) {
    return (
      <div className="fx-surface fx-rise px-4 py-12 text-center">
        <p className="text-sm text-zinc-400">No league or match data for this player yet.</p>
      </div>
    );
  }

  const block = blocks[active] ?? blocks[0];
  const basketball = blocks.find((b) => b.sportSlug === "basketball");
  const football = blocks.find((b) => b.sportSlug === "football");
  const isDualSport = !!basketball && !!football;

  return (
    <div className="space-y-4">
      {/* Sport switcher — only shown for multi-sport athletes */}
      {blocks.length > 1 && (
        <div className="flex gap-2 overflow-x-auto scrollbar-hide">
          {blocks.map((b, i) => (
            <button
              key={b.sportSlug + i}
              onClick={() => setActive(i)}
              className={`fx-tap shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold ${
                i === active
                  ? "bg-fenrix-volt text-black shadow-lg shadow-fenrix-volt/20"
                  : "bg-white/5 text-zinc-300 hover:bg-white/10"
              }`}
            >
              <SportIcon slug={b.sportSlug} className="h-4 w-4" /> {b.sportName}
            </button>
          ))}
        </div>
      )}

      {/* ── Current form + rating spotlight ─────────────────────────────── */}
      <RecentForm block={block} />
      {block.ratingSummary && <RatingSpotlight summary={block.ratingSummary} />}

      {/* ── Performance stat cards ──────────────────────────────────────── */}
      <section className="fx-surface fx-rise fx-delay-1 p-4 sm:p-6">
        <header className="mb-4 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-black uppercase tracking-tight text-white">
            <SportIcon slug={block.sportSlug} className="h-4 w-4 text-fenrix-volt" />
            {block.sportSlug === "basketball"
              ? "Game Averages"
              : block.sportSlug === "football"
                ? "Season Performance"
                : "Season Statistics"}
          </h2>
          {/* Appearances deliberately de-emphasized: it's context, not a headline. */}
          {block.appearances > 0 && (
            <span className="fx-meta shrink-0 tabular-nums">
              {block.appearances} app{block.appearances === 1 ? "" : "s"}
            </span>
          )}
        </header>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
          {block.stats.map((stat, i) => (
            <StatCard key={stat.label} stat={stat} index={i} />
          ))}
        </div>
      </section>

      {/* Volleyball per-game averages — mirrors basketball's Game Averages,
          shown as its own section since the tile grid above is season totals. */}
      {block.sportSlug === "volleyball" && block.gameAverages && (
        <section className="fx-surface fx-rise fx-delay-2 p-4 sm:p-6">
          <h3 className="fx-label-sm mb-3">Volleyball Game Averages</h3>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 sm:gap-3">
            {block.gameAverages.map((stat, i) => (
              <StatCard key={stat.label} stat={stat} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* Dual-sport athletes: clean side-by-side comparative table —
          basketball game averages against football season totals. */}
      {isDualSport && (
        <section className="fx-surface fx-rise fx-delay-2 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2.5">
            <Columns2 className="h-4 w-4 text-fenrix-volt" strokeWidth={2.25} />
            <h3 className="fx-label-sm text-zinc-200">Multi-Sport Comparison</h3>
          </div>
          <div className="grid grid-cols-2 divide-x divide-white/10">
            <ComparisonColumn title="Basketball · Averages" block={basketball} />
            <ComparisonColumn title="Football · Totals" block={football} />
          </div>
        </section>
      )}

      {/* Season-long shot telemetry — aggregated across every logged game */}
      {block.sportSlug === "basketball" && (
        <section className="fx-surface fx-rise fx-delay-2 p-4 sm:p-6">
          <h3 className="fx-label-sm mb-3">Season Shot Chart</h3>
          <ShotDistribution playerId={block.playerId} events={block.zoneEvents} showBadge={false} />
        </section>
      )}

      {/* ── Honours — hidden until the first award/trophy exists ─────────── */}
      {block.awards.length > 0 && (
        <HonoursSection icon={<Medal className="h-4 w-4 text-fenrix-volt" />} title="Awards" items={block.awards} />
      )}
      {block.trophies.length > 0 && (
        <HonoursSection icon={<Trophy className="h-4 w-4 text-amber-300" />} title="Trophy Cabinet" items={block.trophies} />
      )}

      {/* ── Team connection ─────────────────────────────────────────────── */}
      <TeamConnection block={block} />

      {/* ── Recent matches ──────────────────────────────────────────────── */}
      <section className="fx-surface fx-rise fx-delay-3 p-4 sm:p-6">
        <h3 className="mb-4 flex items-center gap-2 border-b border-white/10 pb-3 text-base font-black uppercase tracking-tight text-white">
          <CalendarClock className="h-4 w-4 text-fenrix-volt" /> Recent Matches
        </h3>
        {block.matchLog.length === 0 ? (
          <p className="text-sm text-zinc-400">No matches logged for this sport yet.</p>
        ) : (
          <ul className="space-y-2">
            {block.matchLog.map((m) => (
              <MatchCard key={m.matchId} row={m} extra={block.matchExtras[m.matchId]} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ── Recent form: the last five games as scannable chips ─────────────────── */

function RecentForm({ block }: { block: SportStatBlock }) {
  const recent = block.matchLog.filter((m) => m.result != null).slice(0, 5);
  if (recent.length === 0) return null;

  return (
    <section className="fx-surface fx-rise p-4 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="fx-label-sm flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-fenrix-volt" /> Recent Form
        </h3>
        <span className="fx-meta hidden sm:block">Latest first</span>
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide">
        {recent.map((m) => {
          const extra = block.matchExtras[m.matchId];
          return (
            <Link
              key={m.matchId}
              href={`/match/${m.matchId}?fromPlayer=1`}
              className="fx-tap-sm shrink-0"
              aria-label={`vs ${m.opponentShort}${m.result ? `, ${m.result === "W" ? "win" : m.result === "L" ? "loss" : "draw"}` : ""}`}
            >
              <FormChip result={m.result} resultDisplay={m.resultDisplay} extra={extra} opponent={m.opponentShort} sport={block.sportSlug} />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function FormChip({
  result,
  resultDisplay,
  extra,
  opponent,
  sport,
}: {
  result: "W" | "D" | "L" | null;
  resultDisplay?: string | null;
  extra?: MatchExtra;
  opponent: string;
  sport: string;
}) {
  const hasRating = sport === "football" && extra?.rating != null;
  const hasPoints = sport === "basketball" && extra?.points != null;

  return (
    <span className="flex flex-col items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 transition hover:border-fenrix-volt/40">
      {hasRating ? (
        <span className={`flex items-center gap-1 text-sm font-black tabular-nums ${RATING_TEXT[ratingTone(extra!.rating!)]}`}>
          <Star className="h-3 w-3 fill-current" />
          {extra!.rating!.toFixed(1)}
        </span>
      ) : hasPoints ? (
        <span className="text-sm font-black tabular-nums text-zinc-100">
          {extra!.points} <span className="text-[9px] font-bold text-zinc-400">PTS</span>
        </span>
      ) : (
        <span className={`inline-flex h-5 min-w-5 px-1.5 items-center justify-center rounded-md text-[10px] font-black whitespace-nowrap leading-none ${result ? RESULT_STYLE[result] : "bg-white/10 text-zinc-300"}`}>
          {resultDisplay ?? result ?? "—"}
        </span>
      )}
      <span className="max-w-[64px] truncate text-[10px] font-bold uppercase tracking-wide text-zinc-400">
        {opponent}
      </span>
      {(hasRating || hasPoints) && result && (
        <span className={`inline-flex h-4 min-w-4 px-1 items-center justify-center rounded text-[9px] font-black whitespace-nowrap leading-none ${RESULT_STYLE[result]}`}>
          {resultDisplay ?? result}
        </span>
      )}
    </span>
  );
}

/* ── Match-rating spotlight (football) ───────────────────────────────────── */

function RatingSpotlight({ summary }: { summary: RatingSummary }) {
  return (
    <section className="fx-surface fx-rise fx-delay-1 p-4 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="fx-label-sm flex items-center gap-1.5">
          <Star className="h-3.5 w-3.5 text-fenrix-volt" /> Match Ratings
        </h3>
        <span className="fx-meta tabular-nums">{summary.rated} rated match{summary.rated === 1 ? "" : "es"}</span>
      </div>
      {/* Best/Lowest only mean something once there's a spread to compare —
          with one rated match all three pills print the same number. */}
      <div
        className={`mt-3 grid gap-2.5 sm:gap-3 ${
          summary.rated > 1 ? "grid-cols-3" : "grid-cols-1 sm:max-w-[220px]"
        }`}
      >
        <RatingPill label="Season" value={summary.average} hero />
        {summary.rated > 1 && (
          <>
            <RatingPill label="Best" value={summary.best} />
            <RatingPill label="Lowest" value={summary.worst} />
          </>
        )}
      </div>
    </section>
  );
}

function RatingPill({ label, value, hero = false }: { label: string; value: number; hero?: boolean }) {
  return (
    <div
      className={`rounded-2xl border px-3 py-3 text-center ${
        hero ? "border-fenrix-volt/30 bg-fenrix-volt/[0.06]" : "border-white/10 bg-white/[0.03]"
      }`}
    >
      <span className={`flex items-center justify-center gap-1 text-2xl font-black tabular-nums leading-none ${RATING_TEXT[ratingTone(value)]}`}>
        <Star className="h-3.5 w-3.5 fill-current" />
        {value.toFixed(1)}
      </span>
      <span className="fx-label-sm mt-1.5 block">{label}</span>
    </div>
  );
}

/* ── Performance stat card ───────────────────────────────────────────────── */

function StatCard({ stat, index }: { stat: StatLine; index: number }) {
  // A zero is real data, not an absence — but it should never out-shout the
  // numbers that actually happened.
  const isZero = stat.value === 0 || stat.value === "0";
  return (
    <div
      className={`fx-rise group rounded-2xl border px-3 py-4 text-center transition-colors duration-300 hover:border-fenrix-volt/30 sm:py-5 ${
        isZero
          ? "border-white/[0.06] bg-white/[0.02]"
          : "border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent"
      }`}
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
    >
      <div className={`text-2xl font-black tabular-nums leading-none sm:text-3xl ${isZero ? "text-zinc-600" : "text-white"}`}>
        {stat.value}
      </div>
      <div className="mt-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400 sm:text-xs">
        {stat.label}
      </div>
      {stat.sub && (
        <div className="mt-1 text-[10px] font-bold tracking-wide text-fenrix-volt">{stat.sub}</div>
      )}
    </div>
  );
}

/* ── Honours (awards / trophy cabinet) — only rendered when non-empty ────── */

function HonoursSection({ icon, title, items }: { icon: React.ReactNode; title: string; items: PlayerAward[] }) {
  return (
    <section className="fx-surface fx-rise p-4 sm:p-6">
      <h3 className="mb-3 flex items-center gap-2 text-base font-black uppercase tracking-tight text-white">
        {icon} {title}
      </h3>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {items.map((a) => (
          <li key={a.label} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
            <span className="fx-chip">
              <Medal className="h-4 w-4 text-amber-300" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-zinc-100">{a.label}</span>
              {a.detail && <span className="fx-meta block truncate">{a.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── Team connection ─────────────────────────────────────────────────────── */

function TeamConnection({ block }: { block: SportStatBlock }) {
  const rows: { label: string; value: string }[] = [];
  if (block.coachName) rows.push({ label: "Head Coach", value: block.coachName });
  if (block.assistantCoachName) rows.push({ label: "Assistant Coach", value: block.assistantCoachName });
  if (block.captainName) rows.push({ label: "Captain", value: block.captainName });
  if (block.viceCaptainName) rows.push({ label: "Vice-Captain", value: block.viceCaptainName });

  const hasForm = (block.teamForm ?? []).length > 0;
  if (rows.length === 0 && !hasForm) return null;

  return (
    <section className="fx-surface fx-rise fx-delay-2 p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-black uppercase tracking-tight text-white">
          <Users className="h-4 w-4 text-fenrix-volt" /> {block.teamName || "Team"}
        </h3>
        {hasForm && (
          <div className="flex items-center gap-1" aria-label="Team form, latest first">
            {block.teamForm!.map((r, i) => (
              <span key={i} className={`grid h-6 w-6 place-items-center rounded-md text-[11px] font-black ${RESULT_STYLE[r]}`}>
                {r}
              </span>
            ))}
          </div>
        )}
      </div>
      {rows.length > 0 && (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
              <dt className="fx-label-sm shrink-0">{r.label}</dt>
              <dd className="truncate text-sm font-bold text-zinc-100">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/* ── Recent match card ───────────────────────────────────────────────────── */

function MatchCard({ row: m, extra }: { row: PlayerMatchLogRow; extra?: MatchExtra }) {
  return (
    <li>
      <Link
        href={`/match/${m.matchId}?fromPlayer=1`}
        className="fx-tap relative flex items-center gap-3 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] py-3 pl-4 pr-3.5 transition hover:border-fenrix-volt/40 hover:bg-white/[0.06]"
      >
        {/* Result edge — reads before any text does */}
        <span
          aria-hidden
          className={`absolute inset-y-0 left-0 w-1 ${
            m.result === "W" ? "bg-fenrix-volt" : m.result === "L" ? "bg-fenrix-crimson" : "bg-zinc-600"
          }`}
        />
        {m.result && (
          <span
            className={`inline-flex h-7 min-w-7 px-2 shrink-0 items-center justify-center rounded-lg text-xs font-black whitespace-nowrap leading-none ${RESULT_STYLE[m.result]}`}
            aria-label={m.result === "W" ? "Win" : m.result === "L" ? "Loss" : "Draw"}
          >
            {m.resultDisplay ?? m.result}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-bold text-white">vs {m.opponentShort}</span>
            {m.scoreline && (
              <span className="truncate font-mono text-[11px] text-zinc-400">{m.scoreline}</span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {m.contribution && (
              <span className="text-xs font-semibold text-fenrix-volt">{m.contribution}</span>
            )}
            {extra?.minutes != null && extra.minutes > 0 && (
              <span className="fx-meta tabular-nums">{extra.minutes}&prime;</span>
            )}
            {extra?.courtTime && <span className="fx-meta tabular-nums">{extra.courtTime} MIN</span>}
            {extra?.points != null && (
              <span className="fx-meta tabular-nums">{extra.points} PTS</span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {extra?.rating != null && (
            <span className={`flex items-center gap-1 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs font-black tabular-nums ${RATING_TEXT[ratingTone(extra.rating)]}`}>
              <Star className="h-3 w-3 fill-current" />
              {extra.rating.toFixed(1)}
            </span>
          )}
          {m.date && (
            <span className="text-[11px] tabular-nums text-zinc-500">
              {new Date(m.date).toLocaleDateString("en-GH", { month: "short", day: "numeric" })}
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}

function ComparisonColumn({ title, block }: { title: string; block: SportStatBlock }) {
  return (
    <div>
      <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5">
        <SportIcon slug={block.sportSlug} className="h-3.5 w-3.5 text-fenrix-volt shrink-0" />
        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400 truncate">{title}</span>
      </div>
      <div className="divide-y divide-white/5">
        {block.stats.map((stat) => (
          <div key={stat.label} className="flex items-center justify-between gap-2 px-4 py-2">
            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">{stat.label}</span>
            <span className="text-sm font-black text-white tabular-nums">{stat.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
