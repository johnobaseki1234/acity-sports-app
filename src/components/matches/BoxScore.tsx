"use client";

import { formatTime } from "@/lib/basketball/playingTime";
import { usePlayingTime } from "@/lib/basketball/usePlayingTime";
import { useMemo, type CSSProperties } from "react";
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

const MOBILE_PLAYER_NAME_MAX = 13;

function compactPlayerName(name: string): string {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length <= MOBILE_PLAYER_NAME_MAX) return clean;

  const parts = clean.split(" ");
  if (parts.length >= 2) {
    const last = parts[parts.length - 1];
    const initial = parts[0]?.[0];
    const abbreviated = initial ? `${initial}. ${last}` : last;
    if (abbreviated.length <= MOBILE_PLAYER_NAME_MAX + 2) return abbreviated;
  }

  return clean.slice(0, MOBILE_PLAYER_NAME_MAX - 1).trimEnd() + "…";
}

function playerColumnStyle(players: Player[]): CSSProperties {
  const longest = Math.max(
    6,
    ...players.map((player) => compactPlayerName(player.name).length)
  );
  return {
    "--player-name-ch": `${Math.min(13, Math.max(7, longest))}ch`,
  } as CSSProperties;
}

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
  const time = usePlayingTime(isBasketball ? match : undefined, events);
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
        <NcaaTeamGrid totals={time?.totals} finished={match?.status === "finished"} teamName={homeTeam?.name ?? "Home"} teamSlug={homeTeam?.slug} rows={homeRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
        <NcaaTeamGrid totals={time?.totals} finished={match?.status === "finished"} teamName={awayTeam?.name ?? "Away"} teamSlug={awayTeam?.slug} rows={awayRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
      </div>
    );
  }

  if (isFootball) {
    return (
      <div className="space-y-4">
        <FootballTeamGrid teamName={homeTeam?.name ?? "Home"} teamSlug={homeTeam?.slug} rows={homeFootballRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
        <FootballTeamGrid teamName={awayTeam?.name ?? "Away"} teamSlug={awayTeam?.slug} rows={awayFootballRows} matchId={matchId} onSelectPlayer={onSelectPlayer} />
        <p className="px-4 text-xs text-zinc-400">
          Goals and shots include extra time and exclude penalty shootouts.
        </p>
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
  const mobileName = compactPlayerName(player.name);
  return (
    <Link
      href={href}
      onClick={(e) => e.stopPropagation()}
      title={player.name}
      className="group/pl flex w-[calc(var(--player-name-ch)+1.5rem)] items-center gap-1.5 text-left transition-all active:scale-[0.98] hover:opacity-100 opacity-95 sm:w-full sm:gap-2"
    >
      {player.photo_url ? (
        <div className="relative h-5 w-5 shrink-0 rounded-md overflow-hidden bg-zinc-800 border border-white/10 sm:h-6 sm:w-6">
          <RemoteImage src={player.photo_url} alt="" className="object-cover" sizes="24px" />
        </div>
      ) : (
        <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-md bg-white/10 px-1 text-[9px] font-bold tabular-nums text-zinc-300 sm:h-6 sm:min-w-6 sm:text-[10px]">
          {player.jersey_number}
        </span>
      )}
      <span className="hidden truncate font-semibold text-zinc-100 transition-colors group-hover/pl:text-fenrix-volt sm:inline">
        {player.name}
      </span>
      <span className="truncate font-semibold text-zinc-100 transition-colors group-hover/pl:text-fenrix-volt sm:hidden">
        {mobileName}
      </span>
    </Link>
  );
}

/** NCAA-style efficiency sheet: FG/FGA, 3PT/3PTA, FT/FTA, AST/STL/BLK/TO/PF. */
function NcaaTeamGrid({
  totals, finished,
  teamName,
  teamSlug,
  rows,
  matchId,
  onSelectPlayer,
}: {
  teamName: string;
  teamSlug?: string;
  rows: Row[];
  totals?: Map<string, number>;
  finished?: boolean;
  matchId?: string;
  onSelectPlayer?: (player: Player) => void;
}) {
  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden" style={playerColumnStyle(rows.map((r) => r.player))}>
      <TeamHeading name={teamName} slug={teamSlug} />
      <div className="max-w-full overflow-x-auto">
        <table className="w-full text-[11px] sm:min-w-[560px] sm:text-xs">
          <thead>
            <tr className="text-[9px] font-black uppercase tracking-wider text-zinc-300 border-b border-white/10">
              <th className="sticky left-0 z-10 w-[calc(var(--player-name-ch)+2rem)] bg-zinc-900 py-2 pl-2 pr-1 text-left font-black sm:w-auto sm:pl-4 sm:pr-2">Player</th>
              <th className="text-right px-1.5 py-2">MIN</th>
              <th className="text-right font-black px-1.5 py-2 w-10">PTS</th>
              <th className="text-right font-black px-1 py-2 w-9 sm:px-1.5 sm:w-14">REB</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-14 sm:table-cell">FG</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-10 sm:table-cell">FG%</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-14 sm:table-cell">3PT</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-10 sm:table-cell">3P%</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-14 sm:table-cell">FT</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-10 sm:table-cell">FT%</th>
              <th className="text-right font-black px-1.5 py-2 w-10">AST</th>
              <th className="text-right font-black px-1.5 py-2 w-10">STL</th>
              <th className="text-right font-black px-1.5 py-2 w-10">BLK</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-10 sm:table-cell">TO</th>
              <th className="hidden text-right font-black pl-1.5 pr-4 py-2 w-10 sm:table-cell">PF</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ player, stats }) => {
              const ms = totals?.get(player.id) ?? 0;
              const fgPct = pct(stats.fgMade, stats.fgAttempted);
              const threePct = pct(stats.threeMade, stats.threeAttempted);
              const ftPct = pct(stats.ftMade, stats.ftAttempted);
              return (
                <tr
                  key={player.id}
                  {...rowInteractionProps(onSelectPlayer, player)}
                  className={`border-b border-white/5 last:border-0 hover:bg-white/[0.04] transition-colors ${onSelectPlayer ? "cursor-pointer" : ""}`}
                >
                  <td className="sticky left-0 z-10 w-[calc(var(--player-name-ch)+2rem)] bg-zinc-900 py-1.5 pl-2 pr-1 sm:w-auto sm:py-2 sm:pl-4 sm:pr-2">
                    <PlayerNameCell player={player} matchId={matchId} />
                  </td>
                  <td className="text-right px-1.5 tabular-nums text-zinc-300">
                    {!totals ? "—" : finished && !ms ? "DNP" : formatTime(ms)}
                  </td>
                  <td className={`text-right px-1.5 py-1.5 tabular-nums font-black sm:py-2 ${stats.score > 0 ? "text-fenrix-volt" : "text-zinc-300"}`}>
                    {stats.score}
                  </td>
                  <td className="text-right px-1 py-1.5 tabular-nums text-zinc-300 sm:px-1.5 sm:py-2">{totalRebounds(stats)}</td>
                  <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">
                    {stats.fgMade}-{stats.fgAttempted}
                  </td>
                  <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">{fgPct}</td>
                  <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">
                    {stats.threeMade}-{stats.threeAttempted}
                  </td>
                  <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">{threePct}</td>
                  <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">
                    {stats.ftMade}-{stats.ftAttempted}
                  </td>
                  <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">{ftPct}</td>
                  <td className="text-right px-1.5 py-1.5 tabular-nums text-zinc-300 sm:py-2">{stats.assists}</td>
                  <td className="text-right px-1.5 py-1.5 tabular-nums text-zinc-300 sm:py-2">{stats.steals}</td>
                  <td className="text-right px-1.5 py-1.5 tabular-nums text-zinc-300 sm:py-2">{stats.blocks}</td>
                  <td className={`hidden text-right px-1.5 py-2 tabular-nums font-semibold sm:table-cell ${stats.turnovers > 0 ? "text-fenrix-crimson" : "text-zinc-300"}`}>
                    {stats.turnovers}
                  </td>
                  <td className={`hidden text-right pl-1.5 pr-4 py-2 tabular-nums font-bold sm:table-cell ${stats.fouls > 0 ? "text-fenrix-crimson" : "text-zinc-300"}`}>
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
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden" style={playerColumnStyle(rows.map((r) => r.player))}>
      <TeamHeading name={teamName} slug={teamSlug} />
      <div className="max-w-full overflow-x-auto">
        <table className="w-full text-[11px] sm:min-w-[580px] sm:text-xs">
          <thead>
            <tr className="text-[9px] font-black uppercase tracking-wider text-zinc-300 border-b border-white/10">
              <th className="sticky left-0 z-10 w-[calc(var(--player-name-ch)+2rem)] bg-zinc-900 py-2 pl-2 pr-1 text-left font-black sm:w-auto sm:pl-4 sm:pr-2">Player</th>
              <th className="text-right font-black px-1 py-2 w-10 sm:px-1.5 sm:w-12">MIN</th>
              <th className="text-right font-black px-1.5 py-2 w-10">G</th>
              <th className="text-right font-black px-1.5 py-2 w-10">A</th>
              <th className="text-right font-black px-1 py-2 w-9 sm:hidden">SOT</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-14 sm:table-cell">S/SOT</th>
              <th className="text-right font-black px-1 py-2 w-9 sm:px-1.5 sm:w-10">TK</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-10 sm:table-cell">INT</th>
              <th className="hidden text-right font-black px-1.5 py-2 w-10 sm:table-cell">SV</th>
              <th className="hidden text-right font-black pl-1.5 pr-4 py-2 w-14 sm:table-cell">Rating</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ player, stats, involvement, rating }) => (
              <tr
                key={player.id}
                {...rowInteractionProps(onSelectPlayer, player)}
                className={`border-b border-white/5 last:border-0 hover:bg-white/[0.04] transition-colors ${onSelectPlayer ? "cursor-pointer" : ""} ${involvement.isAppearance ? "" : "opacity-55"}`}
              >
                <td className="sticky left-0 z-10 w-[calc(var(--player-name-ch)+2rem)] bg-zinc-900 py-1.5 pl-2 pr-1 sm:w-auto sm:py-2 sm:pl-4 sm:pr-2">
                  <PlayerNameCell player={player} matchId={matchId} />
                </td>
                <td className="text-right px-1 py-1.5 tabular-nums text-zinc-300 sm:px-1.5 sm:py-2">
                  {involvement.isAppearance
                    ? `${involvement.minutesEstimated ? "~" : ""}${involvement.minutesPlayed}'`
                    : "—"}
                </td>
                <td className={`text-right px-1.5 py-1.5 tabular-nums font-black sm:py-2 ${stats.score > 0 ? "text-fenrix-volt" : "text-zinc-300"}`}>
                  {stats.score}
                </td>
                <td className="text-right px-1.5 py-1.5 tabular-nums text-zinc-300 sm:py-2">{stats.assists}</td>
                <td className="text-right px-1 py-1.5 tabular-nums text-zinc-300 sm:hidden">{stats.shotsOnTarget}</td>
                <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">
                  {stats.shots}/{stats.shotsOnTarget}
                </td>
                <td className="text-right px-1 py-1.5 tabular-nums text-zinc-300 sm:px-1.5 sm:py-2">{stats.tackles}</td>
                <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">{stats.interceptions}</td>
                <td className="hidden text-right px-1.5 py-2 tabular-nums text-zinc-300 sm:table-cell">{stats.saves}</td>
                <td className="hidden text-right pl-1.5 pr-4 py-2 sm:table-cell">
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
