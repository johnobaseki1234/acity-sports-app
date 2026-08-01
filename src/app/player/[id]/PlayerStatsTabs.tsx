"use client";

import { useState } from "react";
import Link from "next/link";
import { Columns2, CalendarClock } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { ShotDistribution } from "@/components/matches/ShotDistribution";
import type { ZoneEvent } from "@/lib/utils/singleGameStats";
import type { PlayerMatchLogRow } from "@/lib/stats/playerMatchLog";

/** One profile metric: value plus an optional annotation (league rank / qualifying note). */
export type StatLine = {
  label: string;
  value: number | string;
  sub?: string;
};

export type SportStatBlock = {
  sportSlug: string;
  sportName: string;
  sportIcon: string;
  teamName: string;
  playerId: string;
  stats: StatLine[];
  appearances: number;
  zoneEvents: ZoneEvent[];
  matchLog: PlayerMatchLogRow[];
};

export function PlayerStatsTabs({ blocks }: { blocks: SportStatBlock[] }) {
  const [active, setActive] = useState(0);

  if (blocks.length === 0) {
    return (
      <p className="text-zinc-400 text-sm text-center py-10">
        No league or match data for this player yet.
      </p>
    );
  }

  const block = blocks[active] ?? blocks[0];
  const basketball = blocks.find((b) => b.sportSlug === "basketball");
  const football = blocks.find((b) => b.sportSlug === "football");
  const isDualSport = !!basketball && !!football;

  return (
    <div>
      {/* Tabs — only shown for multi-sport athletes */}
      {blocks.length > 1 && (
        <div className="flex gap-2 mb-6 overflow-x-auto scrollbar-hide">
          {blocks.map((b, i) => (
            <button
              key={b.sportSlug + i}
              onClick={() => setActive(i)}
              className={`shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                i === active
                  ? "bg-fenrix-volt text-black"
                  : "bg-white/5 text-zinc-300 hover:bg-white/10"
              }`}
            >
              <SportIcon slug={b.sportSlug} className="h-4 w-4" /> {b.sportName}
            </button>
          ))}
        </div>
      )}

      <h2 className="flex items-center gap-2 text-xl font-bold text-white mb-1">
        <SportIcon slug={block.sportSlug} className="h-5 w-5 text-fenrix-volt" /> {block.sportName}{" "}
        {block.sportSlug === "basketball" ? "Game Averages" : block.sportSlug === "football" ? "Season Totals" : "Statistics"}
      </h2>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-500 mb-4">
        {block.teamName && <span>{block.teamName}</span>}
        {block.teamName && block.appearances > 0 && <span aria-hidden className="fx-dot" />}
        {block.appearances > 0 && (
          <span className="font-semibold text-zinc-300">
            {block.appearances} appearance{block.appearances === 1 ? "" : "s"}
          </span>
        )}
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-8">
        {block.stats.map((stat) => (
          <div
            key={stat.label}
            className="bg-white/5 p-4 rounded-xl text-center border border-white/10"
          >
            <div className="text-2xl font-black text-white tabular-nums">{stat.value}</div>
            <div className="text-xs text-zinc-400 font-medium uppercase tracking-wider mt-1">
              {stat.label}
            </div>
            {stat.sub && (
              <div className="text-[10px] font-bold text-fenrix-volt mt-1.5 tracking-wide">
                {stat.sub}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Dual-sport athletes: clean side-by-side comparative table —
          basketball game averages against football season totals. */}
      {isDualSport && (
        <div className="mb-8 overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/70">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/10 bg-white/[0.03]">
            <Columns2 className="h-4 w-4 text-fenrix-volt" strokeWidth={2.25} />
            <h3 className="text-xs font-black uppercase tracking-wider text-zinc-200">
              Multi-Sport Comparison
            </h3>
          </div>
          <div className="grid grid-cols-2 divide-x divide-white/10">
            <ComparisonColumn title="Basketball · Averages" block={basketball} />
            <ComparisonColumn title="Football · Totals" block={football} />
          </div>
        </div>
      )}

      {/* Season-long shot telemetry — aggregated across every logged game */}
      {block.sportSlug === "basketball" && (
        <div className="mb-8">
          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">
            Season Shot Chart
          </p>
          <ShotDistribution playerId={block.playerId} events={block.zoneEvents} showBadge={false} />
        </div>
      )}

      <div className="bg-zinc-900/70 border border-white/10 rounded-xl p-4 sm:p-6">
        <h3 className="flex items-center gap-2 text-lg font-bold mb-4 text-white border-b border-white/10 pb-2">
          <CalendarClock className="h-4 w-4 text-fenrix-volt" /> Match Log
        </h3>
        {block.matchLog.length === 0 ? (
          <p className="text-zinc-400 text-sm">No matches logged for this sport yet.</p>
        ) : (
          <ul className="space-y-2">
            {block.matchLog.map((m) => (
              <li key={m.matchId}>
                <Link
                  href={`/match/${m.matchId}?fromPlayer=1`}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 transition hover:border-fenrix-volt/40 hover:bg-white/[0.06]"
                >
                  {m.result && (
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] font-black ${
                        m.result === "W"
                          ? "bg-fenrix-volt/15 text-fenrix-volt"
                          : m.result === "L"
                            ? "bg-fenrix-crimson/15 text-fenrix-crimson"
                            : "bg-white/10 text-zinc-300"
                      }`}
                      aria-label={m.result === "W" ? "Win" : m.result === "L" ? "Loss" : "Draw"}
                    >
                      {m.result}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-bold text-white">vs {m.opponentShort}</span>
                      {m.scoreline && (
                        <span className="truncate font-mono text-[11px] text-zinc-400">{m.scoreline}</span>
                      )}
                    </div>
                    {m.contribution && (
                      <div className="mt-0.5 text-xs font-semibold text-fenrix-volt">{m.contribution}</div>
                    )}
                  </div>
                  {m.date && (
                    <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">
                      {new Date(m.date).toLocaleDateString("en-GH", { month: "short", day: "numeric" })}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ComparisonColumn({ title, block }: { title: string; block: SportStatBlock }) {
  return (
    <div>
      <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5">
        <SportIcon slug={block.sportSlug} className="h-3.5 w-3.5 text-fenrix-volt shrink-0" />
        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400 truncate">{title}</span>
      </div>
      <div className="divide-y divide-white/5">
        {block.stats.map((stat) => (
          <div key={stat.label} className="flex items-center justify-between gap-2 px-4 py-2">
            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">{stat.label}</span>
            <span className="text-sm font-black text-white tabular-nums">{stat.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
