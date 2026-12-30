"use client";

import { useMemo } from "react";
import type { Match, MatchEvent, Sport, Team } from "@/lib/supabase/types";
import { TEAM_FOUL_LIMIT, TEAM_FOUL_TYPES } from "@/lib/match/headerStats";
import { computePeriodScores } from "@/lib/utils/periodScores";
import { countTeamEvents, computeLeadProgression, foulsByPeriod } from "@/lib/match/teamStats";
import { computeMomentum, hasMomentum } from "@/lib/match/momentum";
import { computeWinProbability } from "@/lib/match/winProbability";
import { MomentumFlow } from "./MomentumFlow";
import { ComparisonShell, Block, SplitStatBar } from "./StatComparison";

/**
 * Fenrix basketball match report — the official-looking summary below the
 * Team Comparison.
 *
 * Scope is deliberately narrow: this panel carries ONLY what the comparison
 * above cannot express as a head-to-head bar. Team shooting splits, rebounding
 * and the scoring breakdown used to be repeated here in a second table; they
 * now live once, in the comparison. What is left is genuinely period-shaped
 * data — how the game moved, quarter by quarter.
 *
 * Every figure is read from the same event ledger the box score uses.
 */

type Props = {
  match: Match;
  sport: Sport;
  homeTeam?: Team;
  awayTeam?: Team;
  events: MatchEvent[];
};

export function BasketballMatchSummary({
  match,
  sport,
  homeTeam,
  awayTeam,
  events,
}: Props) {
  const live = useMemo(() => events.filter((e) => !e.voided_at), [events]);

  const periodScores = useMemo(
    () =>
      computePeriodScores({
        events,
        scoringRules: sport.scoring_rules,
        homeTeamId: match.home_team_id,
        awayTeamId: match.away_team_id,
        periodCount: sport.periods.count,
        sportSlug: sport.slug,
      }),
    [events, sport, match.home_team_id, match.away_team_id]
  );

  const lead = useMemo(
    () => computeLeadProgression(events, sport, match.home_team_id, match.away_team_id),
    [events, sport, match.home_team_id, match.away_team_id]
  );

  const momentum = useMemo(
    () =>
      computeMomentum({
        events,
        sport,
        homeTeamId: match.home_team_id,
        awayTeamId: match.away_team_id,
      }),
    [events, sport, match.home_team_id, match.away_team_id]
  );

  // null while the match isn't live (nothing honest to estimate before or
  // after the fact) or for a sport with no disclosed model — see
  // lib/match/winProbability.ts for exactly what this is and isn't.
  const winProbability = useMemo(() => computeWinProbability({ match, sport }), [match, sport]);

  // Only quarters that actually happened — an unplayed OT never renders.
  const played = periodScores.filter(
    (p) => p.period <= sport.periods.count || p.home > 0 || p.away > 0
  );
  const periods = played.map((p) => p.period);

  const homeFouls = foulsByPeriod(live, homeTeam?.id, TEAM_FOUL_TYPES, periods);
  const awayFouls = foulsByPeriod(live, awayTeam?.id, TEAM_FOUL_TYPES, periods);

  if (live.length === 0) return null;

  const largest = Math.max(lead.largestLeadHome, lead.largestLeadAway);
  const largestBy =
    lead.largestLeadHome === lead.largestLeadAway
      ? null
      : lead.largestLeadHome > lead.largestLeadAway
        ? { name: homeTeam?.short_name ?? "Home", side: "home" as const }
        : { name: awayTeam?.short_name ?? "Away", side: "away" as const };

  return (
    <ComparisonShell
      homeShort={homeTeam?.short_name}
      awayShort={awayTeam?.short_name}
      title="Match Report"
    >
      <div className="flex w-full flex-col gap-y-6 md:gap-y-8">
        {/* ── Scoring by quarter ───────────────────────────────────── */}
        <Block title="Scoring by Quarter">
          <PeriodTable
            periods={played}
            homeName={homeTeam?.short_name ?? "Home"}
            awayName={awayTeam?.short_name ?? "Away"}
            homeTotal={match.home_score ?? 0}
            awayTotal={match.away_score ?? 0}
          />
        </Block>

        {/* ── Momentum / run of play ───────────────────────────────── */}
        {hasMomentum(momentum) && (
          <Block title="Momentum">
            <MomentumFlow
              momentum={momentum}
              homeShort={homeTeam?.short_name ?? "Home"}
              awayShort={awayTeam?.short_name ?? "Away"}
            />
          </Block>
        )}

        {/* ── Win probability ──────────────────────────────────────── */}
        {winProbability && (
          <Block title="Win Probability">
            <SplitStatBar
              label={`${homeTeam?.short_name ?? "Home"} vs ${awayTeam?.short_name ?? "Away"}`}
              home={Math.round(winProbability.home * 100)}
              away={Math.round(winProbability.away * 100)}
              format="pct"
            />
            <p className="w-full text-center text-[10px] font-medium text-zinc-600">
              Estimate from score and periods remaining — not a prediction of what actually happens next.
            </p>
          </Block>
        )}

        {/* ── Lead progression ─────────────────────────────────────── */}
        <Block title="Lead Progression">
          <div className="grid w-full grid-cols-3 gap-2">
            <LeadTile
              label="Largest Lead"
              value={largest}
              caption={largestBy?.name ?? "Level"}
              side={largestBy?.side}
            />
            <LeadTile label="Lead Changes" value={lead.leadChanges} />
            <LeadTile label="Times Tied" value={lead.timesTied} />
          </div>
        </Block>

        {/* ── Team fouls by quarter ────────────────────────────────── */}
        <Block title="Team Fouls by Quarter">
          <div className="flex w-full flex-col gap-y-2">
            <FoulTable
              periods={played}
              homeName={homeTeam?.short_name ?? "Home"}
              awayName={awayTeam?.short_name ?? "Away"}
              homeFouls={homeFouls}
              awayFouls={awayFouls}
              homeTotal={countTeamEvents(live, homeTeam?.id, TEAM_FOUL_TYPES)}
              awayTotal={countTeamEvents(live, awayTeam?.id, TEAM_FOUL_TYPES)}
            />
            <p className="text-[10px] font-medium text-zinc-600">
              Highlighted quarters reached {TEAM_FOUL_LIMIT} team fouls. The opponent gets the bonus.
            </p>
          </div>
        </Block>
      </div>
    </ComparisonShell>
  );
}

