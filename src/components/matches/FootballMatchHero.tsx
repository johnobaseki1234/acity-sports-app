"use client";

import { useMemo } from "react";
import Link from "next/link";
import type { Match, MatchEvent, Player, Team } from "@/lib/supabase/types";
import { formatMatchDate, formatMatchTime, getStatusLabel } from "@/lib/utils/match";
import { buildKeyIncidents, wentToExtraTime, type KeyIncident } from "@/lib/football/keyIncidents";
import { buildShootout } from "@/lib/football/matchPhases";

/**
 * FOOTBALL MATCH HERO — broadcast-style header.
 *
 * Replaces the generic score strip for football only; basketball and
 * volleyball keep the shared ScoreHero untouched.
 *
 * Priority order is the one a fan actually scans: score, state, then the
 * incidents that produced it. Everything that used to compete for that space —
 * season records, points, league rank, W/D/L lines — is gone from the header;
 * none of it is lost, it lives in Standings and the tabs below.
 *
 * Height budget: ~200px at 320–390px. Each band is fixed-cost:
 *   competition meta ~24px · crest+score ~104px · status ~22px · ticker ~44px
 *
 * All four bands are pure flow — nothing is absolutely positioned or given a
 * hard height, so a long club name grows its own row instead of colliding.
 */

type Props = {
  match: Match;
  events: MatchEvent[];
  roster: Player[];
  isLive: boolean;
  periodLabel: string;
  knockoutRound?: string | null;
};

