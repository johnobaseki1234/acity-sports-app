import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { BackButton } from "@/components/ui/BackButton";
import { SportIcon } from "@/components/ui/SportIcon";
import { Radio, Trophy } from "lucide-react";
import { roundLabel } from "@/lib/tournaments/bracket";
import {
  seriesView,
  seriesStatusLabel,
  bestOfLabel,
  dbWinnerSide,
} from "@/lib/basketball/playoffSeries";
import { formatMatchDate, formatMatchTime } from "@/lib/utils/match";
import type { Match, PlayoffSeries } from "@/lib/supabase/types";

type PageProps = { params: Promise<{ id: string }> };

/** Dedicated basketball playoff SERIES view — record + every game, capped to
 *  the best-of length. Games beyond those played show UPCOMING / TBD. */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const { data: series } = await createPublicClient()
    .from("playoff_series")
    .select("team_a:teams!playoff_series_team_a_id_fkey(name), team_b:teams!playoff_series_team_b_id_fkey(name)")
    .eq("id", id)
    .maybeSingle();
  if (!series) return { title: "Playoff Series" };
  const a = (series.team_a as unknown as { name?: string } | null)?.name ?? "TBD";
  const b = (series.team_b as unknown as { name?: string } | null)?.name ?? "TBD";
  return {
    title: `${a} vs ${b}`,
    description: `Playoff series tracker: ${a} vs ${b} — game-by-game results on Fenrix.`,
  };
}

