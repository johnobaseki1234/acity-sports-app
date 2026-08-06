"use client";

import { useMemo } from "react";
import { Trophy } from "lucide-react";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
import { buildFootballPlayerLine } from "@/lib/football/matchRating";
import { ratingTone } from "@/lib/ratings/football";
import {
  buildShootout,
  goalsByPeriod,
  hasExtraTime,
  footballPeriodLabel,
  type ShootoutKick,
} from "@/lib/football/matchPhases";
import { computeMomentum, hasMomentum } from "@/lib/match/momentum";
import { MomentumFlow } from "./MomentumFlow";
import { ComparisonShell, Block, ReportRow } from "./StatComparison";

/**
 * Fenrix football match report — the summary below the Team Comparison.
 *
 * Scope is deliberately narrow: the full statistical line (shots, tackles,
 * cards, set pieces) lives ONCE, in the comparison above. This panel carries
 * only what a head-to-head bar cannot express — how the goals were spread
 * across the match, the shootout if there was one, and the rating engine's
 * verdict on who played well.
 *
 * Extra time and the shootout render only when the ledger actually holds those
 * periods (see lib/football/matchPhases). No placeholder shootout is drawn.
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

type PerformerRow = {
  player: Player;
  teamShort?: string;
  side: "home" | "away";
  rating: { rating: number | null; contributions: { label: string; delta: number }[] };
  involvement: { minutesPlayed: number };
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

  const halves = useMemo(
    () => goalsByPeriod(events, match.home_team_id, match.away_team_id, sport.scoring_rules),
    [events, match.home_team_id, match.away_team_id, sport.scoring_rules]
  );
  const extraTime = useMemo(() => hasExtraTime(events), [events]);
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
  const shootout = useMemo(
    () => buildShootout(events, match.home_team_id, match.away_team_id),
    [events, match.home_team_id, match.away_team_id]
  );

  // Ratings come straight from the existing engine — no algorithm change; this
  // only surfaces what the box score already computes for every player.
  const performers = useMemo<PerformerRow[]>(() => {
    const rows = [...homeRoster, ...awayRoster]
      .map((player) => {
        const isHome = player.team_id === match.home_team_id;
        return {
          player,
          side: (isHome ? "home" : "away") as "home" | "away",
          teamShort: isHome ? homeTeam?.short_name : awayTeam?.short_name,
          ...buildFootballPlayerLine({ player, events, lineups, sport, match }),
        };
      })
      .filter((r) => r.involvement.isAppearance && r.rating.rating !== null);
    rows.sort((x, y) => (y.rating.rating ?? 0) - (x.rating.rating ?? 0));
    return rows;
  }, [homeRoster, awayRoster, events, lineups, sport, match, homeTeam, awayTeam]);

  if (live.length === 0) return null;

  return (
    <ComparisonShell
      homeShort={homeTeam?.short_name}
      awayShort={awayTeam?.short_name}
      title="Match Report"
    >
      <div className="flex w-full flex-col gap-y-6 md:gap-y-8">
        {/* ── Goals by half ────────────────────────────────────────── */}
        <Block title="Goals by Half">
          <div className="flex w-full flex-col">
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
            <p className="text-[10px] font-bold uppercase tracking-wider text-fenrix-volt">
              After Extra Time
            </p>
          )}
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

        {/* ── Penalty shootout ─────────────────────────────────────── */}
        {shootout && (
          <Block title="Penalty Shootout">
            <div className="flex w-full flex-col gap-y-3 rounded-xl border border-[color:var(--fenrix-line)] bg-white/[0.03] p-4">
              <ShootoutLine
                name={homeTeam?.short_name ?? "Home"}
                side="home"
                kicks={shootout.home}
                score={shootout.homeScore}
                won={shootout.homeScore > shootout.awayScore}
              />
              <ShootoutLine
                name={awayTeam?.short_name ?? "Away"}
                side="away"
                kicks={shootout.away}
                score={shootout.awayScore}
                won={shootout.awayScore > shootout.homeScore}
              />
            </div>
          </Block>
        )}

        {/* ── Ratings ──────────────────────────────────────────────── */}
        {performers.length > 0 && (
          <Block title="Player of the Match">
            <PlayerOfTheMatch row={performers[0]} onSelect={onSelectPlayer} />
          </Block>
        )}

        {/* The rated XI doubles as the leaderboard — a separate "Top
            Performers" list repeated its first three rows verbatim. */}
        {performers.length > 1 && (
          <Block title="Highest Rated XI">
            <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3">
              {performers.slice(0, 11).map((r, i) => (
                <PlayerTile key={r.player.id} row={r} rank={i + 1} onSelect={onSelectPlayer} />
              ))}
            </div>
          </Block>
        )}
      </div>
    </ComparisonShell>
  );
}

