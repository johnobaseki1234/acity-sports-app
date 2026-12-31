"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Radio } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { formatMatchDate, formatMatchTime, getStatusLabel } from "@/lib/utils/match";
import { matchCompetitionName } from "@/lib/competitions/labels";
import { FootballMatchHero } from "./FootballMatchHero";
import { basketballFouls } from "@/lib/match/headerStats";
import type { HeaderMatch, HeaderTeam } from "@/lib/match/headerStats";
import type { MatchEvent, Player, Sport } from "@/lib/supabase/types";

/**
 * MATCH HEADER — the sticky score strip and segmented tab rail.
 *
 * Extracted from LiveMatchView so the match hero is a single owned surface
 * rather than 250 lines of inline JSX interleaved with data plumbing.
 *
 * Design contract (Fenrix Visual Signature):
 *  · Field            — bg-fenrix-charcoal, rounded-2xl, hairline border
 *  · Accent           — fenrix-volt for live/leading, amber for break states
 *  · Radii            — rounded-2xl container, rounded-xl crests, rounded-lg badges
 *  · Separators       — <MetaDot/> elements and hairline rules; never "·", "•" or "|"
 *  · Tactile feedback — every interactive element carries .fx-tap
 *
 * No light-mode variants: this app renders dark only, so `dark:` pairs here
 * were dead weight that silently produced light surfaces during hydration.
 */

/** Season record for the score strip. `draws`/`points` are football-only and
 *  simply absent for basketball, which keeps its existing W–L + seed display. */
export type TeamRecord = { wins: number; losses: number; rank: number; draws?: number; points?: number };

export type MatchTab = "center" | "box" | "feed" | "lineups";

type ScoreTone = "lead" | "trail" | "tie";

type Props = {
  match: HeaderMatch;
  sport: Pick<Sport, "slug" | "periods">;
  isLive: boolean;
  periodLabel: string;
  currentPeriodScore?: { home: number; away: number } | null;
  standings?: Record<string, TeamRecord> | null;
  knockoutRound?: string | null;
  tab?: MatchTab;
  onTabChange?: (next: MatchTab) => void;
  displayStatus?: React.ReactNode;
  /** Football only — drives the key-incident ticker in the broadcast hero. */
  events?: MatchEvent[];
  eventsUnavailable?: boolean;
  /** Both squads, used to resolve assist names (match_events joins only the
   *  primary player, never the assist provider). */
  roster?: Player[];
};

/* ─────────────────────────────────────────────────────────────────────────
   Shared primitives — declared once so every side, sport and state renders
   with provably identical geometry.
   ───────────────────────────────────────────────────────────────────────── */

/** Crest / badge. One radius (rounded-xl), one size ramp, one fallback. */
const CREST = "h-9 w-9 sm:h-11 sm:w-11 shrink-0 rounded-xl";

/** Structural separator for metadata runs. Replaces the raw "·" and "•"
 *  glyphs that were previously typed inline — those inherit font metrics,
 *  wrap orphaned, and read at a different weight in every context. */
function MetaDot() {
  return <span aria-hidden className="fx-dot" />;
}

/** Joins metadata fragments with hairline dots instead of text glyphs. */
function MetaRun({ parts, className = "" }: { parts: (string | number | false | null | undefined)[]; className?: string }) {
  const clean = parts.filter(Boolean);
  if (clean.length === 0) return null;
  return (
    <span className={`inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 ${className}`}>
      {clean.map((part, i) => (
        <span key={`${part}-${i}`} className="inline-flex items-center gap-2">
          {i > 0 && <MetaDot />}
          <span>{part}</span>
        </span>
      ))}
    </span>
  );
}

