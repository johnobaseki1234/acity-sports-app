"use client";

import { useMemo } from "react";
import type { Momentum } from "@/lib/match/momentum";

/**
 * MOMENTUM FLOW — the run of play as one shape.
 *
 * Reads a computed {@link Momentum} (cumulative points differential) and draws
 * it as an area curve around a centre line: when home is ahead the band swells
 * upward in Fenrix Volt, when the visitors lead it swells downward in cyan. A
 * 12–0 run reads as a cliff; a see-saw finish reads as a tight zig-zag across
 * the middle. Nothing is smoothed or predicted — every vertex is a real score.
 *
 * Presentation only: all figures arrive from `computeMomentum`, which is unit
 * tested. This component owns geometry, not truth.
 */

const W = 320;
const H = 132;
const MID = H / 2;
const PAD_Y = 12;
/** Never let a 2-point game fill the whole band — keep a sane minimum scale. */
const MIN_SCALE_LEAD = 6;

type Props = {
  momentum: Momentum;
  homeShort: string;
  awayShort: string;
};

type Vertex = { x: number; diff: number };

export function MomentumFlow({ momentum, homeShort, awayShort }: Props) {
  const { points, maxAbsDiff, finalDiff, periodBoundaries } = momentum;

  const geo = useMemo(() => {
    const n = points.length - 1; // segments; guaranteed ≥ 1 by the caller
    const yMax = Math.max(maxAbsDiff, MIN_SCALE_LEAD);
    const scale = (MID - PAD_Y) / yMax;

    const x = (index: number) => (n === 0 ? 0 : (index / n) * W);
    const y = (diff: number) => MID - diff * scale;

    // Densify with exact zero-crossings so the two coloured bands meet cleanly
    // on the centre line instead of overlapping through it.
    const raw: Vertex[] = points.map((p) => ({ x: x(p.index), diff: p.diff }));
    const dense: Vertex[] = [];
    for (let i = 0; i < raw.length; i++) {
      const a = raw[i];
      dense.push(a);
      const b = raw[i + 1];
      if (b && a.diff !== 0 && b.diff !== 0 && Math.sign(a.diff) !== Math.sign(b.diff)) {
        const t = a.diff / (a.diff - b.diff);
        dense.push({ x: a.x + t * (b.x - a.x), diff: 0 });
      }
    }

    const line = dense.map((v, i) => `${i === 0 ? "M" : "L"} ${v.x.toFixed(2)} ${y(v.diff).toFixed(2)}`).join(" ");

    const band = (clamp: (d: number) => number) => {
      const first = dense[0];
      const last = dense[dense.length - 1];
      const top = dense
        .map((v) => `L ${v.x.toFixed(2)} ${y(clamp(v.diff)).toFixed(2)}`)
        .join(" ");
      return `M ${first.x.toFixed(2)} ${MID} ${top} L ${last.x.toFixed(2)} ${MID} Z`;
    };

    return {
      line,
      homeBand: band((d) => Math.max(d, 0)),
      awayBand: band((d) => Math.min(d, 0)),
      lastX: raw[raw.length - 1].x,
      lastY: y(finalDiff),
      boundaries: periodBoundaries.map((b) => ({ ...b, x: x(b.index) })),
    };
  }, [points, maxAbsDiff, finalDiff, periodBoundaries]);

  const leader =
    finalDiff > 0 ? { label: `${homeShort} +${finalDiff}`, tone: "home" as const }
      : finalDiff < 0 ? { label: `${awayShort} +${Math.abs(finalDiff)}`, tone: "away" as const }
        : { label: "Level", tone: "tie" as const };

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Momentum: cumulative points differential across the game, ${
          finalDiff === 0 ? "level" : finalDiff > 0 ? `${homeShort} ahead by ${finalDiff}` : `${awayShort} ahead by ${Math.abs(finalDiff)}`
        }`}
      >
        <defs>
          <linearGradient id="momentum-home" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--fenrix-volt)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--fenrix-volt)" stopOpacity="0.05" />
          </linearGradient>
          <linearGradient id="momentum-away" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--fenrix-cyan)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--fenrix-cyan)" stopOpacity="0.05" />
          </linearGradient>
        </defs>

        {/* Period boundaries — faint verticals so a fan can place a run in Q3. */}
        {geo.boundaries.map((b) => (
          <line
            key={b.period}
            x1={b.x}
            x2={b.x}
            y1={PAD_Y / 2}
            y2={H - PAD_Y / 2}
            stroke="var(--fenrix-line)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
        ))}

        {/* Bands + line */}
        <path d={geo.homeBand} fill="url(#momentum-home)" />
        <path d={geo.awayBand} fill="url(#momentum-away)" />
        <path d={geo.line} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

        {/* Centre line drawn last so it reads as the "level" axis. */}
        <line x1="0" x2={W} y1={MID} y2={MID} stroke="rgba(255,255,255,0.35)" strokeWidth="1" />

        {/* Current-state dot at the live end of the curve. */}
        <circle
          cx={geo.lastX}
          cy={geo.lastY}
          r="3.5"
          fill={leader.tone === "away" ? "var(--fenrix-cyan)" : leader.tone === "home" ? "var(--fenrix-volt)" : "#e4e4e7"}
          stroke="#0D0E10"
          strokeWidth="1.5"
        />
      </svg>

      {/* Legend + current leader */}
      <div className="mt-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
        <span className="inline-flex items-center gap-1.5 text-fenrix-volt">
          <span className="h-2 w-2 rounded-sm bg-fenrix-volt" /> {homeShort} ahead
        </span>
        <span
          className={`tabular-nums ${
            leader.tone === "home" ? "text-fenrix-volt" : leader.tone === "away" ? "text-[color:var(--fenrix-cyan)]" : "text-zinc-400"
          }`}
        >
          {leader.label}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[color:var(--fenrix-cyan)]">
          {awayShort} ahead <span className="h-2 w-2 rounded-sm bg-[color:var(--fenrix-cyan)]" />
        </span>
      </div>
    </div>
  );
}
