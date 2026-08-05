"use client";

import { useMemo } from "react";
import Link from "next/link";
import { RemoteImage } from "@/components/ui/RemoteImage";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
import {
  computeSingleGameStats,
  totalRebounds,
  pct,
  type SingleGameStats,
} from "@/lib/utils/singleGameStats";
import { buildFootballPlayerLine, type FootballPlayerLine } from "@/lib/football/matchRating";
import { ratingTone } from "@/lib/ratings/football";
import {
  computeVolleyballPlayerStats,
  fmtHittingPct,
  type VolleyballPlayerStats,
} from "@/lib/volleyball/stats";

type Props = {
  homeTeam?: Team;
  awayTeam?: Team;
  homeRoster: Player[];
  awayRoster: Player[];
  events: MatchEvent[];
  sport: Sport;
  /** Submitted lineups — drive football minutes, appearances and ratings. */
  lineups?: MatchLineup[];
  /** Needed for football clean-sheet / goals-conceded rating inputs. */
  match?: Match;
  /** Enables "back to Box Score" routing when a player name is clicked. */
  matchId?: string;
  /** Row tap → live telemetry bottom sheet (14-zone shot map, game stat line). */
  onSelectPlayer?: (player: Player) => void;
};

type Row = { player: Player; stats: SingleGameStats };
type FootballRow = { player: Player } & FootballPlayerLine;
type VolleyballRow = { player: Player; stats: VolleyballPlayerStats };

/** Shared tap/keyboard-activation props for a stat-line `<tr>` that opens the
 *  live telemetry sheet — a `<tr>` has no native interactive semantics, so
 *  without these a keyboard or screen-reader user can't open it at all. */
function rowInteractionProps(onSelectPlayer: ((player: Player) => void) | undefined, player: Player) {
  if (!onSelectPlayer) return {};
  return {
    role: "button" as const,
    tabIndex: 0,
    "aria-label": `View ${player.name}'s stat line`,
    onClick: () => onSelectPlayer(player),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelectPlayer(player);
      }
    },
  };
}

