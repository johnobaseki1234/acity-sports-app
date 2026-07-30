"use client";

import { useMemo } from "react";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
import { computePeriodScores } from "@/lib/utils/periodScores";
import { pct, totalRebounds } from "@/lib/utils/singleGameStats";
import {
  sumRosterStats,
  countTeamEvents,
  computeLeadProgression,
  foulsByPeriod,
  pointsInPaint,
  benchPoints,
} from "@/lib/match/teamStats";

/**
 * Fenrix match report for basketball — the official-looking summary that sits
 * below the Team Comparison. Every number is read from the same event ledger
 * the box score uses; nothing here is stored or recomputed differently.
 *
 * Layout is a three-column report rail (home · label · away) rather than more
 * comparison bars, so it reads as a printed game summary instead of repeating
 * the section above.
 */

type Props = {
  match: Match;
  sport: Sport;
  homeTeam?: Team;
  awayTeam?: Team;
  homeRoster: Player[];
  awayRoster: Player[];
  events: MatchEvent[];
  lineups?: MatchLineup[];
};

export function BasketballMatchSummary({
  match,
  sport,
  homeTeam,
  awayTeam,
  homeRoster,
  awayRoster,
  events,
  lineups = [],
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

  const h = useMemo(() => sumRosterStats(homeRoster, events, sport), [homeRoster, events, sport]);
  const a = useMemo(() => sumRosterStats(awayRoster, events, sport), [awayRoster, events, sport]);

  const lead = useMemo(
    () => computeLeadProgression(events, sport, match.home_team_id, match.away_team_id),
    [events, sport, match.home_team_id, match.away_team_id]
  );

  // Only quarters that actually happened — an unplayed OT never renders.
  const playedPeriods = periodScores.filter(
    (p) => p.period <= sport.periods.count || p.home > 0 || p.away > 0
  );

  const homeFouls = foulsByPeriod(live, homeTeam?.id, ["foul"], playedPeriods.map((p) => p.period));
  const awayFouls = foulsByPeriod(live, awayTeam?.id, ["foul"], playedPeriods.map((p) => p.period));

  const zoneData = live.some((e) => {
    const z = (e.details as { zone?: number } | null)?.zone;
    return z !== undefined && z !== null;
  });
  const homePaint = zoneData ? pointsInPaint(live, homeTeam?.id) : null;
  const awayPaint = zoneData ? pointsInPaint(live, awayTeam?.id) : null;
  const homeBench = benchPoints(live, sport, homeTeam?.id, lineups);
  const awayBench = benchPoints(live, sport, awayTeam?.id, lineups);

  const twoMadeH = h.fgMade - h.threeMade;
  const twoMadeA = a.fgMade - a.threeMade;
  const twoAttH = h.fgAttempted - h.threeAttempted;
  const twoAttA = a.fgAttempted - a.threeAttempted;

  if (live.length === 0) return null;

  return (
    <section className="rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl overflow-hidden">
      <ReportHeader
        homeShort={homeTeam?.short_name}
        awayShort={awayTeam?.short_name}
        homeScore={match.home_score ?? 0}
        awayScore={match.away_score ?? 0}
      />

      <div className="p-5 space-y-7">
        {/* ── Quarter scores ───────────────────────────────────────── */}
        <Block title="Scoring by Quarter">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[9px] font-black uppercase tracking-widest text-zinc-500">
                  <th className="py-2 pr-2 text-left">Team</th>
                  {playedPeriods.map((p) => (
                    <th key={p.period} className="px-1.5 py-2 text-center w-11">{p.label}</th>
                  ))}
                  <th className="pl-2 py-2 text-right w-12 text-fenrix-volt">T</th>
                </tr>
              </thead>
              <tbody>
                <QuarterRow
                  name={homeTeam?.short_name ?? "Home"}
                  cells={playedPeriods.map((p) => ({ value: p.home, won: p.home > p.away }))}
                  total={match.home_score ?? 0}
                  winner={(match.home_score ?? 0) > (match.away_score ?? 0)}
                />
                <QuarterRow
                  name={awayTeam?.short_name ?? "Away"}
                  cells={playedPeriods.map((p) => ({ value: p.away, won: p.away > p.home }))}
                  total={match.away_score ?? 0}
                  winner={(match.away_score ?? 0) > (match.home_score ?? 0)}
                />
              </tbody>
            </table>
          </div>
        </Block>

        {/* ── Lead progression ─────────────────────────────────────── */}
        <Block title="Lead Progression">
          <div className="grid grid-cols-3 gap-2">
            <LeadTile
              label="Largest Lead"
              value={`${Math.max(lead.largestLeadHome, lead.largestLeadAway)}`}
              caption={
                lead.largestLeadHome === lead.largestLeadAway
                  ? "level"
                  : lead.largestLeadHome > lead.largestLeadAway
                    ? (homeTeam?.short_name ?? "Home")
                    : (awayTeam?.short_name ?? "Away")
              }
            />
            <LeadTile label="Lead Changes" value={`${lead.leadChanges}`} />
            <LeadTile label="Times Tied" value={`${lead.timesTied}`} />
          </div>
        </Block>

        {/* ── Team shooting summary ────────────────────────────────── */}
        <Block title="Team Shooting">
          <div className="space-y-0.5">
            <ReportRow
              label="Field Goals"
              home={`${h.fgMade}/${h.fgAttempted}`}
              away={`${a.fgMade}/${a.fgAttempted}`}
              homeSub={`${pct(h.fgMade, h.fgAttempted)}%`}
              awaySub={`${pct(a.fgMade, a.fgAttempted)}%`}
            />
            <ReportRow
              label="2-Point"
              home={`${twoMadeH}/${twoAttH}`}
              away={`${twoMadeA}/${twoAttA}`}
              homeSub={`${pct(twoMadeH, twoAttH)}%`}
              awaySub={`${pct(twoMadeA, twoAttA)}%`}
            />
            <ReportRow
              label="3-Point"
              home={`${h.threeMade}/${h.threeAttempted}`}
              away={`${a.threeMade}/${a.threeAttempted}`}
              homeSub={`${pct(h.threeMade, h.threeAttempted)}%`}
              awaySub={`${pct(a.threeMade, a.threeAttempted)}%`}
            />
            <ReportRow
              label="Free Throws"
              home={`${h.ftMade}/${h.ftAttempted}`}
              away={`${a.ftMade}/${a.ftAttempted}`}
              homeSub={`${pct(h.ftMade, h.ftAttempted)}%`}
              awaySub={`${pct(a.ftMade, a.ftAttempted)}%`}
            />
            <ReportRow label="Rebounds" home={totalRebounds(h)} away={totalRebounds(a)} />
            <ReportRow label="Assists" home={h.assists} away={a.assists} />
            <ReportRow label="Steals" home={h.steals} away={a.steals} />
            <ReportRow label="Blocks" home={h.blocks} away={a.blocks} />
            <ReportRow label="Turnovers" home={h.turnovers} away={a.turnovers} lowerIsBetter />
          </div>
        </Block>

        {/* ── Scoring breakdown ────────────────────────────────────── */}
        <Block title="Scoring Breakdown">
          <div className="space-y-0.5">
            {homePaint !== null && awayPaint !== null ? (
              <ReportRow label="Points in the Paint" home={homePaint} away={awayPaint} />
            ) : (
              <UntrackedReportRow
                label="Points in the Paint"
                note="No shot locations captured in this game."
              />
            )}
            {homeBench !== null && awayBench !== null ? (
              <ReportRow label="Bench Points" home={homeBench} away={awayBench} />
            ) : (
              <UntrackedReportRow
                label="Bench Points"
                note="Needs a submitted starting five for both teams."
              />
            )}
            <UntrackedReportRow
              label="Fast Break Points"
              note="Transition possessions are not flagged on a basket."
            />
            <UntrackedReportRow
              label="Second Chance Points"
              note="Requires linking a basket to a preceding offensive rebound."
            />
          </div>
        </Block>

        {/* ── Team fouls by quarter ────────────────────────────────── */}
        <Block title="Team Fouls by Quarter">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[9px] font-black uppercase tracking-widest text-zinc-500">
                  <th className="py-2 pr-2 text-left">Team</th>
                  {playedPeriods.map((p) => (
                    <th key={p.period} className="px-1.5 py-2 text-center w-11">{p.label}</th>
                  ))}
                  <th className="pl-2 py-2 text-right w-12">Tot</th>
                </tr>
              </thead>
              <tbody>
                <FoulRow
                  name={homeTeam?.short_name ?? "Home"}
                  periods={playedPeriods.map((p) => p.period)}
                  fouls={homeFouls}
                  total={countTeamEvents(live, homeTeam?.id, ["foul"])}
                />
                <FoulRow
                  name={awayTeam?.short_name ?? "Away"}
                  periods={playedPeriods.map((p) => p.period)}
                  fouls={awayFouls}
                  total={countTeamEvents(live, awayTeam?.id, ["foul"])}
                />
              </tbody>
            </table>
          </div>
          {/* FIBA's bonus threshold is 5 team fouls in a quarter. Flagging the
              cell keeps the strip useful mid-game rather than purely archival. */}
          <p className="mt-2 text-[10px] text-zinc-600">
            Highlighted quarters reached 5 team fouls (bonus).
          </p>
        </Block>
      </div>
    </section>
  );
}

// ── Shared report primitives ────────────────────────────────────────────────

export function ReportHeader({
  homeShort,
  awayShort,
  homeScore,
  awayScore,
  label = "Match Report",
}: {
  homeShort?: string;
  awayShort?: string;
  homeScore: number;
  awayScore: number;
  label?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-5 py-3">
      <span className="min-w-0 flex-1 truncate text-sm font-black uppercase tracking-wider text-white">
        {homeShort ?? "Home"}
      </span>
      <div className="shrink-0 text-center">
        <div className="text-lg font-black tabular-nums text-white">
          {homeScore} <span className="text-zinc-600">–</span> {awayScore}
        </div>
        <div className="text-[9px] font-black uppercase tracking-widest text-fenrix-volt">{label}</div>
      </div>
      <span className="min-w-0 flex-1 truncate text-right text-sm font-black uppercase tracking-wider text-white">
        {awayShort ?? "Away"}
      </span>
    </div>
  );
}

export function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <p className="fx-label-sm shrink-0">{title}</p>
        <span aria-hidden className="fx-rule-x flex-1" />
      </div>
      {children}
    </div>
  );
}