// ── Period tables ───────────────────────────────────────────────────────────

type PeriodRow = { period: number; label: string; home: number; away: number };

/** Wide-content wrapper: scrolls inside itself so the page never does. */
function ScrollX({ children }: { children: React.ReactNode }) {
  return <div className="w-full overflow-x-auto">{children}</div>;
}

function PeriodTable({
  periods,
  homeName,
  awayName,
  homeTotal,
  awayTotal,
}: {
  periods: PeriodRow[];
  homeName: string;
  awayName: string;
  homeTotal: number;
  awayTotal: number;
}) {
  return (
    <ScrollX>
      <table className="w-full min-w-[300px] text-xs">
        <thead>
          <tr className="border-b border-[color:var(--fenrix-line)] text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            <th className="py-2 pr-2 text-left">Team</th>
            {periods.map((p) => (
              <th key={p.period} className="w-11 px-1.5 py-2 text-center">
                {p.label}
              </th>
            ))}
            <th className="w-12 py-2 pl-2 text-right text-zinc-300">Total</th>
          </tr>
        </thead>
        <tbody>
          <ScoreRow
            name={homeName}
            side="home"
            cells={periods.map((p) => ({ value: p.home, won: p.home > p.away }))}
            total={homeTotal}
            winner={homeTotal > awayTotal}
          />
          <ScoreRow
            name={awayName}
            side="away"
            cells={periods.map((p) => ({ value: p.away, won: p.away > p.home }))}
            total={awayTotal}
            winner={awayTotal > homeTotal}
          />
        </tbody>
      </table>
    </ScrollX>
  );
}

