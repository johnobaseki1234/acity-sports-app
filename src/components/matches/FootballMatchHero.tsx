"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Radio } from "lucide-react";
import { EventIcon } from "@/components/ui/EventIcon";
import { RemoteImage } from "@/components/ui/RemoteImage";
import type { HeaderMatch, HeaderTeam } from "@/lib/match/headerStats";
import type { MatchEvent, Player } from "@/lib/supabase/types";
import { formatMatchDate, formatMatchTime } from "@/lib/utils/match";
import { buildKeyIncidents, wentToExtraTime, type KeyIncident } from "@/lib/football/keyIncidents";
import { footballPeriodLengthMinutes } from "@/lib/utils/matchClock";
import { buildShootout } from "@/lib/football/matchPhases";
import { matchCompetitionName } from "@/lib/competitions/labels";
import { getShootoutScore, penaltyWinnerText, resolveMatchResult } from "@/lib/utils/matchResult";

type Props = {
  match: HeaderMatch;
  events: MatchEvent[];
  roster: Player[];
  isLive: boolean;
  periodLabel: string;
  knockoutRound?: string | null;
  displayStatus?: React.ReactNode;
};

type SummaryItem = {
  id: string;
  kind: KeyIncident["kind"] | "shootout_goal";
  minute: string;
  period: number;
  primaryName: string;
  secondaryName?: string;
  secondaryLabel?: "assist" | "off";
  suffix?: string;
};

export function FootballMatchHero({
  match,
  events,
  roster,
  isLive,
  knockoutRound = null,
  displayStatus,
}: Props) {
  const incidents = useMemo(
    () =>
      buildKeyIncidents({
        events,
        roster,
        homeTeamId: match.home_team_id,
        awayTeamId: match.away_team_id,
        periodLengthMinutes: footballPeriodLengthMinutes(match),
      }),
    [events, roster, match.home_team_id, match.away_team_id, match]
  );

  const shootout = useMemo(
    () => buildShootout(events, match.home_team_id, match.away_team_id),
    [events, match.home_team_id, match.away_team_id]
  );
  const extraTime = useMemo(() => wentToExtraTime(events), [events]);
  const showScore = isLive || match.status === "finished";
  const storedShootout = getShootoutScore(match);
  const displayedShootout = shootout
    ? { homeScore: shootout.homeScore, awayScore: shootout.awayScore }
    : storedShootout
      ? { homeScore: storedShootout.home, awayScore: storedShootout.away }
      : null;
  const result = resolveMatchResult(match);
  const homeWon = match.status === "finished" && result.winnerId === match.home_team_id;
  const awayWon = match.status === "finished" && result.winnerId === match.away_team_id;
  const penaltyText = match.status === "finished" ? penaltyWinnerText(match) : null;

  const homeSummary = useMemo(
    () => [
      ...buildTeamSummary(incidents, "home"),
      ...(shootout?.home.map((kick) => ({
        id: kick.id,
        kind: kick.scored ? "shootout_goal" as const : "penalty_miss" as const,
        minute: "PENS",
        period: 5,
        primaryName: kick.playerName ?? "Unknown",
        suffix: kick.scored ? "PEN" : "MISS",
      })) ?? []),
    ],
    [incidents, shootout]
  );
  const awaySummary = useMemo(
    () => [
      ...buildTeamSummary(incidents, "away"),
      ...(shootout?.away.map((kick) => ({
        id: kick.id,
        kind: kick.scored ? "shootout_goal" as const : "penalty_miss" as const,
        minute: "PENS",
        period: 5,
        primaryName: kick.playerName ?? "Unknown",
        suffix: kick.scored ? "PEN" : "MISS",
      })) ?? []),
    ],
    [incidents, shootout]
  );
  const hasSummary = homeSummary.length > 0 || awaySummary.length > 0;

  return (
    <div className="relative flex w-full flex-col px-3 pt-2 sm:px-5 sm:pt-3">
      {!displayStatus && <CompetitionMeta
        season={matchCompetitionName(match)}
        matchday={knockoutRound ?? (match.matchday ? `Matchday ${match.matchday}` : null)}
        venue={match.venue}
      />}

      <div className="grid grid-cols-[minmax(0,0.78fr)_auto_minmax(0,0.78fr)] items-center gap-x-1.5 py-1.5 sm:gap-x-5 sm:py-3">
        <TeamColumn team={match.home_team} align="right" won={homeWon} lost={awayWon} />

        <div className="flex min-w-[88px] shrink-0 flex-col items-center text-center sm:min-w-[144px]">
          {displayStatus ?? <StatusBadge match={match} isLive={isLive} extraTime={extraTime} hasShootout={Boolean(displayedShootout)} />}
          {showScore ? (
            <div
              role={isLive ? "status" : undefined}
              aria-live={isLive ? "polite" : undefined}
              aria-atomic={isLive ? "true" : undefined}
              aria-label={isLive ? `${match.home_team?.name ?? "Home"} ${match.home_score ?? 0}, ${match.away_team?.name ?? "Away"} ${match.away_score ?? 0}` : undefined}
              className="mt-0.5 flex items-baseline justify-center gap-x-1.5 sm:mt-1.5 sm:gap-x-3"
            >
              <ScoreDigit value={match.home_score ?? 0} leading={homeWon || (isLive && (match.home_score ?? 0) > (match.away_score ?? 0))} dim={awayWon} />
              <span className="text-4xl font-light leading-none text-zinc-600 sm:text-6xl">-</span>
              <ScoreDigit value={match.away_score ?? 0} leading={awayWon || (isLive && (match.away_score ?? 0) > (match.home_score ?? 0))} dim={homeWon} />
            </div>
          ) : (
            <div className="mt-2 text-center text-xs font-bold leading-tight tabular-nums text-zinc-300">
              {formatMatchDate(match.scheduled_at)}
              <br />
              <span className="text-zinc-500">{formatMatchTime(match.scheduled_at)}</span>
            </div>
          )}
          {displayedShootout && (
            <span className="mt-1 whitespace-nowrap text-[10px] font-black uppercase tracking-wider text-fenrix-volt tabular-nums">
              {displayedShootout.homeScore}-{displayedShootout.awayScore} pens
            </span>
          )}
          {penaltyText && (
            <span className="mt-1 max-w-[180px] text-[10px] font-black uppercase leading-tight tracking-wider text-fenrix-volt sm:max-w-[260px]">
              {penaltyText}
            </span>
          )}
        </div>

        <TeamColumn team={match.away_team} align="left" won={awayWon} lost={homeWon} />
      </div>

      {hasSummary && (
        <>
          <span aria-hidden className="fx-rule-x" />
          <div className="grid grid-cols-2 gap-x-2 py-1.5 sm:gap-x-6 sm:py-3">
            <EventSummary side="home" items={homeSummary} />
            <EventSummary side="away" items={awaySummary} />
          </div>
        </>
      )}
    </div>
  );
}

