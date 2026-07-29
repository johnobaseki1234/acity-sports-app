"use client";

import { useMemo, useState } from "react";
import { ZONE_NAMES, COURT, buildZoneGeometry } from "@/lib/utils/courtZones";
import { computeZoneTelemetry, hasRealZoneData, pct, type ZoneEvent } from "@/lib/utils/singleGameStats";

const VOLT = "#CCFF00";
const CRIMSON = "#E50914";
const NEUTRAL = "#71717a";

function zoneColor(pct: number): string {
  if (pct >= 60) return VOLT;
  if (pct <= 40) return CRIMSON;
  return NEUTRAL;
}

type Zone = ReturnType<typeof buildZoneGeometry>[number] & {
  pct: number;
  made: number;
  missed: number;
  attempts: number;
};

function buildZones(playerId: string, events: readonly ZoneEvent[]): Zone[] {
  const geometry = buildZoneGeometry();
  const tallies = computeZoneTelemetry(playerId, events);
  return geometry.map((g) => {
    const t = tallies[g.index];
    return {
      ...g,
      pct: pct(t.made, t.attempts),
      made: t.made,
      missed: t.attempts - t.made,
      attempts: t.attempts,
    };
  });
}

export function ShotDistribution({
  playerId,
  events,
  showBadge = true,
}: {
  playerId: string;
  events: readonly ZoneEvent[];
  showBadge?: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);

  const zones = useMemo(() => buildZones(playerId, events), [playerId, events]);
  const hasData = hasRealZoneData(zones);

  const active = selected !== null ? zones[selected] : null;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
      <div className="flex items-center justify-between px-4 pt-3">
        <p className="text-xs font-bold uppercase tracking-wider text-zinc-300">
          14-Zone Shot Distribution
        </p>
        {showBadge && (
          <span
            className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
              hasData
                ? "bg-fenrix-volt/15 text-fenrix-volt border border-fenrix-volt/30"
                : "bg-white/5 border border-white/10 text-zinc-500"
            }`}
          >
            {hasData ? "Live Telemetry" : "Awaiting Shots"}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${COURT.width} ${COURT.height}`}
        className="block w-full mt-1"
        role="img"
        aria-label="Basketball court shot distribution across 14 zones"
      >
        <defs>
          <clipPath id="courtClip">
            <rect x="0" y="0" width={COURT.width} height={COURT.height} />
          </clipPath>
        </defs>

        <g clipPath="url(#courtClip)">
          {zones.map((z) => {
            const zoneHasData = z.attempts > 0;
            const isSel = selected === z.index;
            return (
              <path
                key={z.index}
                d={z.path}
                fill={zoneHasData ? zoneColor(z.pct) : "none"}
                fillOpacity={zoneHasData ? 0.32 : 0}
                stroke={isSel ? VOLT : "#ffffff"}
                strokeOpacity={isSel ? 0.9 : 0.12}
                strokeWidth={isSel ? 2 : 1}
                className="cursor-pointer transition-all"
                onClick={() => setSelected(isSel ? null : z.index)}
              />
            );
          })}

          {/* Court markings */}
          <g pointerEvents="none" stroke="#ffffff" strokeOpacity="0.25" fill="none">
            <rect x="1" y="1" width={COURT.width - 2} height={COURT.height - 2} strokeWidth="2" />
            <rect x="175" y="0" width="150" height="175" strokeWidth="1.5" />
            <circle cx={COURT.cx} cy="175" r="55" strokeWidth="1.5" />
            <path d={`M 30 0 L 30 90 A 220 220 0 0 0 470 90 L 470 0`} strokeWidth="1.5" />
            <line x1="220" y1="24" x2="280" y2="24" strokeWidth="2.5" strokeOpacity="0.5" />
            <circle cx={COURT.cx} cy={COURT.cy} r="9" strokeWidth="2" strokeOpacity="0.5" />
          </g>

          {/* Per-zone FG% labels */}
          <g pointerEvents="none">
            {zones.map((z) => {
              if (z.attempts === 0) return null;
              const dim = selected !== null && selected !== z.index;
              return (
                <text
                  key={z.index}
                  x={z.labelX}
                  y={z.labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="13"
                  fontWeight="900"
                  fill="#ffffff"
                  opacity={dim ? 0.3 : 1}
                >
                  {Math.round(z.pct)}%
                </text>
              );
            })}
          </g>

          {/* Empty state — court stays visible, zones stay blank */}
          {!hasData && (
            <g pointerEvents="none">
              <rect
                x={COURT.cx - 95}
                y={COURT.height / 2 - 4}
                width="190"
                height="34"
                rx="17"
                fill="#0D0E10"
                fillOpacity="0.85"
                stroke="#ffffff"
                strokeOpacity="0.12"
              />
              <text
                x={COURT.cx}
                y={COURT.height / 2 + 13}
                textAnchor="middle"
                fontSize="14"
                fontWeight="700"
                fill="#a1a1aa"
              >
                No shot data yet
              </text>
            </g>
          )}
        </g>
      </svg>

      <div className="px-4 pb-4 pt-2">
        {active && active.attempts > 0 ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 border border-white/10 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{active.name}</p>
              <p className="text-[11px] text-zinc-400 tabular-nums">
                {active.made}/{active.attempts} FG
              </p>
            </div>
            <span
              className="text-xl font-black tabular-nums"
              style={{ color: zoneColor(active.pct) }}
            >
              {Math.round(active.pct)}%
            </span>
          </div>
        ) : active ? (
          <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2.5">
            <p className="text-sm font-bold text-white truncate">{active.name}</p>
            <p className="text-[11px] text-zinc-500">No shots from this zone yet</p>
          </div>
        ) : (
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: CRIMSON }} /> Cold
            </span>
            <span>{hasData ? "Tap a zone for detail" : "Shots appear as they are logged"}</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: NEUTRAL }} /> Avg
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: VOLT }} /> Hot
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export { ZONE_NAMES };