function TeamCrest({ team }: { team?: HeaderTeam }) {
  const color = team?.primary_color ?? "#3f3f46";
  const glow = { boxShadow: `0 0 0 1px ${color}44, 0 6px 20px -8px ${color}` };

  if (team?.logo_url) {
    return (
      <div className={`relative ${CREST} overflow-hidden bg-white/5`} style={glow}>
        <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="44px" />
      </div>
    );
  }
  return (
    <span
      className={`${CREST} grid place-items-center text-[11px] font-bold uppercase tracking-wider text-white`}
      style={{ background: color, ...glow }}
    >
      {team?.short_name?.slice(0, 3)}
    </span>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Header
   ───────────────────────────────────────────────────────────────────────── */

export function MatchHeader({
  match,
  sport,
  isLive,
  periodLabel,
  currentPeriodScore,
  standings = null,
  knockoutRound = null,
  tab,
  onTabChange,
  displayStatus,
  events = [],
  eventsUnavailable = false,
  roster = [],
}: Props) {
  const isFootball = sport?.slug === "football";
  const isBasketball = sport?.slug === "basketball";
  const isVolleyball = sport?.slug === "volleyball";

  return (
    <div className={displayStatus ? "w-full" : "sticky top-16 z-30"}>
      <div className="relative overflow-hidden rounded-2xl border border-[color:var(--fenrix-line)] bg-fenrix-charcoal text-white shadow-lg">
        {/* Football gets the dedicated broadcast hero: crest-led scoreline,
            compact state badge and a key-incident ticker driven by the event
            ledger. Basketball and volleyball keep the shared strip below —
            their headers are deliberately out of scope for that redesign. */}
        {isFootball ? (
          <FootballMatchHero
            displayStatus={displayStatus}
            match={match}
            events={events}
            roster={roster}
            isLive={isLive}
            periodLabel={periodLabel}
            knockoutRound={knockoutRound}
          />
        ) : (
        <div className="relative px-3 pt-2.5 sm:px-5 sm:pt-4">
          {/* Competition context — knockout ties show their round instead of a
              matchday, which is meaningless in a cup. All values are dynamic.
              The venue is dropped on phones: it is the least-scanned item here
              and routinely wrapped the line to two rows. */}
          {!displayStatus && <div className="mb-1.5 flex items-center justify-center gap-2 px-2 sm:mb-2">
            <SportIcon slug={sport?.slug} className="h-3 w-3 shrink-0 text-zinc-500 sm:h-3.5 sm:w-3.5" />
            <MetaRun
              className="fx-meta min-w-0 sm:hidden"
              parts={[
                matchCompetitionName(match),
                knockoutRound ?? (match.matchday ? `MD ${match.matchday}` : null),
              ]}
            />
            <MetaRun
              className="fx-meta hidden min-w-0 sm:inline-flex"
              parts={[
                matchCompetitionName(match),
                knockoutRound ?? (match.matchday ? `Matchday ${match.matchday}` : null),
                match.venue,
              ]}
            />
          </div>}

          {/* Status + clock */}
          <div className="mb-1.5 flex items-center justify-center gap-3 sm:mb-2">
            {displayStatus ?? (isLive && match.status === "live" ? (
              // No running match clock — a wall-time counter drifts from real
              // game time and misleads. Show LIVE + the period only.
              <LiveStatus periodLabel={match.current_period > 0 ? periodLabel : null} />
            ) : (
              <StatusChip tone="neutral">{getStatusLabel(match.status)}</StatusChip>
            ))}
          </div>

          {/* Teams & score */}
          {isBasketball ? (
            <ScoreHero match={match} standings={standings} isLive={isLive} variant="basketball"
              fouls={!eventsUnavailable && (isLive || match.status === "finished") ? basketballFouls(match, events, sport.periods?.count || 4) : undefined} />
          ) : (
            <ScoreHero
              match={match}
              standings={standings}
              isLive={isLive}
              variant="generic"
              subScore={
                isVolleyball && isLive && currentPeriodScore
                  ? `Set ${match.current_period}: ${currentPeriodScore.home}–${currentPeriodScore.away}`
                  : isVolleyball
                    ? "Sets"
                    : null
              }
            />
          )}
        </div>
        )}

        {onTabChange && <>
        <div aria-hidden className="fx-rule-x relative" />
        {/* Labels shorten on phones so all four tabs stay on ONE line — the
            full labels wrapped to two rows at 320px, making the rail 56px tall
            and pushing content off-screen. */}
        <div className="relative grid grid-cols-4" role="tablist">
          <TabButton
            label="Center"
            fullLabel="Match Center"
            active={tab === "center"}
            onClick={() => onTabChange("center")}
          />
          <TabButton label="Lineups" active={tab === "lineups"} onClick={() => onTabChange("lineups")} />
          {/* "Box Score" is basketball language — football reads "Match Stats". */}
          <TabButton
            label="Stats"
            fullLabel={isFootball ? "Match Stats" : "Box Score"}
            active={tab === "box"}
            onClick={() => onTabChange("box")}
          />
          <TabButton label="Feed" fullLabel="Play-by-Play" active={tab === "feed"} onClick={() => onTabChange("feed")} />
        </div>
        </>}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Status
   ───────────────────────────────────────────────────────────────────────── */

/** One badge shape for every status. Previously half were `rounded-full`
 *  pills and half were bare text, so the strip changed height and silhouette
 *  as a match moved from scheduled → live → half-time → full-time. */
function StatusChip({
  tone,
  children,
}: {
  tone: "volt" | "amber" | "neutral";
  children: React.ReactNode;
}) {
  const skin =
    tone === "volt"
      ? "bg-fenrix-volt/10 border-fenrix-volt/30 text-fenrix-volt"
      : tone === "amber"
        ? "bg-amber-400/10 border-amber-400/30 text-amber-300"
        : "bg-white/[0.06] border-[color:var(--fenrix-line-soft)] text-zinc-300";
  return <span className={`fx-badge border px-2.5 py-1 ${skin}`}>{children}</span>;
}

function LiveStatus({ periodLabel }: { periodLabel: string | null }) {
  return (
    <span className="inline-flex items-center gap-2">
      <StatusChip tone="volt">
        <Radio className="h-3 w-3 animate-pulse" />
        Live
      </StatusChip>
      {periodLabel && (
        <>
          <MetaDot />
          <span className="fx-meta">{periodLabel}</span>
        </>
      )}
    </span>
  );
}

/* Football's status line now lives in FootballMatchHero's StatusBadge, which
   owns the whole football header. Keeping a second copy here would let the two
   drift apart on wording (half-time vs Half Time) the moment either changed. */

/* ─────────────────────────────────────────────────────────────────────────
   Score hero
   ───────────────────────────────────────────────────────────────────────── */

/**
 * ONE score hero for every sport.
 *
 * Basketball and football previously shipped as two near-identical 45-line
 * components (BasketballScoreHero / FootballScoreHero) plus two near-identical
 * team-side components — four copies of the same layout that had already
 * drifted apart on gap, record formatting and crest treatment. They are now a
 * single component with a `variant` discriminator, so the geometry cannot
 * diverge again.
 */
function ScoreHero({
  match,
  standings,
  isLive,
  variant,
  subScore = null,
  fouls,
}: {
  fouls?: ReturnType<typeof basketballFouls>;
  match: HeaderMatch;
  standings?: Record<string, TeamRecord> | null;
  isLive: boolean;
  variant: "basketball" | "football" | "generic";
  subScore?: string | null;
}) {
  const showScore = isLive || match.status === "finished";
  const homeRecord = match.home_team ? standings?.[match.home_team.id] : undefined;
  const awayRecord = match.away_team ? standings?.[match.away_team.id] : undefined;

  const home = match.home_score ?? 0;
  const away = match.away_score ?? 0;
  const homeTone: ScoreTone = home === away ? "tie" : home > away ? "lead" : "trail";
  const awayTone: ScoreTone = home === away ? "tie" : away > home ? "lead" : "trail";

  return (
    <div className="pb-2.5 sm:pb-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-5">
        <TeamSide team={match.home_team} record={homeRecord} align="right" variant={variant} />

        <div className="shrink-0 text-center">
          {showScore ? (
            <>
              <div
                role={isLive ? "status" : undefined}
                aria-live={isLive ? "polite" : undefined}
                aria-atomic={isLive ? "true" : undefined}
                aria-label={isLive ? `${match.home_team?.name ?? "Home"} ${home}, ${match.away_team?.name ?? "Away"} ${away}` : undefined}
                className="flex items-center justify-center gap-1.5 sm:gap-3"
              >
                <AnimatedScore value={home} tone={homeTone} />
                <span className="text-2xl sm:text-4xl font-light leading-none text-zinc-600">–</span>
                <AnimatedScore value={away} tone={awayTone} />
              </div>
              {subScore && <p className="mt-1 fx-label-sm tabular-nums">{subScore}</p>}
            </>
          ) : (
            <div className="px-2 fx-meta leading-tight tabular-nums">
              {formatMatchDate(match.scheduled_at)}
              <br />
              {formatMatchTime(match.scheduled_at)}
            </div>
          )}
        </div>

        <TeamSide team={match.away_team} record={awayRecord} align="left" variant={variant} />
      </div>

      {fouls && (
        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs font-bold tabular-nums sm:text-sm">
          <span className="text-right" aria-label="Home team fouls">
            {isLive && fouls.homeBonus && <span className="mr-2 text-fenrix-volt">BONUS</span>}{fouls.home}
          </span>
          <span className="text-zinc-400">Team fouls · {match.current_period > 4 ? "Q4 + OT" : "Q" + (match.current_period || 1)}</span>
          <span aria-label="Away team fouls">
            {fouls.away}{isLive && fouls.awayBonus && <span className="ml-2 text-fenrix-volt">BONUS</span>}
          </span>
        </div>
      )}
      {/* Timeouts — shown once, muted, never duplicated beneath each team. */}
      {variant === "basketball" &&
        isLive &&
        (typeof match.home_timeouts_left === "number" || typeof match.away_timeouts_left === "number") && (
          <p className="mt-2.5 flex items-center justify-center gap-2 fx-label-sm tabular-nums">
            Timeouts
            <MetaDot />
            <span className="text-zinc-400">
              {match.home_timeouts_left ?? 5} – {match.away_timeouts_left ?? 5}
            </span>
          </p>
        )}
    </div>
  );
}

/** Big score digit; pops briefly when the value changes. Leader = Fenrix Volt. */
function AnimatedScore({ value, tone }: { value: number; tone: ScoreTone }) {
  const [flash, setFlash] = useState(false);
  const prev = useRef(value);

  useEffect(() => {
    if (prev.current === value) return;
    prev.current = value;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 450);
    return () => clearTimeout(t);
  }, [value]);

  const color = tone === "lead" ? "text-fenrix-volt" : tone === "tie" ? "text-zinc-100" : "text-zinc-400";

  return (
    <span
      className={`text-5xl sm:text-7xl font-black tabular-nums leading-none tracking-tighter transition-transform duration-300 ${color} ${
        flash ? "scale-[1.18]" : "scale-100"
      }`}
    >
      {value}
    </span>
  );
}

/**
 * One flanking team column — crest, name, and a sport-appropriate record line.
 * Records are assembled through <MetaRun/>, so basketball's "W • L • Seed" and
 * football's "W • D • L • pts • #rank" share one separator implementation
 * instead of two hand-typed bullet strings.
 */
function TeamSide({
  team,
  record,
  align,
  variant,
}: {
  team?: HeaderTeam;
  record?: TeamRecord;
  align: "left" | "right";
  variant: "basketball" | "football" | "generic";
}) {
  const alignItems = align === "right" ? "items-end text-right" : "items-start text-left";

  const recordParts =
    !record
      ? []
      : variant === "football"
        ? [
            `${record.wins}W`,
            `${record.draws ?? 0}D`,
            `${record.losses}L`,
            typeof record.points === "number" && `${record.points}pts`,
            `#${record.rank}`,
          ]
        : [`${record.wins}W`, `${record.losses}L`, `Seed #${record.rank}`];

  const compactRecordParts =
    !record
      ? []
      : variant === "football"
        ? [typeof record.points === "number" && `${record.points}pts`, `#${record.rank}`]
        : [`${record.wins}-${record.losses}`, `#${record.rank}`];

  const inner = (
    <div className={`flex min-w-0 flex-col gap-1 sm:gap-1.5 ${alignItems}`}>
      <TeamCrest team={team} />
      {/* Phones lead with the abbreviation — a full club name at this width
          truncates to noise ("Knights Unit…") next to a 5xl scoreline. */}
      <span className="max-w-full truncate text-sm font-black leading-tight text-white sm:hidden">
        {team?.short_name ?? team?.name}
      </span>
      <span className="hidden max-w-full truncate text-lg font-bold leading-tight text-white transition-colors group-hover/tm:text-fenrix-volt sm:block">
        {team?.name ?? team?.short_name}
      </span>
      {/* The crest fallback already renders the abbreviation, so only spell it
          out separately when a real badge image is present. */}
      {variant === "football" && team?.logo_url && (
        <span className="fx-label-sm hidden tracking-widest sm:block">{team.short_name}</span>
      )}
      {/* A five-part football record ("1W 0D 0L 3pts #1") wraps to two lines on
          a phone, so mobile keeps only the two parts that rank a team. */}
      {recordParts.length > 0 && (
        <>
          <MetaRun
            className="fx-meta text-zinc-400 tabular-nums sm:hidden"
            parts={compactRecordParts}
          />
          <MetaRun
            className="fx-meta hidden text-zinc-400 tabular-nums sm:inline-flex"
            parts={recordParts}
          />
        </>
      )}
    </div>
  );

  if (!team?.slug) return <div className="min-w-0">{inner}</div>;
  return (
    <Link
      href={`/team/${team.slug}`}
      className="fx-tap group/tm block min-w-0 rounded-xl hover:opacity-95"
    >
      {inner}
    </Link>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Tabs
   ───────────────────────────────────────────────────────────────────────── */

function TabButton({
  label,
  fullLabel,
  active,
  onClick,
}: {
  label: string;
  /** Longer wording used from `sm` up, where it fits on one line. */
  fullLabel?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-selected={active}
      role="tab"
      aria-label={fullLabel ?? label}
      className={`fx-tap relative whitespace-nowrap py-2.5 text-[11px] font-bold uppercase tracking-wide sm:py-3 sm:text-xs sm:tracking-wider ${
        active ? "text-fenrix-volt" : "text-zinc-500 hover:text-zinc-300"
      }`}
    >
      {fullLabel ? (
        <>
          <span className="sm:hidden">{label}</span>
          <span className="hidden sm:inline">{fullLabel}</span>
        </>
      ) : (
        label
      )}
      {/* Fixed-width, centre-anchored indicator. The previous left-1/4/right-1/4
          rule made the underline resize with the cell, so it visibly jumped
          width whenever a label wrapped at narrow viewports. */}
      {active && (
        <span
          aria-hidden
          className="absolute bottom-0 left-1/2 h-0.5 w-10 -translate-x-1/2 rounded-full bg-fenrix-volt"
        />
      )}
    </button>
  );
}