function CompetitionMeta({
  season,
  matchday,
  venue,
}: {
  season?: string;
  matchday?: string | null;
  venue?: string | null;
}) {
  const compact = [season, matchday].filter(Boolean);
  if (compact.length === 0 && !venue) return null;

  return (
    <div className="flex min-w-0 items-center justify-center gap-x-2 px-1 text-center">
      {compact.map((part, index) => (
        <span key={`${part}-${index}`} className="inline-flex min-w-0 items-center gap-x-2">
          {index > 0 && <span aria-hidden className="fx-dot" />}
          <span className="truncate text-[10px] font-black uppercase tracking-wider text-zinc-500">{part}</span>
        </span>
      ))}
      {venue && (
        <>
          <span aria-hidden className="fx-dot hidden sm:inline-block" />
          <span className="hidden max-w-[18rem] truncate text-[10px] font-semibold text-zinc-600 sm:inline">
            {venue}
          </span>
        </>
      )}
    </div>
  );
}

function TeamColumn({ team, align, won, lost }: { team?: HeaderTeam; align: "left" | "right"; won?: boolean; lost?: boolean }) {
  const color = team?.primary_color ?? "#3f3f46";
  const alignment = align === "right" ? "items-end text-right" : "items-start text-left";
  const hasBadge = Boolean(team?.logo_url);

  const inner = (
    <div className={`flex min-w-0 flex-col gap-y-0.5 sm:gap-y-1 ${alignment}`}>
      {hasBadge ? (
        <div
          className="relative h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-white/5 sm:h-14 sm:w-14"
          style={{ boxShadow: `0 0 0 1px ${color}44, 0 8px 24px -12px ${color}` }}
        >
          <RemoteImage src={team!.logo_url!} alt="" className="object-contain" sizes="56px" />
        </div>
      ) : (
        <span
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[10px] font-black uppercase text-white sm:h-14 sm:w-14 sm:text-xs"
          style={{ background: color, boxShadow: `0 0 0 1px ${color}44, 0 8px 24px -12px ${color}` }}
        >
          {team?.short_name?.slice(0, 3)}
        </span>
      )}
      <span className={`max-w-full truncate text-xs font-black uppercase leading-none sm:text-base ${won ? "text-fenrix-volt" : lost ? "text-zinc-500" : "text-white"}`}>
        {team?.short_name ?? team?.name}
      </span>
      <span className="max-w-full truncate text-[9px] font-semibold leading-tight text-zinc-500 sm:text-xs">
        {team?.name ?? team?.short_name}
      </span>
    </div>
  );

  if (!team?.slug) return <div className="min-w-0">{inner}</div>;
  return (
    <Link href={`/team/${team.slug}`} className="fx-tap block min-w-0 rounded-xl hover:brightness-110">
      {inner}
    </Link>
  );
}

function ScoreDigit({ value, leading, dim }: { value: number; leading: boolean; dim?: boolean }) {
  return (
    <span
      className={`text-5xl font-black leading-none tabular-nums sm:text-8xl ${
        leading ? "text-fenrix-volt" : dim ? "text-zinc-500" : "text-zinc-100"
      }`}
    >
      {value}
    </span>
  );
}

