import Link from "next/link";
import { Radio, ChevronRight, Trophy } from "lucide-react";
import { roundLabel } from "@/lib/tournaments/bracket";
import {
  seriesView,
  seriesStatusLabel,
  bestOfLabel,
  dbWinnerSide,
  type SeriesView,
} from "@/lib/basketball/playoffSeries";
import { formatMatchDate, formatMatchTime } from "@/lib/utils/match";
import type { Match, PlayoffSeries } from "@/lib/supabase/types";

/**
 * NBA-style basketball playoff bracket — each node is a best-of-N SERIES.
 * The series record (SERIES WINS, not points) is the dominant element; the
 * leader/winner reads in Fenrix lime, the trailing side muted. Basketball only.
 *
 * Horizontal scroll is contained to the bracket canvas so the page body never
 * scrolls sideways on mobile.
 */
export function BasketballSeriesBracket({ series }: { series: PlayoffSeries[] }) {
  if (series.length === 0) return null;
  const totalRounds = Math.max(...series.map((s) => s.round_number));
  const rounds = Array.from({ length: totalRounds }, (_, i) =>
    series.filter((s) => s.round_number === i + 1).sort((a, b) => a.position - b.position)
  );

  // Champion = winner of the final (max-round) series, once decided.
  const finalSeries = rounds[totalRounds - 1]?.[0];
  const champion =
    finalSeries?.winner_team_id
      ? finalSeries.winner_team_id === finalSeries.team_a?.id
        ? finalSeries.team_a ?? null
        : finalSeries.team_b ?? null
      : null;

  return (
    <div className="overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
      <div className="flex items-stretch gap-4 min-w-fit">
        {rounds.map((roundSeries, i) => (
          <div key={i} className="w-[19rem] shrink-0 flex flex-col">
            <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-3 text-center">
              {roundLabel(i + 1, totalRounds)}
            </p>
            <div
              className="flex flex-col justify-around flex-1 gap-4"
              style={{ minHeight: rounds[0].length * 220 }}
            >
              {roundSeries.map((s) => (
                <SeriesCard key={s.id} series={s} />
              ))}
            </div>
          </div>
        ))}

        {/* Trophy destination */}
        <div className="w-44 shrink-0 flex flex-col">
          <p className="text-[10px] font-black uppercase tracking-widest text-fenrix-volt mb-3 text-center">Champion</p>
          <div className="flex-1 flex items-center justify-center">
            <div className={`w-full rounded-3xl border p-5 text-center ${champion ? "border-fenrix-volt/40 bg-fenrix-volt/[0.06]" : "border-white/10 bg-zinc-900/70"}`}>
              <div className={`mx-auto h-16 w-16 rounded-2xl grid place-items-center shadow-lg ${champion ? "bg-gradient-to-br from-amber-300 to-amber-500 shadow-amber-500/30" : "bg-white/5"}`}>
                <Trophy className={`h-8 w-8 ${champion ? "text-white" : "text-zinc-600"}`} />
              </div>
              <p className="mt-3 text-[10px] font-black uppercase tracking-widest text-zinc-500">Series Winner</p>
              <p className={`mt-1 text-lg font-black leading-tight ${champion ? "text-fenrix-volt" : "text-zinc-600 italic"}`}>
                {champion?.name ?? "TBD"}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function teamGameScores(game: Match, teamAId: string | null): { a: number; b: number } {
  if (game.home_team_id === teamAId) return { a: game.home_score, b: game.away_score };
  return { a: game.away_score, b: game.home_score };
}

export function SeriesCard({ series }: { series: PlayoffSeries }) {
  const teamA = series.team_a ?? null;
  const teamB = series.team_b ?? null;
  const games = (series.games ?? []).slice().sort(
    (a, b) => (a.series_game_number ?? 0) - (b.series_game_number ?? 0)
  );
  const finished = games.filter((g) => g.status === "finished");
  const nextGame = games.find((g) => g.status !== "finished") ?? null;

  const view: SeriesView = seriesView({
    bestOf: series.best_of,
    teamAWins: series.team_a_wins,
    teamBWins: series.team_b_wins,
    teamAKnown: !!series.team_a_id,
    teamBKnown: !!series.team_b_id,
    dbWinner: dbWinnerSide(series),
  });

  const aName = teamA?.name ?? "TBD";
  const bName = teamB?.name ?? "TBD";
  const statusLabel = seriesStatusLabel(view, aName, bName);

  const complete = view.complete;
  const aLeads = view.leader === "a";
  const bLeads = view.leader === "b";
  const aWinner = complete && view.winner === "a";
  const bWinner = complete && view.winner === "b";

  const accent =
    view.phase === "awaiting"
      ? "border-white/10"
      : complete
        ? "border-fenrix-volt/40"
        : nextGame?.status === "live" || nextGame?.status === "halftime"
          ? "border-fenrix-volt/50 live-glow"
          : "border-white/10";

  const body = (
    <div
      className={`h-full rounded-2xl border ${accent} bg-zinc-900/70 backdrop-blur-xl p-4 shadow transition-colors hover:border-fenrix-volt/40`}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] font-black uppercase tracking-widest text-fenrix-volt">
          {bestOfLabel(series.best_of)}
        </span>
        {complete && <Trophy className="h-3.5 w-3.5 text-fenrix-volt" />}
      </div>

      <SeriesTeamRow
        name={teamA ? aName : "Winner TBD"}
        seed={series.seed_a}
        wins={series.team_a_wins}
        emphasize={aLeads || aWinner}
        muted={(complete && !aWinner) || (!complete && bLeads)}
        known={!!teamA}
      />
      <div className="my-2 border-t border-white/5" />
      <SeriesTeamRow
        name={teamB ? bName : "Winner TBD"}
        seed={series.seed_b}
        wins={series.team_b_wins}
        emphasize={bLeads || bWinner}
        muted={(complete && !bWinner) || (!complete && aLeads)}
        known={!!teamB}
      />

      <p
        className={`mt-3 text-[10px] font-black uppercase tracking-wider ${
          complete ? "text-fenrix-volt" : view.phase === "awaiting" ? "text-zinc-600" : "text-zinc-400"
        }`}
      >
        {statusLabel}
      </p>

      {finished.length > 0 && (
        <div className="mt-2.5 space-y-1">
          {finished.slice(0, 3).map((g) => {
            const s = teamGameScores(g, series.team_a_id);
            return (
              <div key={g.id} className="flex items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
                <span className="font-black text-zinc-500">G{g.series_game_number}</span>
                <span className="truncate">
                  {aName} {s.a}–{s.b} {bName}
                </span>
              </div>
            );
          })}
          {finished.length > 3 && (
            <p className="text-[10px] text-zinc-600">+{finished.length - 3} more</p>
          )}
        </div>
      )}

      {!complete && nextGame && (
        <div className="mt-2.5 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5">
          <p className="text-[9px] font-black uppercase tracking-wider text-zinc-500">Next game</p>
          <p className="text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1.5">
            {(nextGame.status === "live" || nextGame.status === "halftime") && (
              <Radio className="h-3 w-3 text-fenrix-volt animate-pulse" />
            )}
            G{nextGame.series_game_number} ·{" "}
            {nextGame.status === "live" || nextGame.status === "halftime"
              ? "Live now"
              : `${formatMatchDate(nextGame.scheduled_at)} · ${formatMatchTime(nextGame.scheduled_at)}`}
          </p>
        </div>
      )}

      {view.phase !== "awaiting" && (
        <div className="mt-3 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-fenrix-volt">
          View series <ChevronRight className="h-3 w-3" />
        </div>
      )}
    </div>
  );

  if (view.phase === "awaiting") return body;
  return (
    <Link href={`/series/${series.id}`} className="block h-full">
      {body}
    </Link>
  );
}

function SeriesTeamRow({
  name,
  seed,
  wins,
  emphasize,
  muted,
  known,
}: {
  name: string;
  seed: number | null;
  wins: number;
  emphasize: boolean;
  muted: boolean;
  known: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-6 shrink-0 text-[10px] font-black text-zinc-500 tabular-nums">
        {seed ? `#${seed}` : ""}
      </span>
      <span
        className={`flex-1 truncate text-sm ${
          !known
            ? "font-semibold italic text-zinc-600"
            : emphasize
              ? "font-black text-fenrix-volt"
              : muted
                ? "font-semibold text-zinc-500"
                : "font-bold text-white"
        }`}
      >
        {name}
      </span>
      <span
        className={`shrink-0 text-2xl font-black tabular-nums ${
          emphasize ? "text-fenrix-volt" : muted ? "text-zinc-600" : "text-white"
        }`}
      >
        {known ? wins : "–"}
      </span>
    </div>
  );
}