/** home · label · away report line. Leader is volt; ties stay neutral. */
export function ReportRow({
  label,
  home,
  away,
  homeSub,
  awaySub,
  lowerIsBetter = false,
}: {
  label: string;
  home: number | string;
  away: number | string;
  homeSub?: string;
  awaySub?: string;
  lowerIsBetter?: boolean;
}) {
  const hn = typeof home === "number" ? home : null;
  const an = typeof away === "number" ? away : null;
  const homeWins = hn !== null && an !== null && (lowerIsBetter ? hn < an : hn > an);
  const awayWins = hn !== null && an !== null && (lowerIsBetter ? an < hn : an > hn);

  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-white/5 py-2 last:border-0">
      <div className={`text-left text-sm font-black tabular-nums ${homeWins ? "text-fenrix-volt" : "text-zinc-200"}`}>
        {home}
        {homeSub && <span className="ml-1.5 text-[10px] font-bold text-zinc-500">{homeSub}</span>}
      </div>
      <div className="text-center text-[10px] font-black uppercase tracking-widest text-zinc-500">{label}</div>
      <div className={`text-right text-sm font-black tabular-nums ${awayWins ? "text-fenrix-volt" : "text-zinc-200"}`}>
        {awaySub && <span className="mr-1.5 text-[10px] font-bold text-zinc-500">{awaySub}</span>}
        {away}
      </div>
    </div>
  );
}

