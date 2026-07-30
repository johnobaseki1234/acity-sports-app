"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Trophy } from "lucide-react";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
import { sumRosterStats, countTeamEvents } from "@/lib/match/teamStats";
import { buildFootballPlayerLine } from "@/lib/football/matchRating";
import { ratingTone } from "@/lib/ratings/football";
import {
  buildShootout,
  goalsByPeriod,
  hasExtraTime,
  footballPeriodLabel,
  FOOTBALL_REGULATION_PERIODS,
  type ShootoutKick,
} from "@/lib/football/matchPhases";
import { ReportHeader, Block, ReportRow, UntrackedReportRow } from "./BasketballMatchSummary";

/**
 * Fenrix football match report — the summary that sits below Team Comparison.
 *
 * Extra time and the shootout render ONLY when the ledger actually holds those
 * phases (see lib/football/matchPhases for the period convention and the note
 * that the console cannot produce them yet). No placeholder shootout is drawn.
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
  onSelectPlayer?: (player: Player) => void;
};

export function FootballMatchSummary({
  match,
  sport,
  homeTeam,
  awayTeam,
  homeRoster,
  awayRoster,
  events,
  lineups = [],
  onSelectPlayer,
}: Props) {
  const live = useMemo(() => events.filter((e) => !e.voided_at), [events]);

  const h = useMemo(() => sumRosterStats(homeRoster, events, sport), [homeRoster, events, sport]);
  const a = useMemo(() => sumRosterStats(awayRoster, events, sport), [awayRoster, events, sport]);

  const halves = useMemo(
    () => goalsByPeriod(events, match.home_team_id, match.away_team_id, sport.scoring_rules),
    [events, match.home_team_id, match.away_team_id, sport.scoring_rules]
  );
  const extraTime = useMemo(() => hasExtraTime(events), [events]);
  const shootout = useMemo(
    () => buildShootout(events, match.home_team_id, match.away_team_id),
    [events, match.home_team_id, match.away_team_id]
  );

  // Ratings come straight from the existing engine — no algorithm change, this
  // only surfaces what the box score already computes for every player.
  const performers = useMemo(() => {
    const rows = [...homeRoster, ...awayRoster]
      .map((player) => ({
        player,
        teamShort:
          player.team_id === match.home_team_id ? homeTeam?.short_name : awayTeam?.short_name,
        ...buildFootballPlayerLine({ player, events, lineups, sport, match }),
      }))
      .filter((r) => r.involvement.isAppearance && r.rating.rating !== null);
    rows.sort((x, y) => (y.rating.rating ?? 0) - (x.rating.rating ?? 0));
    return rows;
  }, [homeRoster, awayRoster, events, lineups, sport, match, homeTeam, awayTeam]);

  const teamCount = (teamId: string | undefined, types: string[]) =>
    countTeamEvents(live, teamId, types);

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
        {/* ── Goals by half ────────────────────────────────────────── */}
        <Block title="Goals by Half">
          <div className="space-y-0.5">
            {halves.map((p) => (
              <ReportRow
                key={p.period}
                label={footballPeriodLabel(p.period)}
                home={p.home}
                away={p.away}
              />
            ))}
          </div>
          {extraTime && (
            <p className="mt-2 text-[10px] font-bold uppercase tracking-widest text-fenrix-volt">
              After Extra Time
            </p>
          )}
        </Block>

        {/* ── Penalty shootout ─────────────────────────────────────── */}
        {shootout && (
          <Block title="Penalty Shootout">
            <div className="rounded-xl border border-fenrix-volt/25 bg-fenrix-volt/[0.04] p-4 space-y-3">
              <ShootoutLine
                name={homeTeam?.short_name ?? "Home"}
                kicks={shootout.home}
                score={shootout.homeScore}
                won={shootout.homeScore > shootout.awayScore}
              />
              <ShootoutLine
                name={awayTeam?.short_name ?? "Away"}
                kicks={shootout.away}
                score={shootout.awayScore}
                won={shootout.awayScore > shootout.homeScore}
              />
            </div>
          </Block>
        )}

        {/* ── Match statistics ─────────────────────────────────────── */}
        <Block title="Match Statistics">
          <div className="space-y-0.5">
            <ReportRow label="Shots" home={h.shots} away={a.shots} />
            <ReportRow label="Shots on Target" home={h.shotsOnTarget} away={a.shotsOnTarget} />
            <ReportRow label="Shots Off Target" home={h.shotsOffTarget} away={a.shotsOffTarget} />
            <ReportRow label="Blocked Shots" home={h.shotsBlocked} away={a.shotsBlocked} />
            <ReportRow label="Assists" home={h.assists} away={a.assists} />
            <ReportRow label="Saves" home={h.saves} away={a.saves} />
            <ReportRow label="Tackles" home={h.tackles} away={a.tackles} />
            <ReportRow label="Interceptions" home={h.interceptions} away={a.interceptions} />
            <ReportRow label="Clearances" home={h.clearances} away={a.clearances} />
            <ReportRow
              label="Corners"
              home={teamCount(homeTeam?.id, ["corner"])}
              away={teamCount(awayTeam?.id, ["corner"])}
            />
            <ReportRow
              label="Free Kicks"
              home={teamCount(homeTeam?.id, ["free_kick"])}
              away={teamCount(awayTeam?.id, ["free_kick"])}
            />
            <ReportRow
              label="Offsides"
              home={teamCount(homeTeam?.id, ["offside"])}
              away={teamCount(awayTeam?.id, ["offside"])}
              lowerIsBetter
            />
            <ReportRow label="Yellow Cards" home={h.yellowCards} away={a.yellowCards} lowerIsBetter />
            <ReportRow label="Red Cards" home={h.redCards} away={a.redCards} lowerIsBetter />
            <UntrackedReportRow
              label="Possession"
              note="Requires continuous possession timing the ledger does not capture."
            />
          </div>
        </Block>

        {/* ── Ratings ──────────────────────────────────────────────── */}
        {performers.length > 0 && (
          <>
            <Block title="Player of the Match">
              <PlayerOfTheMatch row={performers[0]} onSelect={onSelectPlayer} />
            </Block>

            {performers.length > 1 && (
              <Block title="Top Performers">
                <div className="space-y-1.5">
                  {performers.slice(0, 3).map((r, i) => (
                    <PerformerRow key={r.player.id} rank={i + 1} row={r} onSelect={onSelectPlayer} />
                  ))}
                </div>
              </Block>
            )}

            {performers.length >= 11 && (
              <Block title="Highest Rated XI">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {performers.slice(0, 11).map((r) => (
                    <button
                      key={r.player.id}
                      onClick={onSelectPlayer ? () => onSelectPlayer(r.player) : undefined}
                      className={`rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left transition ${
                        onSelectPlayer ? "hover:bg-white/[0.07]" : "cursor-default"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black tabular-nums text-zinc-500">
                          #{r.player.jersey_number ?? "?"}
                        </span>
                        <RatingPill rating={r.rating.rating!} />
                      </div>
                      <div className="mt-0.5 truncate text-xs font-bold text-zinc-100">
                        {r.player.name}
                      </div>
                      <div className="truncate text-[9px] font-bold uppercase tracking-wider text-zinc-600">
                        {r.teamShort}
                      </div>
                    </button>
                  ))}
                </div>
              </Block>
            )}
          </>
        )}
      </div>
    </section>
  );
}

type PerformerRowData = {
  player: Player;
  teamShort?: string;
  rating: { rating: number | null; contributions: { label: string; delta: number }[] };
  involvement: { minutesPlayed: number };
};

function RatingPill({ rating }: { rating: number }) {
  const tone = ratingTone(rating);
  const skin =
    tone === "elite"
      ? "bg-fenrix-volt/15 text-fenrix-volt border-fenrix-volt/30"
      : tone === "good"
        ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
        : tone === "average"
          ? "bg-white/[0.06] text-zinc-300 border-white/10"
          : "bg-fenrix-crimson/10 text-fenrix-crimson border-fenrix-crimson/30";
  return (
    <span className={`inline-flex items-center rounded-lg border px-1.5 py-0.5 text-[11px] font-black tabular-nums ${skin}`}>
      {rating.toFixed(1)}
    </span>
  );
}

function PlayerOfTheMatch({
  row,
  onSelect,
}: {
  row: PerformerRowData;
  onSelect?: (p: Player) => void;
}) {
  // The two biggest positive contributions, so the award is self-explaining.
  const highlights = row.rating.contributions
    .filter((c) => c.delta > 0)
    .sort((x, y) => y.delta - x.delta)
    .slice(0, 3);

  return (
    <button
      onClick={onSelect ? () => onSelect(row.player) : undefined}
      className={`w-full rounded-xl border border-fenrix-volt/25 bg-fenrix-volt/[0.04] p-4 text-left transition ${
        onSelect ? "hover:bg-fenrix-volt/[0.08]" : "cursor-default"
      }`}
    >
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fenrix-volt/15 text-fenrix-volt">
          <Trophy className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-black text-white">{row.player.name}</div>
          <div className="truncate text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            #{row.player.jersey_number ?? "?"} · {row.teamShort} · {row.involvement.minutesPlayed}&apos;
          </div>
        </div>
        <RatingPill rating={row.rating.rating!} />
      </div>
      {highlights.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {highlights.map((c) => (
            <span
              key={c.label}
              className="rounded-md bg-white/5 px-2 py-0.5 text-[10px] font-bold text-zinc-400"
            >
              {c.label}
            </span>
          ))}
        </div>
      )}
    </button>
  );
}

function PerformerRow({
  rank,
  row,
  onSelect,
}: {
  rank: number;
  row: PerformerRowData;
  onSelect?: (p: Player) => void;
}) {
  return (
    <button
      onClick={onSelect ? () => onSelect(row.player) : undefined}
      className={`flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left transition ${
        onSelect ? "hover:bg-white/[0.07]" : "cursor-default"
      }`}
    >
      <span className="w-4 shrink-0 text-center text-xs font-black tabular-nums text-zinc-600">
        {rank}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold text-zinc-100">{row.player.name}</div>
        <div className="truncate text-[10px] font-bold uppercase tracking-wider text-zinc-600">
          #{row.player.jersey_number ?? "?"} · {row.teamShort}
        </div>
      </div>
      <RatingPill rating={row.rating.rating!} />
    </button>
  );
}

/**
 * One team's shootout row: filled volt dot = scored, hollow ring = missed.
 * Reads left to right in kick order, the way a broadcast graphic does.
 */
function ShootoutLine({
  name,
  kicks,
  score,
  won,
}: {
  name: string;
  kicks: ShootoutKick[];
  score: number;
  won: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`w-12 shrink-0 truncate text-xs font-black uppercase tracking-wider ${
          won ? "text-fenrix-volt" : "text-zinc-300"
        }`}
      >
        {name}
      </span>
      <div className="flex flex-1 flex-wrap items-center gap-1.5">
        {kicks.map((k) => (
          <span
            key={k.id}
            title={`${k.playerName ?? "Unknown"} — ${k.scored ? "scored" : "missed"}`}
            aria-label={`${k.playerName ?? "Unknown"} ${k.scored ? "scored" : "missed"}`}
            className={`h-3.5 w-3.5 rounded-full border-2 ${
              k.scored ? "border-fenrix-volt bg-fenrix-volt" : "border-zinc-600 bg-transparent"
            }`}
          />
        ))}
      </div>
      <span
        className={`shrink-0 text-lg font-black tabular-nums ${won ? "text-fenrix-volt" : "text-zinc-300"}`}
      >
        {score}
      </span>
    </div>
  );
}

export { FOOTBALL_REGULATION_PERIODS };