function StatusBadge({
  match,
  isLive,
  extraTime,
  hasShootout,
}: {
  match: HeaderMatch;
  isLive: boolean;
  extraTime: boolean;
  hasShootout: boolean;
}) {
  const status = match.status as string;
  const isBreak = status === "halftime";
  const label =
    hasShootout
      ? "PENS"
      : status === "live"
        ? match.current_period >= 5
          ? "PENS"
          : match.current_period > 2 || extraTime
            ? "ET"
            : "LIVE"
        : isBreak
          ? "HT"
          : status === "finished"
            ? extraTime
              ? "ET"
              : "FT"
            : status === "postponed"
              ? "Postponed"
              : status === "cancelled"
                ? "Cancelled"
                : status === "suspended"
                  ? "Suspended"
                  : "Kick-off";

  const tone =
    isLive && label === "LIVE"
      ? "border-fenrix-volt/30 bg-fenrix-volt/10 text-fenrix-volt"
      : isBreak
        ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
        : "border-[color:var(--fenrix-line-soft)] bg-white/[0.06] text-zinc-300";

  return (
    <span className={`inline-flex h-6 items-center gap-x-1.5 rounded-lg border px-2 text-[10px] font-black uppercase tracking-wider ${tone}`}>
      {isLive && label === "LIVE" && <Radio className="h-3 w-3 animate-pulse" />}
      <span className="whitespace-nowrap">{label}</span>
    </span>
  );
}

/** Goals (any flavour) lead the strip, cards follow — the way Google's match
 *  summary blocks incidents by type rather than interleaving them by minute. */
function incidentCategory(kind: KeyIncident["kind"]): number {
  switch (kind) {
    case "goal":
    case "own_goal":
    case "penalty_scored":
    case "penalty_miss":
      return 0;
    default:
      return 1; // yellow / red cards
  }
}

function buildTeamSummary(incidents: KeyIncident[], side: "home" | "away"): SummaryItem[] {
  return incidents
    .filter((incident) => incident.side === side)
    .filter((incident) =>
      incident.kind === "goal" ||
      incident.kind === "own_goal" ||
      incident.kind === "penalty_scored" ||
      incident.kind === "penalty_miss"
    )
    .slice()
    .sort((a, b) => incidentCategory(a.kind) - incidentCategory(b.kind))
    .slice(0, 3)
    .map((incident) => ({
      id: incident.id,
      kind: incident.kind,
      minute: incident.minute,
      period: incident.period,
      primaryName: incident.primaryName,
      secondaryName: incident.secondaryName,
      secondaryLabel: incident.secondaryLabel,
      suffix: incidentSuffix(incident),
    }));
}

function incidentSuffix(incident: KeyIncident): string | undefined {
  if (incident.kind === "own_goal") return "OG";
  if (incident.kind === "penalty_scored") return "PEN";
  if (incident.kind === "penalty_miss") return "MISS";
  if (incident.period > 2) return "ET";
  return undefined;
}

function EventSummary({ side, items }: { side: "home" | "away"; items: SummaryItem[] }) {
  const alignment = side === "home" ? "items-end text-right" : "items-start text-left";

  if (items.length === 0) return <div className={`min-w-0 ${alignment}`} aria-hidden />;

  return (
    <ul className={`flex min-w-0 flex-col gap-y-0.5 sm:gap-y-1 ${alignment}`} aria-label={`${side} match events`}>
      {items.map((item) => (
        <li key={item.id} className={`flex max-w-full items-start gap-x-1.5 ${side === "home" ? "flex-row-reverse" : ""}`}>
          <IncidentIcon kind={item.kind} />
          <span className="min-w-0 text-[10px] font-semibold leading-tight text-zinc-200 sm:text-xs">
            <span className="inline-flex max-w-full items-baseline gap-x-1">
              <span className="truncate">{item.primaryName}</span>
              {item.minute && <span className="shrink-0 font-bold tabular-nums text-zinc-500">{item.minute}</span>}
              {item.suffix && (
                <span className="shrink-0 text-[9px] font-black uppercase tracking-wider text-zinc-500">{item.suffix}</span>
              )}
            </span>
            {item.secondaryName && item.secondaryLabel === "assist" && (
              <span className="hidden max-w-full truncate text-[9px] font-medium text-zinc-500 sm:block sm:text-[10px]">
                assist {item.secondaryName}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function IncidentIcon({ kind }: { kind: SummaryItem["kind"] }) {
  const type = kind === "shootout_goal" ? "penalty_scored" : kind;
  const color =
    kind === "yellow_card"
      ? "text-amber-300 fill-amber-300"
      : kind === "red_card"
        ? "text-fenrix-crimson fill-fenrix-crimson"
        : kind === "penalty_miss"
          ? "text-zinc-500"
          : kind === "own_goal"
            ? "text-fenrix-crimson"
            : "text-fenrix-volt";

  return (
    <span className={`mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center sm:h-4 sm:w-4 ${color}`}>
      <EventIcon type={type} className="h-3 w-3 sm:h-3.5 sm:w-3.5" strokeWidth={2.5} />
    </span>
  );
}