export function UntrackedReportRow({ label, note }: { label: string; note: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-white/5 py-2 last:border-0">
      <div className="text-left text-sm font-black text-zinc-700">—</div>
      <div className="text-center">
        <div className="text-[10px] font-black uppercase tracking-widest text-zinc-600">{label}</div>
        <div className="text-[9px] leading-snug text-zinc-700">{note}</div>
      </div>
      <div className="text-right text-sm font-black text-zinc-700">—</div>
    </div>
  );
}

function QuarterRow({
  name,
  cells,
  total,
  winner,
}: {
  name: string;
  cells: { value: number; won: boolean }[];
  total: number;
  winner: boolean;
}) {
  return (
    <tr className="border-b border-white/5 last:border-0">
      <td className="py-2.5 pr-2 text-left text-xs font-black uppercase tracking-wider text-white truncate">
        {name}
      </td>
      {cells.map((c, i) => (
        <td
          key={i}
          className={`px-1.5 py-2.5 text-center text-sm font-black tabular-nums ${
            c.won ? "text-fenrix-volt" : "text-zinc-300"
          }`}
        >
          {c.value}
        </td>
      ))}
      <td
        className={`pl-2 py-2.5 text-right text-base font-black tabular-nums ${
          winner ? "text-fenrix-volt" : "text-zinc-200"
        }`}
      >
        {total}
      </td>
    </tr>
  );
}

function FoulRow({
  name,
  periods,
  fouls,
  total,
}: {
  name: string;
  periods: number[];
  fouls: Record<number, number>;
  total: number;
}) {
  return (
    <tr className="border-b border-white/5 last:border-0">
      <td className="py-2.5 pr-2 text-left text-xs font-black uppercase tracking-wider text-white truncate">
        {name}
      </td>
      {periods.map((p) => {
        const n = fouls[p] ?? 0;
        const bonus = n >= 5;
        return (
          <td key={p} className="px-1.5 py-2.5 text-center">
            <span
              className={`inline-grid h-6 w-6 place-items-center rounded-md text-xs font-black tabular-nums ${
                bonus ? "bg-fenrix-crimson/15 text-fenrix-crimson" : "text-zinc-300"
              }`}
            >
              {n}
            </span>
          </td>
        );
      })}
      <td className="pl-2 py-2.5 text-right text-sm font-black tabular-nums text-zinc-200">{total}</td>
    </tr>
  );
}

function LeadTile({ label, value, caption }: { label: string; value: string; caption?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2 py-3 text-center">
      <div className="text-2xl font-black tabular-nums text-fenrix-volt leading-none">{value}</div>
      <div className="mt-1.5 text-[9px] font-black uppercase tracking-widest text-zinc-500 leading-tight">
        {label}
      </div>
      {caption && <div className="mt-0.5 text-[9px] font-bold text-zinc-600 truncate">{caption}</div>}
    </div>
  );
}