export function FootballMatchHero({
  match,
  events,
  roster,
  isLive,
  periodLabel,
  knockoutRound = null,
}: Props) {
  const incidents = useMemo(
    () =>
      buildKeyIncidents({
        events,
        roster,
        homeTeamId: match.home_team_id,
        awayTeamId: match.away_team_id,
      }),
    [events, roster, match.home_team_id, match.away_team_id]
  );

  const shootout = useMemo(
    () => buildShootout(events, match.home_team_id, match.away_team_id),
    [events, match.home_team_id, match.away_team_id]
  );
  const extraTime = useMemo(() => wentToExtraTime(events), [events]);

  const showScore = isLive || match.status === "finished";

  return (
    <div className="relative flex w-full flex-col gap-y-2 px-3 pt-2.5 sm:px-5 sm:pt-3.5">
      {/* ── 1. Competition metadata — deliberately quiet ──────────── */}
      <CompetitionMeta
        season={match.season?.name}
        matchday={knockoutRound ?? (match.matchday ? `Matchday ${match.matchday}` : null)}
        venue={match.venue}
      />

      {/* ── 2. Score hero — crests outweigh type ──────────────────── */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-2 sm:gap-x-4">
        <TeamPole team={match.home_team} align="right" />

        <div className="flex shrink-0 flex-col items-center gap-y-1">
          {showScore ? (
            <div className="flex items-baseline gap-x-2 sm:gap-x-3">
              <ScoreDigit value={match.home_score ?? 0} leading={(match.home_score ?? 0) > (match.away_score ?? 0)} />
              <span className="text-2xl font-light leading-none text-zinc-700 sm:text-3xl">–</span>
              <ScoreDigit value={match.away_score ?? 0} leading={(match.away_score ?? 0) > (match.home_score ?? 0)} />
            </div>
          ) : (
            <div className="px-1 text-center text-xs font-medium leading-tight tabular-nums text-zinc-500">
              {formatMatchDate(match.scheduled_at)}
              <br />
              {formatMatchTime(match.scheduled_at)}
            </div>
          )}

          {/* ── 4. Live match state ──────────────────────────────── */}
          <StatusBadge match={match} isLive={isLive} periodLabel={periodLabel} extraTime={extraTime} />

          {/* Shootout result outranks the 90-minute score once it exists. */}
          {shootout && (
            <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-wider text-fenrix-volt tabular-nums">
              {shootout.homeScore}–{shootout.awayScore} on penalties
            </span>
          )}
        </div>

        <TeamPole team={match.away_team} align="left" />
      </div>

      {/* ── 3. Key incident ticker — hidden entirely when empty ───── */}
      {incidents.length > 0 && (
        <>
          <span aria-hidden className="fx-rule-x" />
          <IncidentTicker incidents={incidents} />
        </>
      )}
    </div>
  );
}

/* ── 1. Competition metadata ─────────────────────────────────────────────── */

function CompetitionMeta({
  season,
  matchday,
  venue,
}: {
  season?: string;
  matchday?: string | null;
  venue?: string | null;
}) {
  const line = [season, matchday].filter(Boolean);
  if (line.length === 0 && !venue) return null;
  return (
    <div className="flex min-w-0 flex-col items-center gap-y-0.5">
      <div className="flex min-w-0 max-w-full items-center gap-x-2">
        {line.map((part, i) => (
          <span key={i} className="flex min-w-0 items-center gap-x-2">
            {i > 0 && <span aria-hidden className="fx-dot" />}
            <span className="truncate text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {part}
            </span>
          </span>
        ))}
      </div>
      {venue && (
        <span className="max-w-full truncate text-[10px] font-medium text-zinc-600">{venue}</span>
      )}
    </div>
  );
}

/* ── 2. Score hero ───────────────────────────────────────────────────────── */

/** Crest is the dominant mark; the abbreviation supports it, the club name
 *  only appears where there is room for it to read as a name rather than an
 *  ellipsis. No records, points or rank — those belong to Standings. */
function TeamPole({ team, align }: { team?: Team; align: "left" | "right" }) {
  const color = team?.primary_color ?? "#3f3f46";
  const alignment = align === "right" ? "items-end text-right" : "items-start text-left";
  const hasBadge = Boolean(team?.logo_url);
  // Clubs whose name IS their abbreviation ("ELI", "DRA") would otherwise print
  // the same three letters twice under the crest.
  const nameIsAbbreviation =
    !team?.name || !team?.short_name || team.name.trim().toLowerCase() === team.short_name.trim().toLowerCase();

  const inner = (
    <div className={`flex min-w-0 flex-col gap-y-1.5 ${alignment}`}>
      {hasBadge ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={team!.logo_url!}
          alt=""
          className="h-12 w-12 shrink-0 rounded-xl bg-white/5 object-contain sm:h-14 sm:w-14"
          style={{ boxShadow: `0 0 0 1px ${color}44, 0 8px 24px -10px ${color}` }}
        />
      ) : (
        <span
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-xs font-bold uppercase tracking-wider text-white sm:h-14 sm:w-14"
          style={{ background: color, boxShadow: `0 0 0 1px ${color}44, 0 8px 24px -10px ${color}` }}
        >
          {team?.short_name?.slice(0, 3)}
        </span>
      )}

      {/* The letter-fallback crest IS the abbreviation, so repeating it below
          would print the same three characters twice. In that case lead with
          the club name instead; a real badge keeps the abbreviation. */}
      {hasBadge ? (
        <>
          <span className="max-w-full truncate text-sm font-bold uppercase tracking-wider leading-none text-white">
            {team?.short_name ?? team?.name}
          </span>
          {!nameIsAbbreviation && (
            <span className="hidden max-w-full truncate text-[11px] font-medium leading-none text-zinc-500 sm:block">
              {team?.name}
            </span>
          )}
        </>
      ) : (
        !nameIsAbbreviation && (
          <span className="max-w-full truncate text-sm font-bold leading-none text-white">
            {team?.name}
          </span>
        )
      )}
    </div>
  );

  if (!team?.slug) return <div className="min-w-0">{inner}</div>;
  return (
    <Link href={`/team/${team.slug}`} className="fx-tap block min-w-0 rounded-xl hover:brightness-110">
      {inner}
    </Link>
  );
}

function ScoreDigit({ value, leading }: { value: number; leading: boolean }) {
  return (
    <span
      className={`text-4xl font-bold leading-none tracking-tighter tabular-nums sm:text-5xl ${
        leading ? "text-fenrix-volt" : "text-zinc-100"
      }`}
    >
      {value}
    </span>
  );
}

/* ── 4. Match state ──────────────────────────────────────────────────────── */