export default async function PlayoffSeriesPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: seriesRaw } = await supabase
    .from("playoff_series")
    .select(
      "*, team_a:teams!playoff_series_team_a_id_fkey(*), team_b:teams!playoff_series_team_b_id_fkey(*), season:seasons(*, sport:sports(*))"
    )
    .eq("id", id)
    .single();
  if (!seriesRaw) notFound();
  const series = seriesRaw as PlayoffSeries & { season?: { name: string; sport?: { slug: string } } };

  const { data: gamesRaw } = await supabase
    .from("matches")
    .select("*")
    .eq("playoff_series_id", id)
    .order("series_game_number", { ascending: true });
  const games = (gamesRaw ?? []) as Match[];

  // Determine round label from the season's full series set (for "Semi-final" etc.).
  const { data: siblingRounds } = await supabase
    .from("playoff_series")
    .select("round_number")
    .eq("season_id", series.season_id);
  const totalRounds = Math.max(1, ...(siblingRounds ?? []).map((s) => s.round_number as number));

  const teamA = series.team_a ?? null;
  const teamB = series.team_b ?? null;
  const aName = teamA?.name ?? "TBD";
  const bName = teamB?.name ?? "TBD";

  const view = seriesView({
    bestOf: series.best_of,
    teamAWins: series.team_a_wins,
    teamBWins: series.team_b_wins,
    teamAKnown: !!series.team_a_id,
    teamBKnown: !!series.team_b_id,
    dbWinner: dbWinnerSide(series),
  });
  const statusLabel = seriesStatusLabel(view, aName, bName);
  const aEmphasis = view.leader === "a" || view.winner === "a";
  const bEmphasis = view.leader === "b" || view.winner === "b";

  // Build a fixed row per game slot up to best_of.
  const slots = Array.from({ length: series.best_of }, (_, i) => {
    const gameNumber = i + 1;
    const game = games.find((g) => g.series_game_number === gameNumber) ?? null;
    return { gameNumber, game };
  });
  // The lowest slot without a game is the "Upcoming" one; later empties are TBD.
  const nextSlotNumber = slots.find((s) => !s.game)?.gameNumber ?? null;

  return (
    <div className="space-y-5">
      <BackButton
        fallbackHref="/"
        label="Back"
        className="inline-flex items-center gap-1 text-sm font-medium text-zinc-400 hover:text-fenrix-volt transition-colors"
      />

      {/* Series masthead */}
      <div className="rounded-3xl border border-white/10 bg-fenrix-charcoal relative overflow-hidden p-6">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-20 -left-16 h-56 w-56 rounded-full bg-fenrix-volt/[0.07] blur-3xl" />
          <div className="absolute -bottom-24 -right-16 h-56 w-56 rounded-full bg-fenrix-crimson/[0.08] blur-3xl" />
        </div>
        <div className="relative">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-fenrix-volt mb-3">
            <SportIcon slug="basketball" className="h-4 w-4" />
            {roundLabel(series.round_number, totalRounds)} · {bestOfLabel(series.best_of)}
          </div>

          {/* Dominant series record */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
            <div className="text-right min-w-0">
              <p className={`text-lg sm:text-2xl font-black tracking-tight truncate ${aEmphasis ? "text-fenrix-volt" : "text-white"}`}>
                {aName}
              </p>
              {series.seed_a && <p className="text-[11px] font-bold text-zinc-500">SEED #{series.seed_a}</p>}
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <span className={`text-4xl sm:text-5xl font-black tabular-nums ${aEmphasis ? "text-fenrix-volt" : "text-zinc-400"}`}>
                {series.team_a_id ? series.team_a_wins : "–"}
              </span>
              <span className="text-2xl font-black text-zinc-600">–</span>
              <span className={`text-4xl sm:text-5xl font-black tabular-nums ${bEmphasis ? "text-fenrix-volt" : "text-zinc-400"}`}>
                {series.team_b_id ? series.team_b_wins : "–"}
              </span>
            </div>
            <div className="text-left min-w-0">
              <p className={`text-lg sm:text-2xl font-black tracking-tight truncate ${bEmphasis ? "text-fenrix-volt" : "text-white"}`}>
                {bName}
              </p>
              {series.seed_b && <p className="text-[11px] font-bold text-zinc-500">SEED #{series.seed_b}</p>}
            </div>
          </div>

          <div className="mt-4 flex justify-center">
            <span
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-black uppercase tracking-wide ${
                view.complete
                  ? "bg-fenrix-volt text-black shadow-lg shadow-fenrix-volt/25"
                  : "bg-white/5 border border-white/10 text-zinc-300"
              }`}
            >
              {view.complete && <Trophy className="h-4 w-4" />}
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Game-by-game */}
      <div className="space-y-2.5">
        <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 px-1">
          Games · First to {view.required}
        </p>
        {slots.map(({ gameNumber, game }) => (
          <GameRow
            key={gameNumber}
            gameNumber={gameNumber}
            game={game}
            teamAId={series.team_a_id}
            aName={aName}
            bName={bName}
            decided={view.complete}
            isNextSlot={gameNumber === nextSlotNumber}
          />
        ))}
      </div>
    </div>
  );
}

function GameRow({
  gameNumber,
  game,
  teamAId,
  aName,
  bName,
  decided,
  isNextSlot,
}: {
  gameNumber: number;
  game: Match | null;
  teamAId: string | null;
  aName: string;
  bName: string;
  decided: boolean;
  isNextSlot: boolean;
}) {
  const finished = game?.status === "finished";
  const live = game?.status === "live" || game?.status === "halftime";

  let aScore: number | null = null;
  let bScore: number | null = null;
  if (game && (finished || live)) {
    if (game.home_team_id === teamAId) {
      aScore = game.home_score;
      bScore = game.away_score;
    } else {
      aScore = game.away_score;
      bScore = game.home_score;
    }
  }
  const aWon = finished && aScore !== null && bScore !== null && aScore > bScore;
  const bWon = finished && aScore !== null && bScore !== null && bScore > aScore;

  const inner = (
    <div
      className={`rounded-2xl border px-4 py-3 flex items-center gap-3 ${
        live ? "border-fenrix-volt/50 live-glow bg-zinc-900/70" : "border-white/10 bg-zinc-900/50"
      }`}
    >
      <span className="w-10 shrink-0 text-[11px] font-black uppercase tracking-wider text-zinc-500">
        G{gameNumber}
      </span>
      <div className="flex-1 min-w-0 space-y-0.5">
        <ScoreLine name={aName} score={aScore} won={aWon} />
        <ScoreLine name={bName} score={bScore} won={bWon} />
      </div>
      <span
        className={`shrink-0 text-[10px] font-black uppercase tracking-wider ${
          live ? "text-fenrix-volt" : finished ? "text-green-500" : "text-zinc-500"
        }`}
      >
        {live && <Radio className="inline h-3 w-3 mr-1 animate-pulse" />}
        {finished
          ? "Final"
          : live
            ? "Live"
            : game
              ? `${formatMatchDate(game.scheduled_at)} · ${formatMatchTime(game.scheduled_at)}`
              : decided
                ? "Not needed"
                : isNextSlot
                  ? "Upcoming"
                  : "TBD"}
      </span>
    </div>
  );

  if (game && (finished || live || game.status === "scheduled")) {
    return (
      <Link href={`/match/${game.id}`} className="block">
        {inner}
      </Link>
    );
  }
  return inner;
}

function ScoreLine({ name, score, won }: { name: string; score: number | null; won: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className={`truncate text-sm ${won ? "font-black text-fenrix-volt" : "font-semibold text-zinc-300"}`}>
        {name}
      </span>
      {score !== null && (
        <span className={`shrink-0 text-sm font-black tabular-nums ${won ? "text-fenrix-volt" : "text-zinc-400"}`}>
          {score}
        </span>
      )}
    </div>
  );
}
