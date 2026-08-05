"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Target } from "lucide-react";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
import { computeSingleGameStats, totalRebounds, pct, EMPTY_GAME_STATS } from "@/lib/utils/singleGameStats";
import { ShotDistribution } from "@/components/matches/ShotDistribution";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { fetchCareerAverages, type CareerAverages } from "@/lib/stats/careerAverages";
import { buildFootballPlayerLine, type FootballPlayerLine } from "@/lib/football/matchRating";
import { ratingTone } from "@/lib/ratings/football";
import { FAMILY_LABEL } from "@/lib/football/position";
import { useModalA11y } from "@/hooks/useModalA11y";

type Props = {
  player: Player | null;
  team?: Team;
  events: MatchEvent[];
  sport: Sport;
  /** Football only — powers the derived minutes and match rating. */
  lineups?: MatchLineup[];
  match?: Match;
  onClose: () => void;
};

export function PlayerDrawer({ player, team, events, sport, lineups = [], match, onClose }: Props) {
  const stats = useMemo(
    () =>
      player
        ? computeSingleGameStats(player.id, events, sport)
        : EMPTY_GAME_STATS,
    [player, events, sport]
  );

  const isBasketball = sport.slug === "basketball";
  const isFootball = sport.slug === "football";

  const footballLine = useMemo(
    () =>
      player && isFootball
        ? buildFootballPlayerLine({ player, events, lineups, sport, match })
        : null,
    [player, isFootball, events, lineups, sport, match]
  );

  const [career, setCareer] = useState<CareerAverages | null>(null);
  useEffect(() => {
    if (!player) {
      setCareer(null);
      return;
    }
    let cancelled = false;
    fetchCareerAverages(player.id, sport.slug).then((result) => {
      if (!cancelled) setCareer(result);
    });
    return () => {
      cancelled = true;
    };
  }, [player, sport.slug]);

  const sheetRef = useRef<HTMLDivElement>(null);
  useModalA11y(sheetRef, !!player, onClose);

  return (
    <AnimatePresence>
      {player && (
        <>
          {/* Backdrop */}
          <motion.div
            key="backdrop"
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          {/* Bottom sheet */}
          <motion.div
            key="sheet"
            ref={sheetRef}
            role="dialog"
            aria-label={`${player.name} match stats`}
            tabIndex={-1}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-3xl border border-b-0 border-white/10 bg-fenrix-charcoal text-white shadow-2xl outline-none"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 600) onClose();
            }}
          >
            {/* Grab handle */}
            <div className="pt-3 pb-1 grid place-items-center">
              <span className="h-1.5 w-10 rounded-full bg-white/20" />
            </div>

            <div className="px-5 pb-8 pb-safe max-h-[82vh] overflow-y-auto">
              {/* Player identity */}
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-3 min-w-0">
                  {player.photo_url ? (
                    <div className="relative h-12 w-12 shrink-0 rounded-2xl overflow-hidden bg-zinc-800 border border-white/10">
                      <RemoteImage src={player.photo_url} alt="" className="object-cover" sizes="48px" />
                    </div>
                  ) : (
                    <span className="grid place-items-center h-12 w-12 shrink-0 rounded-2xl font-black text-lg tabular-nums text-black bg-fenrix-volt">
                      {player.jersey_number}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-lg leading-tight truncate">{player.name}</div>
                    <div className="text-xs text-zinc-400">
                      {team?.name ?? ""}
                      {player.position ? ` · ${player.position}` : ""}
                    </div>
                  </div>
                </div>
                <button
                  aria-label="Close"
                  onClick={onClose}
                  className="grid place-items-center h-9 w-9 shrink-0 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 transition active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Single-game telemetry — PTS/REB/AST/FG% for hoops, G/A/SV/FLS for football */}
              <div className="grid grid-cols-4 gap-2 mb-3">
                {isBasketball ? (
                  <>
                    <StatTile label="PTS" value={stats.score} accent="volt" />
                    <StatTile label="REB" value={totalRebounds(stats)} accent="volt" />
                    <StatTile label="AST" value={stats.assists} accent="volt" />
                    <StatTile
                      label="FG%"
                      value={stats.fgAttempted > 0 ? `${pct(stats.fgMade, stats.fgAttempted)}` : "—"}
                      accent="volt"
                    />
                  </>
                ) : (
                  <>
                    <StatTile label="Goals" value={stats.score} accent="volt" />
                    <StatTile label="Assists" value={stats.assists} accent="volt" />
                    <StatTile label="Saves" value={stats.saves} accent="volt" />
                    <StatTile label="Fouls" value={stats.fouls} accent="crimson" />
                  </>
                )}
              </div>

              {/* Full football breakdown. These live here rather than in the
                  box score, which has to stay narrow enough to read on a
                  phone without sideways scrolling. */}
              {!isBasketball && (
                <div className="mb-4 grid grid-cols-4 gap-2">
                  <MiniStat label="Shots" value={stats.shots} />
                  <MiniStat label="On Tgt" value={stats.shotsOnTarget} />
                  <MiniStat label="Blocked" value={stats.shotsBlocked} />
                  <MiniStat label="Off Tgt" value={stats.shotsOffTarget} />
                  <MiniStat label="Tackles" value={stats.tackles} />
                  <MiniStat label="Int" value={stats.interceptions} />
                  <MiniStat label="Clear" value={stats.clearances} />
                  <MiniStat label="Cards" value={stats.yellowCards + stats.redCards} />
                </div>
              )}

              {/* Match rating — every contribution is shown, so the number is
                  always explainable rather than a black box. */}
              {footballLine && <MatchRatingPanel line={footballLine} />}

              {/* Season per-game averages */}
              {career && (
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 px-3 py-2.5 mb-4">
                  <p className="text-[9px] font-black uppercase tracking-widest text-zinc-500 mb-1.5">
                    Season Averages · {career.gamesPlayed} GP
                  </p>
                  <div className="flex items-center justify-between">
                    {career.lines.map((l) => (
                      <div key={l.label} className="text-center">
                        <div className="text-sm font-black tabular-nums text-white">{l.value}</div>
                        <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                          {l.label}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 14-Zone Shot Distribution */}
              {sport.slug === "basketball" ? (
                <ShotDistribution playerId={player.id} events={events} />
              ) : (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-5 text-center">
                  <Target className="h-6 w-6 mx-auto mb-2 text-fenrix-volt" />
                  <p className="text-sm font-semibold text-zinc-300">Zone Telemetry</p>
                  <p className="text-xs text-zinc-500 mt-1">
                    Positional heat mapping coming soon for {sport.name.toLowerCase()}
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

const RATING_TEXT: Record<ReturnType<typeof ratingTone>, string> = {
  elite: "text-fenrix-volt",
  good: "text-emerald-300",
  average: "text-zinc-200",
  poor: "text-fenrix-crimson",
};

/** Compact secondary metric. Muted at zero so the numbers that actually
 *  happened stand out from the ones that didn't. */
function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-1 py-1.5 text-center">
      <div className={`text-sm font-black tabular-nums ${value > 0 ? "text-zinc-100" : "text-zinc-600"}`}>
        {value}
      </div>
      <div className="mt-0.5 text-[8px] font-bold uppercase tracking-wider text-zinc-500">
        {label}
      </div>
    </div>
  );
}

function MatchRatingPanel({ line }: { line: FootballPlayerLine }) {
  const { rating, involvement, family } = line;
  const role = family ? FAMILY_LABEL[family] : "Unassigned position";

  if (rating.rating === null) {
    return (
      <div className="rounded-2xl bg-white/[0.03] border border-white/10 px-3 py-2.5 mb-4">
        <p className="text-[9px] font-black uppercase tracking-widest text-zinc-500 mb-1">
          Match Rating
        </p>
        <p className="text-xs text-zinc-400">
          Unused substitute — no rating for this match.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white/[0.03] border border-white/10 px-3 py-2.5 mb-4">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-zinc-500">
            Match Rating
          </p>
          <p className="text-[10px] font-semibold text-zinc-400 mt-0.5">
            {role} · {involvement.minutesEstimated ? "~" : ""}
            {involvement.minutesPlayed}&apos; played
            {involvement.minutesEstimated ? " (no lineup submitted)" : ""}
          </p>
        </div>
        <div
          className={`text-3xl font-black tabular-nums leading-none ${RATING_TEXT[ratingTone(rating.rating)]}`}
        >
          {rating.rating.toFixed(1)}
        </div>
      </div>

      <div className="space-y-0.5 border-t border-white/10 pt-2">
        <Contribution label="Baseline" value={6} muted />
        {rating.contributions.map((c) => (
          <Contribution key={c.label} label={c.label} value={c.delta} />
        ))}
        {rating.confidence < 1 && (
          <p className="pt-1 text-[10px] text-zinc-500">
            Scaled to {Math.round(rating.confidence * 100)}% — limited minutes played.
          </p>
        )}
      </div>
    </div>
  );
}

function Contribution({
  label,
  value,
  muted,
}: {
  label: string;
  value: number;
  muted?: boolean;
}) {
  const sign = value > 0 ? "+" : "";
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className={muted ? "text-zinc-500" : "text-zinc-300"}>{label}</span>
      <span
        className={`tabular-nums font-bold ${
          muted ? "text-zinc-500" : value > 0 ? "text-fenrix-volt" : "text-fenrix-crimson"
        }`}
      >
        {muted ? value.toFixed(1) : `${sign}${value.toFixed(1)}`}
      </span>
    </div>
  );
}

function StatTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent: "volt" | "crimson";
}) {
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center">
      <div
        className={`text-2xl font-black tabular-nums ${
          accent === "crimson" && typeof value === "number" && value > 0 ? "text-fenrix-crimson" : "text-fenrix-volt"
        }`}
      >
        {value}
      </div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mt-1">
        {label}
      </div>
    </div>
  );
}