function RatingPill({ rating }: { rating: number }) {
  const tone = ratingTone(rating);
  const skin =
    tone === "elite"
      ? "bg-fenrix-volt/15 text-fenrix-volt border-fenrix-volt/30"
      : tone === "good"
        ? "bg-fenrix-volt/[0.08] text-fenrix-volt/90 border-fenrix-volt/20"
        : tone === "average"
          ? "bg-white/[0.06] text-zinc-300 border-[color:var(--fenrix-line)]"
          : "bg-fenrix-crimson/10 text-fenrix-crimson border-fenrix-crimson/30";
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-lg border px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${skin}`}
    >
      {rating.toFixed(1)}
    </span>
  );
}

/** Metadata run using the token dot element — never a "·" text glyph. */
function MetaRun({ parts, accent }: { parts: (string | number)[]; accent: string }) {
  return (
    <span className="flex min-w-0 items-center gap-x-1.5 text-[10px] font-bold uppercase tracking-wider">
      {parts.map((part, i) => (
        <span key={i} className="flex min-w-0 items-center gap-x-1.5">
          {i > 0 && <span aria-hidden className="fx-dot" />}
          <span className={`truncate ${i === 1 ? accent : "text-zinc-600"}`}>{part}</span>
        </span>
      ))}
    </span>
  );
}

function PlayerOfTheMatch({
  row,
  onSelect,
}: {
  row: PerformerRow;
  onSelect?: (p: Player) => void;
}) {
  // The strongest positive contributions, so the award is self-explaining.
  const highlights = row.rating.contributions
    .filter((c) => c.delta > 0)
    .sort((x, y) => y.delta - x.delta)
    .slice(0, 3);

  const accent = row.side === "home" ? "text-fenrix-volt" : "text-[color:var(--fenrix-cyan)]";

  return (
    <button
      type="button"
      onClick={onSelect ? () => onSelect(row.player) : undefined}
      disabled={!onSelect}
      className="fx-tap flex w-full flex-col gap-y-3 rounded-2xl border border-fenrix-volt/25 bg-fenrix-volt/[0.05] p-4 text-left hover:brightness-110 disabled:cursor-default disabled:opacity-100"
    >
      <div className="flex w-full items-center gap-x-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fenrix-volt/15 text-fenrix-volt">
          <Trophy className="h-5 w-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-y-0.5">
          <span className="truncate text-base font-bold text-white">{row.player.name}</span>
          <MetaRun
            parts={[`#${row.player.jersey_number ?? "?"}`, row.teamShort ?? "", `${row.involvement.minutesPlayed}'`]}
            accent={accent}
          />
        </div>
        <RatingPill rating={row.rating.rating!} />
      </div>
      {highlights.length > 0 && (
        <div className="flex w-full flex-wrap gap-1.5">
          {highlights.map((c) => (
            <span
              key={c.label}
              className="rounded-lg bg-white/5 px-2 py-0.5 text-[10px] font-bold text-zinc-400"
            >
              {c.label}
            </span>
          ))}
        </div>
      )}
    </button>
  );
}

function PlayerTile({
  row,
  rank,
  onSelect,
}: {
  row: PerformerRow;
  rank: number;
  onSelect?: (p: Player) => void;
}) {
  const accent = row.side === "home" ? "text-fenrix-volt" : "text-[color:var(--fenrix-cyan)]";
  return (
    <button
      type="button"
      onClick={onSelect ? () => onSelect(row.player) : undefined}
      disabled={!onSelect}
      className="fx-tap flex w-full flex-col gap-y-0.5 rounded-xl border border-[color:var(--fenrix-line)] bg-white/[0.03] px-2.5 py-2 text-left hover:brightness-110 disabled:cursor-default disabled:opacity-100"
    >
      <div className="flex w-full items-center justify-between gap-x-2">
        <span className="text-[11px] font-bold tabular-nums text-zinc-600">{rank}</span>
        <RatingPill rating={row.rating.rating!} />
      </div>
      <span className="w-full truncate text-xs font-bold text-zinc-100">{row.player.name}</span>
      <span className={`w-full truncate text-[10px] font-bold uppercase tracking-wider ${accent}`}>
        #{row.player.jersey_number ?? "?"} {row.teamShort}
      </span>
    </button>
  );
}

/**
 * One team's shootout row: filled dot = scored, hollow ring = missed.
 * Reads left to right in kick order, the way a broadcast graphic does.
 */
function ShootoutLine({
  name,
  side,
  kicks,
  score,
  won,
}: {
  name: string;
  side: "home" | "away";
  kicks: ShootoutKick[];
  score: number;
  won: boolean;
}) {
  const accent = side === "home" ? "text-fenrix-volt" : "text-[color:var(--fenrix-cyan)]";
  const dot = side === "home" ? "border-fenrix-volt bg-fenrix-volt" : "border-[color:var(--fenrix-cyan)] bg-[color:var(--fenrix-cyan)]";
  return (
    <div className="flex w-full items-center gap-x-3">
      <span
        className={`w-12 shrink-0 truncate text-xs font-bold uppercase tracking-wider ${
          won ? accent : "text-zinc-300"
        }`}
      >
        {name}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {kicks.map((k) => (
          <span
            key={k.id}
            title={`${k.playerName ?? "Unknown"} — ${k.scored ? "scored" : "missed"}`}
            aria-label={`${k.playerName ?? "Unknown"} ${k.scored ? "scored" : "missed"}`}
            className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
              k.scored ? dot : "border-zinc-600 bg-transparent"
            }`}
          />
        ))}
      </div>
      <span className={`shrink-0 text-lg font-bold tabular-nums ${won ? accent : "text-zinc-300"}`}>
        {score}
      </span>
    </div>
  );
}
