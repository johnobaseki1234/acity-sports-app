"use client";

import { useMemo } from "react";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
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

export function FootballMatchSummary({
  match,
  sport,
  homeTeam,
  awayTeam,
  events,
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

        {/* Player-of-the-match and the rated XI intentionally live only in the
            box score now — the Match Center no longer repeats them. */}
      </div>
    </ComparisonShell>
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
