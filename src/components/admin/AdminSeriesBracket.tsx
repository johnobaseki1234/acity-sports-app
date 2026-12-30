"use client";
import { fixtureInstant } from "@/lib/utils/fixtureTime";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, ExternalLink, Loader2, Radio, Trash2, Trophy } from "lucide-react";
import { deleteBracket, scheduleSeriesGame } from "@/app/admin/tournaments/actions";
import { roundLabel } from "@/lib/tournaments/bracket";
import {
  seriesView,
  seriesStatusLabel,
  bestOfLabel,
  canScheduleNextGame,
  dbWinnerSide,
} from "@/lib/basketball/playoffSeries";
import type { Match, PlayoffSeries } from "@/lib/supabase/types";

type Props = { seasonId: string; series: PlayoffSeries[] };

/** Admin series-management bracket for basketball playoffs. One card per
 *  matchup: current record, per-game manage links, and smart "schedule next
 *  game" gating. Advancement is automatic — no manual bracket dragging. */
export function AdminSeriesBracket({ seasonId, series }: Props) {
  const router = useRouter();
  const [busyDelete, setBusyDelete] = useState(false);
  const totalRounds = Math.max(...series.map((s) => s.round_number));
  const rounds = Array.from({ length: totalRounds }, (_, i) =>
    series.filter((s) => s.round_number === i + 1).sort((a, b) => a.position - b.position)
  );

  async function removeBracket() {
    if (!confirm("Delete this bracket and its unplayed series games? This cannot be undone.")) return;
    setBusyDelete(true);
    const res = await deleteBracket(seasonId);
    setBusyDelete(false);
    if (!res.ok) {
      alert(res.error);
      return;
    }
    router.push("/admin/tournaments");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          onClick={removeBracket}
          disabled={busyDelete}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-fenrix-crimson hover:bg-fenrix-crimson/10 rounded-lg px-3 py-1.5 transition disabled:opacity-40"
        >
          {busyDelete ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          Delete bracket
        </button>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="flex gap-4 min-w-fit">
          {rounds.map((roundSeries, i) => (
            <div key={i} className="w-80 shrink-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-3 text-center">
                {roundLabel(i + 1, totalRounds)}
              </p>
              <div className="flex flex-col justify-around h-full gap-4" style={{ minHeight: rounds[0].length * 240 }}>
                {roundSeries.map((s) => (
                  <AdminSeriesCard key={s.id} series={s} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AdminSeriesCard({ series }: { series: PlayoffSeries }) {
  const games = (series.games ?? []).slice().sort(
    (a, b) => (a.series_game_number ?? 0) - (b.series_game_number ?? 0)
  );
  const played = games.filter((g) => g.status === "finished").length;
  const scheduled = games.length;

  const view = seriesView({
    bestOf: series.best_of,
    teamAWins: series.team_a_wins,
    teamBWins: series.team_b_wins,
    teamAKnown: !!series.team_a_id,
    teamBKnown: !!series.team_b_id,
    dbWinner: dbWinnerSide(series),
  });

  const aName = series.team_a?.name ?? "TBD";
  const bName = series.team_b?.name ?? "TBD";
  const statusLabel = seriesStatusLabel(view, aName, bName);
  const canSchedule = canScheduleNextGame(view, played, scheduled);
  const nextGameNo = scheduled + 1;

  return (
    <div
      className={`rounded-2xl border p-4 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl shadow ${
        view.complete ? "border-fenrix-volt/40" : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] font-black uppercase tracking-widest text-fenrix-volt">
          {bestOfLabel(series.best_of)}
        </span>
        {view.complete && <Trophy className="h-3.5 w-3.5 text-fenrix-volt" />}
      </div>

      <Row name={series.team_a ? aName : "Winner TBD"} seed={series.seed_a} wins={series.team_a_id ? series.team_a_wins : null}
        emphasize={view.leader === "a" || view.winner === "a"} />
      <div className="my-1.5 border-t border-zinc-100 dark:border-white/5" />
      <Row name={series.team_b ? bName : "Winner TBD"} seed={series.seed_b} wins={series.team_b_id ? series.team_b_wins : null}
        emphasize={view.leader === "b" || view.winner === "b"} />

      <p className={`mt-2.5 text-[10px] font-black uppercase tracking-wider ${view.complete ? "text-fenrix-volt" : "text-zinc-400"}`}>
        {statusLabel}
      </p>

      {games.length > 0 && (
        <div className="mt-2.5 space-y-1">
          {games.map((g) => (
            <GameManageRow key={g.id} game={g} teamAId={series.team_a_id} aName={aName} bName={bName} />
          ))}
        </div>
      )}

      <div className="mt-3">
        {view.complete ? (
          <p className="text-[10px] font-bold uppercase text-zinc-500">Series decided — no more games</p>
        ) : view.phase === "awaiting" ? (
          <p className="text-[10px] font-bold uppercase text-zinc-500">Awaiting qualifiers</p>
        ) : canSchedule ? (
          <ScheduleGameInline seriesId={series.id} gameNumber={nextGameNo} />
        ) : (
          <p className="text-[10px] font-bold uppercase text-zinc-500">Finish the current game to continue</p>
        )}
      </div>
    </div>
  );
}

function Row({ name, seed, wins, emphasize }: { name: string; seed: number | null; wins: number | null; emphasize: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-6 shrink-0 text-[10px] font-black text-zinc-400 tabular-nums">{seed ? `#${seed}` : ""}</span>
      <span
        className={`flex-1 truncate text-sm ${
          wins === null
            ? "font-semibold italic text-zinc-400 dark:text-zinc-600"
            : emphasize
              ? "font-black text-fenrix-volt"
              : "font-bold text-zinc-900 dark:text-white"
        }`}
      >
        {name}
      </span>
      <span className={`shrink-0 text-xl font-black tabular-nums ${emphasize ? "text-fenrix-volt" : "text-zinc-500"}`}>
        {wins === null ? "–" : wins}
      </span>
    </div>
  );
}

function GameManageRow({ game, teamAId, aName, bName }: { game: Match; teamAId: string | null; aName: string; bName: string }) {
  const finished = game.status === "finished";
  const live = game.status === "live" || game.status === "halftime";
  let a: number | null = null;
  let b: number | null = null;
  if (finished || live) {
    if (game.home_team_id === teamAId) {
      a = game.home_score;
      b = game.away_score;
    } else {
      a = game.away_score;
      b = game.home_score;
    }
  }
  return (
    <Link
      href={`/admin/matches/${game.id}`}
      className="flex items-center gap-2 text-[11px] rounded-lg px-2 py-1 hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition"
    >
      <span className="font-black text-zinc-500 w-6">G{game.series_game_number}</span>
      <span className="flex-1 truncate text-zinc-500 dark:text-zinc-400 tabular-nums">
        {finished || live ? `${aName} ${a}–${b} ${bName}` : `${aName} vs ${bName}`}
      </span>
      <span className={`font-black uppercase ${live ? "text-fenrix-volt" : finished ? "text-green-500" : "text-zinc-500"}`}>
        {live && <Radio className="inline h-3 w-3 mr-0.5 animate-pulse" />}
        {finished ? "Final" : live ? "Live" : "Manage"}
      </span>
      <ExternalLink className="h-3 w-3 text-zinc-400" />
    </Link>
  );
}

function ScheduleGameInline({ seriesId, gameNumber }: { seriesId: string; gameNumber: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [venue, setVenue] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-fenrix-volt hover:underline"
      >
        <CalendarPlus className="h-3 w-3" /> Schedule Game {gameNumber}
      </button>
    );
  }

  return (
    <div className="w-full space-y-1.5">
      <p className="text-[10px] font-black uppercase text-zinc-500">Game {gameNumber} · Ghana (GMT)</p>
      <input type="datetime-local" className="input !py-1 !text-xs" value={when} onChange={(e) => setWhen(e.target.value)} />
      <input className="input !py-1 !text-xs" placeholder="Venue" value={venue} onChange={(e) => setVenue(e.target.value)} />
      <div className="flex gap-1.5">
        <button
          disabled={busy || !when}
          onClick={async () => {
            setBusy(true);
            const res = await scheduleSeriesGame({ seriesId, scheduledAt: fixtureInstant(when), venue });
            setBusy(false);
            if (!res.ok) {
              alert(res.error);
              return;
            }
            router.refresh();
          }}
          className="flex-1 rounded-lg bg-fenrix-volt text-black text-[10px] font-black uppercase py-1.5 disabled:opacity-40"
        >
          {busy ? "Creating…" : "Create game"}
        </button>
        <button
          onClick={() => setOpen(false)}
          className="rounded-lg bg-black/5 dark:bg-white/5 text-[10px] font-bold uppercase px-2.5 text-zinc-500"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