function StatusBadge({
  match,
  isLive,
  periodLabel,
  extraTime,
}: {
  match: Match;
  isLive: boolean;
  periodLabel: string;
  extraTime: boolean;
}) {
  if (match.status === "live") {
    return (
      <span className="inline-flex items-center gap-x-1.5 rounded-lg border border-fenrix-volt/30 bg-fenrix-volt/10 px-2 py-0.5">
        <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-fenrix-volt" />
        <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-wider text-fenrix-volt">
          Live
          {match.current_period > 0 && ` · ${extraTime ? "ET" : periodLabel}`}
        </span>
      </span>
    );
  }

  const tone =
    match.status === "halftime"
      ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
      : "border-[color:var(--fenrix-line)] bg-white/[0.06] text-zinc-400";

  const label =
    match.status === "halftime"
      ? "Half Time"
      : match.status === "finished"
        ? extraTime
          ? "After Extra Time"
          : "Full Time"
        : match.status === "scheduled"
          ? "Kick-off"
          : getStatusLabel(match.status);

  return (
    <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 ${tone}`}>
      <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-wider">{label}</span>
    </span>
  );
}

/* ── 3. Key incident ticker ──────────────────────────────────────────────── */

/** Glyph + tone per incident kind. Lucide-free: these are geometric marks
 *  drawn with borders, so they stay crisp at 10px where an icon font blurs. */
function IncidentMark({ kind }: { kind: KeyIncident["kind"] }) {
  if (kind === "yellow_card" || kind === "red_card") {
    return (
      <span
        aria-hidden
        className={`h-3 w-[9px] shrink-0 rounded-[2px] ${
          kind === "yellow_card" ? "bg-amber-400" : "bg-fenrix-crimson"
        }`}
      />
    );
  }
  if (kind === "substitution") {
    return (
      <span aria-hidden className="grid h-3 w-3 shrink-0 place-items-center">
        <span className="block h-2 w-2 rotate-45 border-r-2 border-t-2 border-cyan-400" />
      </span>
    );
  }
  if (kind === "penalty_miss") {
    return (
      <span
        aria-hidden
        className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-dashed border-zinc-500"
      />
    );
  }
  // Goals: a filled ball. Own goals invert to crimson — the scorer's mistake.
  return (
    <span
      aria-hidden
      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
        kind === "own_goal" ? "bg-fenrix-crimson" : "bg-fenrix-volt"
      }`}
    />
  );
}

const KIND_SUFFIX: Partial<Record<KeyIncident["kind"], string>> = {
  own_goal: "OG",
  penalty_scored: "PEN",
  penalty_miss: "PEN MISS",
};

/**
 * Horizontal incident rail. Scrolls inside its own box, so a 12-goal thriller
 * never widens the page — the header height stays fixed no matter how eventful
 * the match was.
 */
function IncidentTicker({ incidents }: { incidents: KeyIncident[] }) {
  return (
    <div className="-mx-3 w-[calc(100%+1.5rem)] overflow-x-auto pb-2.5 sm:-mx-5 sm:w-[calc(100%+2.5rem)] sm:pb-3">
      <ul className="flex w-max items-stretch gap-x-1.5 px-3 sm:px-5">
        {incidents.map((inc) => (
          <li
            key={inc.id}
            className="flex shrink-0 items-center gap-x-1.5 rounded-lg border border-[color:var(--fenrix-line)] bg-white/[0.03] px-2 py-1"
          >
            <IncidentMark kind={inc.kind} />
            <span className="flex min-w-0 flex-col leading-none">
              <span className="flex items-baseline gap-x-1">
                {inc.minute && (
                  <span className="text-[10px] font-bold tabular-nums text-zinc-400">{inc.minute}</span>
                )}
                <span className="max-w-[9rem] truncate text-[11px] font-bold text-zinc-100">
                  {inc.primaryName}
                </span>
                {KIND_SUFFIX[inc.kind] && (
                  <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                    {KIND_SUFFIX[inc.kind]}
                  </span>
                )}
              </span>
              {inc.secondaryName && (
                <span className="mt-0.5 max-w-[10rem] truncate text-[9px] font-medium text-zinc-500">
                  {inc.secondaryLabel === "assist" ? "assist " : "off "}
                  {inc.secondaryName}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
