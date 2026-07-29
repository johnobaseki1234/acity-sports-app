"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

type Props = {
  /** ISO timestamp the countdown runs to. */
  targetIso: string;
  /** Admin-set headline, e.g. "College tournament kickoff in". */
  label: string;
};

function diffParts(targetMs: number, nowMs: number) {
  const total = Math.max(0, targetMs - nowMs);
  return {
    days: Math.floor(total / 86_400_000),
    hours: Math.floor((total % 86_400_000) / 3_600_000),
    mins: Math.floor((total % 3_600_000) / 60_000),
    secs: Math.floor((total % 60_000) / 1000),
    done: total === 0,
  };
}

/**
 * Homepage marquee countdown — glowing volt-accented bar ticking down to the
 * admin-configured event. Renders nothing once the moment passes (and the
 * parent renders nothing at all when the admin toggle is off, so an inactive
 * countdown never reserves layout space).
 */
export function CountdownBar({ targetIso, label }: Props) {
  const target = new Date(targetIso).getTime();
  // Tick client-side only; before mount show placeholders so SSR and first
  // client render agree (no hydration mismatch, no digit flash).
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (Number.isNaN(target)) return null;
  const parts = now === null ? null : diffParts(target, now);
  if (parts?.done) return null;

  return (
    <div className="relative rounded-2xl border border-fenrix-volt/40 bg-fenrix-charcoal overflow-hidden shadow-[0_0_24px_-6px] shadow-fenrix-volt/30">
      {/* Ambient volt wash */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-14 left-1/4 h-32 w-64 rounded-full bg-fenrix-volt/[0.09] blur-3xl" />
      </div>

      <div className="relative flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 py-3">
        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-black uppercase tracking-widest text-fenrix-volt">
          <Timer className="h-4 w-4 animate-pulse" />
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          <Digit value={parts ? String(parts.days).padStart(2, "0") : "--"} unit="d" />
          <Sep />
          <Digit value={parts ? String(parts.hours).padStart(2, "0") : "--"} unit="h" />
          <Sep />
          <Digit value={parts ? String(parts.mins).padStart(2, "0") : "--"} unit="m" />
          <Sep />
          <Digit value={parts ? String(parts.secs).padStart(2, "0") : "--"} unit="s" />
        </div>
      </div>
    </div>
  );
}

function Digit({ value, unit }: { value: string; unit: string }) {
  return (
    <span className="inline-flex items-baseline gap-0.5 rounded-lg bg-white/5 border border-white/10 px-2 py-1">
      <span className="font-mono text-base sm:text-lg font-black tabular-nums text-white leading-none">{value}</span>
      <span className="text-[9px] font-bold uppercase text-zinc-500">{unit}</span>
    </span>
  );
}

function Sep() {
  return <span className="text-fenrix-volt font-black">:</span>;
}