export function BoxScore({
  homeTeam,
  awayTeam,
  homeRoster,
  awayRoster,
  events,
  sport,
  lineups = [],
  match,
  matchId,
  onSelectPlayer,
}: Props) {
  const isBasketball = sport.slug === "basketball";
  const isFootball = sport.slug === "football";
  const isVolleyball = sport.slug === "volleyball";

  const buildRows = (roster: Player[]): Row[] =>
    roster
      .map((player) => ({ player, stats: computeSingleGameStats(player.id, events, sport) }))
      .sort(
        (a, b) =>
          b.stats.score - a.stats.score ||
          b.stats.assists - a.stats.assists ||
          a.player.jersey_number - b.player.jersey_number
      );

  const homeRows = useMemo(() => buildRows(homeRoster), [homeRoster, events, sport]);
  const awayRows = useMemo(() => buildRows(awayRoster), [awayRoster, events, sport]);

  // Football rows carry derived minutes/appearance/rating alongside the stat
  // line. Players who never took the field sort last, below anyone who played.
  const buildFootballRows = (roster: Player[]): FootballRow[] =>
    roster
      .map((player) => ({
        player,
        ...buildFootballPlayerLine({ player, events, lineups, sport, match }),
      }))
      .sort(
        (a, b) =>
          Number(b.involvement.isAppearance) - Number(a.involvement.isAppearance) ||
          b.stats.score - a.stats.score ||
          b.stats.assists - a.stats.assists ||
          (b.rating.rating ?? 0) - (a.rating.rating ?? 0) ||
          a.player.jersey_number - b.player.jersey_number
      );

  const homeFootballRows = useMemo(
    () => (isFootball ? buildFootballRows(homeRoster) : []),
    [isFootball, homeRoster, events, sport, lineups, match]
  );
  const awayFootballRows = useMemo(
    () => (isFootball ? buildFootballRows(awayRoster) : []),
    [isFootball, awayRoster, events, sport, lineups, match]
  );

  // Volleyball reads a completely different stat line from the same ledger —
  // kills, aces, blocks, digs and the terminal-action efficiency figures the
  // dedicated console records. Rows sort by rally-winning points.
  const buildVolleyballRows = (roster: Player[]): VolleyballRow[] =>
    roster
      .map((player) => ({ player, stats: computeVolleyballPlayerStats(player.id, events) }))
      .sort(
        (a, b) =>
          b.stats.points - a.stats.points ||
          b.stats.digs - a.stats.digs ||
          a.player.jersey_number - b.player.jersey_number
      );

  const homeVolleyballRows = useMemo(
    () => (sport.slug === "volleyball" ? buildVolleyballRows(homeRoster) : []),
    [sport.slug, homeRoster, events]
  );
  const awayVolleyballRows = useMemo(
    () => (sport.slug === "volleyball" ? buildVolleyballRows(awayRoster) : []),
    [sport.slug, awayRoster, events]
  );

  if (isVolleyball) {
    return (
      <div className="space-y-4">
        <VolleyballTeamGrid teamName={homeTeam?.name ?? "Home"} teamSlug={homeTeam?.slug} rows={homeVolleyballRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
        <VolleyballTeamGrid teamName={awayTeam?.name ?? "Away"} teamSlug={awayTeam?.slug} rows={awayVolleyballRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
      </div>
    );
  }

  if (isBasketball) {
    return (
      <div className="space-y-4">
        <NcaaTeamGrid teamName={homeTeam?.name ?? "Home"} teamSlug={homeTeam?.slug} rows={homeRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
        <NcaaTeamGrid teamName={awayTeam?.name ?? "Away"} teamSlug={awayTeam?.slug} rows={awayRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
      </div>
    );
  }

  if (isFootball) {
    return (
      <div className="space-y-4">
        <FootballTeamGrid teamName={homeTeam?.name ?? "Home"} teamSlug={homeTeam?.slug} rows={homeFootballRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
        <FootballTeamGrid teamName={awayTeam?.name ?? "Away"} teamSlug={awayTeam?.slug} rows={awayFootballRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <TeamGrid teamName={homeTeam?.name ?? "Home"} teamSlug={homeTeam?.slug} rows={homeRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
      <TeamGrid teamName={awayTeam?.name ?? "Away"} teamSlug={awayTeam?.slug} rows={awayRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
    </div>
  );
}

/** Box-score team heading — links to the team roster hub when a slug is present. */
function TeamHeading({ name, slug }: { name: string; slug?: string }) {
  if (!slug) return <h3 className="text-sm font-black text-zinc-200 px-4 pt-4 pb-2">{name}</h3>;
  return (
    <Link href={`/team/${slug}`} className="group/th block px-4 pt-4 pb-2">
      <h3 className="text-sm font-black text-zinc-200 group-hover/th:text-fenrix-volt transition-colors inline-flex items-center gap-1">
        {name}
      </h3>
    </Link>
  );
}

/** Player name cell that routes to the player's profile hub, remembering the box score to return to. */
function PlayerNameCell({ player, matchId }: { player: Player; matchId?: string }) {
  const href = matchId ? `/player/${player.id}?fromMatch=${matchId}` : `/player/${player.id}`;
  return (
    <Link
      href={href}
      onClick={(e) => e.stopPropagation()}
      className="group/pl flex items-center gap-2 text-left w-full transition-all active:scale-[0.98] hover:opacity-100 opacity-95"
    >
      {player.photo_url ? (
        <div className="relative h-6 w-6 shrink-0 rounded-md overflow-hidden bg-zinc-800 border border-white/10">
          <RemoteImage src={player.photo_url} alt="" className="object-cover" sizes="24px" />
        </div>
      ) : (
        <span className="grid place-items-center h-6 w-6 shrink-0 rounded-md bg-white/10 text-[10px] font-bold tabular-nums text-zinc-300">
          {player.jersey_number}
        </span>
      )}
      <span className="font-semibold text-zinc-100 truncate group-hover/pl:text-fenrix-volt transition-colors">
        {player.name}
      </span>
    </Link>
  );
}

/** NCAA-style efficiency sheet: FG/FGA, 3PT/3PTA, FT/FTA, AST/STL/BLK/TO/PF. */
function NcaaTeamGrid({
  teamName,
  teamSlug,
  rows,
  matchId,
  onSelectPlayer,
}: {
  teamName: string;
  teamSlug?: string;
  rows: Row[];
  matchId?: string;
  onSelectPlayer?: (player: Player) => void;
}) {
  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      <TeamHeading name={teamName} slug={teamSlug} />
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[560px]">
          <thead>
            <tr className="text-[9px] font-black uppercase tracking-wider text-zinc-300 border-b border-white/10">
              <th className="text-left font-black pl-4 pr-2 py-2 sticky left-0 z-10 bg-zinc-900">Player</th>
              <th className="text-right font-black px-1.5 py-2 w-10">PTS</th>
              <th className="text-right font-black px-1.5 py-2 w-14">FG</th>
              <th className="text-right font-black px-1.5 py-2 w-10">FG%</th>
              <th className="text-right font-black px-1.5 py-2 w-14">3PT</th>
              <th className="text-right font-black px-1.5 py-2 w-10">3P%</th>
              <th className="text-right font-black px-1.5 py-2 w-14">FT</th>
              <th className="text-right font-black px-1.5 py-2 w-10">FT%</th>
              <th className="text-right font-black px-1.5 py-2 w-10">AST</th>
              <th className="text-right font-black px-1.5 py-2 w-10">STL</th>
              <th className="text-right font-black px-1.5 py-2 w-10">BLK</th>
              <th className="text-right font-black px-1.5 py-2 w-10">TO</th>
              <th className="text-right font-black pl-1.5 pr-4 py-2 w-10">PF</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ player, stats }) => {
              const fgPct = pct(stats.fgMade, stats.fgAttempted);
              const threePct = pct(stats.threeMade, stats.threeAttempted);
              const ftPct = pct(stats.ftMade, stats.ftAttempted);
              return (
                <tr
                  key={player.id}
                  {...rowInteractionProps(onSelectPlayer, player)}
                  className={`border-b border-white/5 last:border-0 hover:bg-white/[0.04] transition-colors ${onSelectPlayer ? "cursor-pointer" : ""}`}
                >
                  <td className="pl-4 pr-2 py-2 sticky left-0 z-10 bg-zinc-900">
                    <PlayerNameCell player={player} matchId={matchId} />
                  </td>
                  <td className={`text-right px-1.5 py-2 tabular-nums font-black ${stats.score > 0 ? "text-fenrix-volt" : "text-zinc-300"}`}>
                    {stats.score}
                  </td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">
                    {stats.fgMade}-{stats.fgAttempted}
                  </td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{fgPct}</td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">
                    {stats.threeMade}-{stats.threeAttempted}
                  </td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{threePct}</td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">
                    {stats.ftMade}-{stats.ftAttempted}
                  </td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{ftPct}</td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{stats.assists}</td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{stats.steals}</td>
                  <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{stats.blocks}</td>
                  <td className={`text-right px-1.5 py-2 tabular-nums font-semibold ${stats.turnovers > 0 ? "text-fenrix-crimson" : "text-zinc-300"}`}>
                    {stats.turnovers}
                  </td>
                  <td className={`text-right pl-1.5 pr-4 py-2 tabular-nums font-bold ${stats.fouls > 0 ? "text-fenrix-crimson" : "text-zinc-300"}`}>
                    {stats.fouls}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-4 pb-3 pt-1 text-[9px] font-semibold text-zinc-300">
        Totals: {rows.reduce((s, r) => s + totalRebounds(r.stats), 0)} REB combined this game
      </p>
    </div>
  );
}

const RATING_TONE: Record<ReturnType<typeof ratingTone>, string> = {
  elite: "bg-fenrix-volt/15 text-fenrix-volt border-fenrix-volt/30",
  good: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  average: "bg-white/[0.06] text-zinc-300 border-white/10",
  poor: "bg-fenrix-crimson/10 text-fenrix-crimson border-fenrix-crimson/30",
};

/** Match rating pill. "—" whenever the player never took the field, so an
 *  unused substitute is never given a misleading number. */
function RatingBadge({ rating }: { rating: number | null }) {
  if (rating === null) return <span className="text-zinc-500">—</span>;
  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg border px-1.5 py-0.5 text-[11px] font-black tabular-nums ${RATING_TONE[ratingTone(rating)]}`}
    >
      {rating.toFixed(1)}
    </span>
  );
}

/** ACFL match box score: MIN, G, A, S/SOT, TK, INT, SV, RATING. */
function FootballTeamGrid({
  teamName,
  teamSlug,
  rows,
  matchId,
  onSelectPlayer,
}: {
  teamName: string;
  teamSlug?: string;
  rows: FootballRow[];
  matchId?: string;
  onSelectPlayer?: (player: Player) => void;
}) {
  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      <TeamHeading name={teamName} slug={teamSlug} />
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[580px]">
          <thead>
            <tr className="text-[9px] font-black uppercase tracking-wider text-zinc-300 border-b border-white/10">
              <th className="text-left font-black pl-4 pr-2 py-2 sticky left-0 z-10 bg-zinc-900">Player</th>
              <th className="text-right font-black px-1.5 py-2 w-12">MIN</th>
              <th className="text-right font-black px-1.5 py-2 w-10">G</th>
              <th className="text-right font-black px-1.5 py-2 w-10">A</th>
              <th className="text-right font-black px-1.5 py-2 w-14">S/SOT</th>
              <th className="text-right font-black px-1.5 py-2 w-10">TK</th>
              <th className="text-right font-black px-1.5 py-2 w-10">INT</th>
              <th className="text-right font-black px-1.5 py-2 w-10">SV</th>
              <th className="text-right font-black pl-1.5 pr-4 py-2 w-14">Rating</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ player, stats, involvement, rating }) => (
              <tr
                key={player.id}
                {...rowInteractionProps(onSelectPlayer, player)}
                className={`border-b border-white/5 last:border-0 hover:bg-white/[0.04] transition-colors ${onSelectPlayer ? "cursor-pointer" : ""} ${involvement.isAppearance ? "" : "opacity-55"}`}
              >
                <td className="pl-4 pr-2 py-2 sticky left-0 z-10 bg-zinc-900">
                  <PlayerNameCell player={player} matchId={matchId} />
                </td>
                <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">
                  {involvement.isAppearance
                    ? `${involvement.minutesEstimated ? "~" : ""}${involvement.minutesPlayed}'`
                    : "—"}
                </td>
                <td className={`text-right px-1.5 py-2 tabular-nums font-black ${stats.score > 0 ? "text-fenrix-volt" : "text-zinc-300"}`}>
                  {stats.score}
                </td>
                <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{stats.assists}</td>
                <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">
                  {stats.shots}/{stats.shotsOnTarget}
                </td>
                <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{stats.tackles}</td>
                <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{stats.interceptions}</td>
                <td className="text-right px-1.5 py-2 tabular-nums text-zinc-300">{stats.saves}</td>
                <td className="text-right pl-1.5 pr-4 py-2">
                  <RatingBadge rating={rating.rating} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TeamGrid({
  teamName,
  teamSlug,
  rows,
  matchId,
  onSelectPlayer,
}: {
  teamName: string;
  teamSlug?: string;
  rows: Row[];
  matchId?: string;
  onSelectPlayer?: (player: Player) => void;
}) {
  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      <TeamHeading name={teamName} slug={teamSlug} />
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[10px] font-black uppercase tracking-wider text-zinc-300 border-b border-white/10">
            <th className="text-left font-black pl-4 pr-2 py-2">Player</th>
            <th className="text-right font-black px-2 py-2 w-12">PTS</th>
            <th className="text-right font-black px-2 py-2 w-12">AST</th>
            <th className="text-right font-black px-2 py-2 w-12">BLK</th>
            <th className="text-right font-black pl-2 pr-4 py-2 w-12">FLS</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ player, stats }) => (
            <tr
              key={player.id}
              {...rowInteractionProps(onSelectPlayer, player)}
              className={`border-b border-white/5 last:border-0 hover:bg-white/[0.04] transition-colors ${onSelectPlayer ? "cursor-pointer" : ""}`}
            >
              <td className="pl-4 pr-2 py-2">
                <PlayerNameCell player={player} matchId={matchId} />
              </td>
              <td className={`text-right px-2 py-2 tabular-nums font-bold ${stats.score > 0 ? "text-fenrix-volt" : "text-zinc-300"}`}>
                {stats.score}
              </td>
              <td className={`text-right px-2 py-2 tabular-nums font-semibold ${stats.assists > 0 ? "text-zinc-100" : "text-zinc-300"}`}>
                {stats.assists}
              </td>
              <td className={`text-right px-2 py-2 tabular-nums font-semibold ${stats.blocks > 0 ? "text-zinc-100" : "text-zinc-300"}`}>
                {stats.blocks}
              </td>
              <td className={`text-right pl-2 pr-4 py-2 tabular-nums font-bold ${stats.fouls > 0 ? "text-fenrix-crimson" : "text-zinc-300"}`}>
                {stats.fouls}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Volleyball box score. The generic grid showed PTS/AST/BLK/FLS, which for
 * volleyball meant kills, aces and blocks collapsed into a single "points"
 * column and a fouls column that is always zero. This surfaces the line the
 * dedicated console actually records.
 *
 * HIT% is the terminal-action hitting percentage — (kills − attack errors)
 * over (kills + attack errors) — labelled as such because Fenrix logs
 * rally-ending touches, not every attack attempt.
 */
function VolleyballTeamGrid({
  teamName,
  teamSlug,
  rows,
  matchId,
  onSelectPlayer,
}: {
  teamName: string;
  teamSlug?: string;
  rows: VolleyballRow[];
  matchId?: string;
  onSelectPlayer?: (player: Player) => void;
}) {
  if (rows.length === 0) return null;

  // A squad member who never produced a terminal touch adds a row of zeroes
  // and nothing else — keep them out unless nobody registered at all.
  const active = rows.filter(
    (r) =>
      r.stats.points > 0 ||
      r.stats.digs > 0 ||
      r.stats.assists > 0 ||
      r.stats.blockAssists > 0 ||
      r.stats.attackErrors > 0 ||
      r.stats.serviceErrors > 0 ||
      r.stats.receptionErrors > 0 ||
      r.stats.otherErrors > 0
  );
  const shown = active.length > 0 ? active : rows;

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      <TeamHeading name={teamName} slug={teamSlug} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-[10px] font-black uppercase tracking-wider text-zinc-300 border-b border-white/10">
              <th className="text-left font-black pl-4 pr-2 py-2">Player</th>
              <th className="text-right font-black px-2 py-2 w-12" title="Points (kills + aces + blocks)">PTS</th>
              <th className="text-right font-black px-2 py-2 w-12" title="Kills">K</th>
              <th className="text-right font-black px-2 py-2 w-12" title="Aces">ACE</th>
              <th className="text-right font-black px-2 py-2 w-12" title="Blocks">BLK</th>
              <th className="text-right font-black px-2 py-2 w-12" title="Digs">DIG</th>
              <th className="text-right font-black px-2 py-2 w-12" title="Set assists">AST</th>
              <th className="text-right font-black px-2 py-2 w-12" title="Total errors">ERR</th>
              <th className="text-right font-black pl-2 pr-4 py-2 w-14" title="Terminal-action hitting percentage">HIT%</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ player, stats }) => {
              const errors =
                stats.attackErrors + stats.serviceErrors + stats.receptionErrors + stats.otherErrors;
              return (
                <tr
                  key={player.id}
                  {...rowInteractionProps(onSelectPlayer, player)}
                  className={`border-b border-white/5 last:border-0 hover:bg-white/[0.04] transition-colors ${onSelectPlayer ? "cursor-pointer" : ""}`}
                >
                  <td className="pl-4 pr-2 py-2">
                    <PlayerNameCell player={player} matchId={matchId} />
                  </td>
                  <td className={`text-right px-2 py-2 tabular-nums font-bold ${stats.points > 0 ? "text-fenrix-volt" : "text-zinc-300"}`}>
                    {stats.points}
                  </td>
                  <td className="text-right px-2 py-2 tabular-nums font-semibold text-zinc-300">{stats.kills}</td>
                  <td className="text-right px-2 py-2 tabular-nums font-semibold text-zinc-300">{stats.aces}</td>
                  <td className="text-right px-2 py-2 tabular-nums font-semibold text-zinc-300">{stats.blocks}</td>
                  <td className="text-right px-2 py-2 tabular-nums font-semibold text-zinc-300">{stats.digs}</td>
                  <td className="text-right px-2 py-2 tabular-nums font-semibold text-zinc-300">{stats.assists}</td>
                  <td className={`text-right px-2 py-2 tabular-nums font-semibold ${errors > 0 ? "text-fenrix-crimson" : "text-zinc-300"}`}>
                    {errors}
                  </td>
                  <td className="text-right pl-2 pr-4 py-2 tabular-nums font-bold text-zinc-200">
                    {fmtHittingPct(stats.hittingPct)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