function ScoreRow({
  name,
  side,
  cells,
  total,
  winner,
}: {
  name: string;
  side: "home" | "away";
  cells: { value: number; won: boolean }[];
  total: number;
  winner: boolean;
}) {
  const accent = side === "home" ? "text-fenrix-volt" : "text-[color:var(--fenrix-cyan)]";
  return (
    <tr className="border-b border-[color:var(--fenrix-line)] last:border-0">
      <td className={`truncate py-2.5 pr-2 text-left text-xs font-bold uppercase tracking-wider ${accent}`}>
        {name}
      </td>
      {cells.map((c, i) => (
        <td
          key={i}
          className={`px-1.5 py-2.5 text-center text-sm font-bold tabular-nums ${
            c.won ? accent : "text-zinc-300"
          }`}
        >
          {c.value}
        </td>
      ))}
      <td
        className={`py-2.5 pl-2 text-right text-base font-bold tabular-nums ${
          winner ? accent : "text-zinc-200"
        }`}
      >
        {total}
      </td>
    </tr>
  );
}

function FoulTable({
  periods,
  homeName,
  awayName,
  homeFouls,
  awayFouls,
  homeTotal,
  awayTotal,
}: {
  periods: PeriodRow[];
  homeName: string;
  awayName: string;
  homeFouls: Record<number, number>;
  awayFouls: Record<number, number>;
  homeTotal: number;
  awayTotal: number;
}) {
  return (
    <ScrollX>
      <table className="w-full min-w-[300px] text-xs">
        <thead>
          <tr className="border-b border-[color:var(--fenrix-line)] text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            <th className="py-2 pr-2 text-left">Team</th>
            {periods.map((p) => (
              <th key={p.period} className="w-11 px-1.5 py-2 text-center">
                {p.label}
              </th>
            ))}
            <th className="w-12 py-2 pl-2 text-right text-zinc-300">Total</th>
          </tr>
        </thead>
        <tbody>
          <FoulRow name={homeName} side="home" periods={periods} fouls={homeFouls} total={homeTotal} />
          <FoulRow name={awayName} side="away" periods={periods} fouls={awayFouls} total={awayTotal} />
        </tbody>
      </table>
    </ScrollX>
  );
}

function FoulRow({
  name,
  side,
  periods,
  fouls,
  total,
}: {
  name: string;
  side: "home" | "away";
  periods: PeriodRow[];
  fouls: Record<number, number>;
  total: number;
}) {
  const accent = side === "home" ? "text-fenrix-volt" : "text-[color:var(--fenrix-cyan)]";
  return (
    <tr className="border-b border-[color:var(--fenrix-line)] last:border-0">
      <td className={`truncate py-2.5 pr-2 text-left text-xs font-bold uppercase tracking-wider ${accent}`}>
        {name}
      </td>
      {periods.map((p) => {
        const n = fouls[p.period] ?? 0;
        const bonus = n >= TEAM_FOUL_LIMIT;
        return (
          <td key={p.period} className="px-1.5 py-2.5 text-center">
            <span
              className={`inline-grid h-6 w-6 place-items-center rounded-lg text-xs font-bold tabular-nums ${
                bonus ? "bg-fenrix-crimson/15 text-fenrix-crimson" : "text-zinc-300"
              }`}
            >
              {n}
            </span>
          </td>
        );
      })}
      <td className="py-2.5 pl-2 text-right text-sm font-bold tabular-nums text-zinc-200">{total}</td>
    </tr>
  );
}

function LeadTile({
  label,
  value,
  caption,
  side,
}: {
  label: string;
  value: number;
  caption?: string;
  side?: "home" | "away";
}) {
  const accent =
    side === "away" ? "text-[color:var(--fenrix-cyan)]" : side === "home" ? "text-fenrix-volt" : "text-zinc-200";
  return (
    <div className="flex flex-col items-center gap-y-1.5 rounded-xl border border-[color:var(--fenrix-line)] bg-white/[0.03] px-2 py-3">
      <div className={`text-2xl font-bold leading-none tabular-nums ${accent}`}>{value}</div>
      <div className="text-center text-[10px] font-bold uppercase tracking-wider leading-tight text-zinc-500">
        {label}
      </div>
      {caption && (
        <div className="w-full truncate text-center text-[10px] font-bold uppercase tracking-wider text-zinc-600">
          {caption}
        </div>
      )}
    </div>
  );
}
