import Link from "next/link";
import { Trophy, Radio, CalendarDays } from "lucide-react";
import { seriesView, bestOfLabel, dbWinnerSide } from "@/lib/basketball/playoffSeries";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { formatMatchDate, formatMatchTime } from "@/lib/utils/match";
import type { Match, PlayoffSeries, Team } from "@/lib/supabase/types";

/**
 * Full-width championship series hero for a head-to-head, single-series
 * competition (ACWPL: Orion vs Firestorm, best of 5, first to 3).
 *
 * The SERIES RECORD is the focal point — series wins, never aggregate goals.
 * Sport-neutral by construction: it renders team identity, per-game scores and
 * the series state, so a football series shows football scorelines.
 */
export function ChampionshipSeriesCard({
  series,
  competitionName,
}: {
  series: PlayoffSeries;
  competitionName: string;
}) {
  const teamA = series.team_a ?? null;
  const teamB = series.team_b ?? null;
  const games = (series.games ?? [])
    .slice()
    .sort((a, b) => (a.series_game_number ?? 0) - (b.series_game_number ?? 0));
  const played = games.filter((g) => g.status === "finished");
  const nextGame = games.find((g) => g.status !== "finished") ?? null;

  const view = seriesView({
    bestOf: series.best_of,
    teamAWins: series.team_a_wins,
    teamBWins: series.team_b_wins,
    teamAKnown: !!series.team_a_id,
    teamBKnown: !!series.team_b_id,
    dbWinner: dbWinnerSide(series),
  });

  const aName = teamA?.name ?? "TBD";
  const bName = teamB?.name ?? "TBD";
  const champion = view.winner === "a" ? teamA : view.winner === "b" ? teamB : null;
  const leaderName = view.leader === "a" ? aName : view.leader === "b" ? bName : null;

  const headline = champion
    ? `${champion.name.toUpperCase()} — ${competitionName.toUpperCase()} CHAMPIONS`
    : view.phase === "tied"
      ? `SERIES TIED ${series.team_a_wins}–${series.team_b_wins}`
      : leaderName
        ? `${leaderName} leads ${Math.max(series.team_a_wins, series.team_b_wins)}–${Math.min(series.team_a_wins, series.team_b_wins)}`
        : "SERIES NOT STARTED";

  return (
    <section className="rounded-3xl border border-white/10 bg-fenrix-charcoal relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-24 -left-20 h-64 w-64 rounded-full bg-fenrix-volt/[0.08] blur-3xl" />
        <div className="absolute -bottom-28 -right-20 h-64 w-64 rounded-full bg-fenrix-crimson/[0.08] blur-3xl" />
      </div>

      <div className="relative p-5 sm:p-7">
        <div className="flex items-center justify-center gap-2 text-[10px] sm:text-xs font-black uppercase tracking-widest text-fenrix-volt mb-5">
          <Trophy className="h-3.5 w-3.5" />
          Championship Series · {bestOfLabel(series.best_of)} · First to {view.required}
        </div>

        {/* Series record — the focal point */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
          <SeriesSide team={teamA} align="right" emphasize={view.leader === "a" || view.winner === "a"} />
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <SeriesNumber value={series.team_a_wins} emphasize={view.leader === "a" || view.winner === "a"} />
            <span className="text-2xl sm:text-4xl font-light text-zinc-600 leading-none">–</span>
            <SeriesNumber value={series.team_b_wins} emphasize={view.leader === "b" || view.winner === "b"} />
          </div>
          <SeriesSide team={teamB} align="left" emphasize={view.leader === "b" || view.winner === "b"} />
        </div>

        <p className="mt-2 text-center text-[10px] font-black uppercase tracking-widest text-zinc-600">
          Series wins
        </p>

        {/* Status */}
        <div className="mt-5 flex justify-center">
          <span
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-black uppercase tracking-wide text-center ${
              champion
                ? "bg-fenrix-volt text-black shadow-lg shadow-fenrix-volt/25"
                : "bg-white/5 border border-white/10 text-zinc-300"
            }`}
          >
            {champion && <Trophy className="h-4 w-4" />}
            {headline}
          </span>
        </div>

        {/* Series progress */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 max-w-md mx-auto">
          <Stat label="Played" value={`${played.length}`} />
          <Stat label="To Win" value={`${view.required}`} />
          <Stat
            label="Remaining"
            value={champion ? "0" : `${Math.max(0, series.best_of - played.length)}`}
          />
        </div>

        {/* Game log */}
        {played.length > 0 && (
          <div className="mt-5 max-w-md mx-auto space-y-1.5">
            {played.map((g) => (
              <GameLine key={g.id} game={g} teamAId={series.team_a_id} aName={aName} bName={bName} />
            ))}
          </div>
        )}

        {/* Next fixture */}
        {!champion && nextGame && (
          <div className="mt-4 max-w-md mx-auto rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
            <p className="text-[9px] font-black uppercase tracking-widest text-zinc-500">Next match</p>
            <Link href={`/match/${nextGame.id}`} className="text-sm font-bold text-zinc-100 hover:text-fenrix-volt transition-colors inline-flex items-center gap-1.5">
              {nextGame.status === "live" || nextGame.status === "halftime" ? (
                <><Radio className="h-3.5 w-3.5 text-fenrix-volt animate-pulse" /> Game {nextGame.series_game_number} · Live now</>
              ) : (
                <><CalendarDays className="h-3.5 w-3.5 text-zinc-500" /> Game {nextGame.series_game_number} · {formatMatchDate(nextGame.scheduled_at)} · {formatMatchTime(nextGame.scheduled_at)}</>
              )}
            </Link>
          </div>
        )}

        {!champion && !nextGame && (
          <p className="mt-4 text-center text-xs text-zinc-500">
            Next fixture to be scheduled by the league office.
          </p>
        )}
      </div>
    </section>
  );
}

function SeriesNumber({ value, emphasize }: { value: number; emphasize: boolean }) {
  return (
    <span
      className={`text-5xl sm:text-7xl font-black tabular-nums leading-none tracking-tighter ${
        emphasize ? "text-fenrix-volt" : "text-zinc-400"
      }`}
    >
      {value}
    </span>
  );
}

function SeriesSide({ team, align, emphasize }: { team: Team | null; align: "left" | "right"; emphasize: boolean }) {
  const color = team?.primary_color ?? "#3f3f46";
  const items = align === "right" ? "items-end text-right" : "items-start text-left";

  const crest = team?.logo_url ? (
    <div
      className="relative h-10 w-10 sm:h-14 sm:w-14 rounded-xl overflow-hidden bg-white/5"
      style={{ boxShadow: `0 0 0 1px ${color}44, 0 6px 20px -8px ${color}` }}
    >
      <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="56px" />
    </div>
  ) : (
    <span
      className="grid h-10 w-10 sm:h-14 sm:w-14 place-items-center rounded-xl text-xs font-black text-white"
      style={{ background: color, boxShadow: `0 6px 20px -8px ${color}` }}
    >
      {team?.short_name?.slice(0, 3).toUpperCase() ?? "—"}
    </span>
  );

  const inner = (
    <div className={`flex flex-col ${items} gap-1.5 min-w-0`}>
      {crest}
      <span className={`max-w-full truncate text-base sm:text-2xl font-black leading-tight ${emphasize ? "text-fenrix-volt" : "text-white"}`}>
        {team?.name ?? "TBD"}
      </span>
    </div>
  );

  if (!team?.slug) return <div className="min-w-0">{inner}</div>;
  return (
    <Link href={`/team/${team.slug}`} className="block min-w-0 hover:opacity-95 transition-opacity">
      {inner}
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2 py-2 text-center">
      <div className="text-lg font-black tabular-nums text-white">{value}</div>
      <div className="text-[9px] font-black uppercase tracking-widest text-zinc-500 mt-0.5">{label}</div>
    </div>
  );
}

function GameLine({
  game,
  teamAId,
  aName,
  bName,
}: {
  game: Match;
  teamAId: string | null;
  aName: string;
  bName: string;
}) {
  const aScore = game.home_team_id === teamAId ? game.home_score : game.away_score;
  const bScore = game.home_team_id === teamAId ? game.away_score : game.home_score;
  const aWon = aScore > bScore;

  return (
    <Link
      href={`/match/${game.id}`}
      className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-white/[0.04] transition-colors"
    >
      <span className="w-7 shrink-0 text-[10px] font-black uppercase text-zinc-500">G{game.series_game_number}</span>
      <span className={`flex-1 truncate text-xs ${aWon ? "font-black text-fenrix-volt" : "font-semibold text-zinc-400"}`}>
        {aName}
      </span>
      <span className="shrink-0 text-xs font-black tabular-nums text-zinc-200">
        {aScore}–{bScore}
      </span>
      <span className={`flex-1 truncate text-xs text-right ${!aWon && bScore > aScore ? "font-black text-fenrix-volt" : "font-semibold text-zinc-400"}`}>
        {bName}
      </span>
    </Link>
  );
}
