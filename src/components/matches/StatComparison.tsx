"use client";

import type { TeamStatGroup, TeamStatRow } from "@/lib/match/teamStats";

/**
 * Shared team-comparison presentation. The Match Center and both match-summary
 * sections render the same bars from the same row descriptors, so a stat can
 * never look different in two places.
 */

/** Horizontal dual-bar comparison: volt for the leading side, tactical grey for trailing. */
export function StatBar({
  label,
  home,
  away,
  format = "num",
  invert = false,
  homeDetail,
  awayDetail,
}: {
  label: string;
  home: number;
  away: number;
  format?: "num" | "pct";
  /** For stats where lower is better (fouls, turnovers) — flips the highlight. */
  invert?: boolean;
  homeDetail?: string;
  awayDetail?: string;
}) {
  const total = home + away;
  const homePct = total > 0 ? (home / total) * 100 : 50;
  const awayPct = 100 - homePct;
  const homeWins = invert ? home < away : home > away;
  const awayWins = invert ? away < home : away > home;

  const fmt = (v: number) => (format === "pct" ? `${v}%` : v.toString());

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs font-bold mb-1.5">
        <span className={`tabular-nums ${homeWins ? "text-fenrix-volt" : "text-zinc-300"}`}>
          {fmt(home)}
          {homeDetail && <span className="ml-1 text-[10px] font-medium text-zinc-500">{homeDetail}</span>}
        </span>
        <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500 text-center">
          {label}
        </span>
        <span className={`tabular-nums ${awayWins ? "text-fenrix-volt" : "text-zinc-300"}`}>
          {awayDetail && <span className="mr-1 text-[10px] font-medium text-zinc-500">{awayDetail}</span>}
          {fmt(away)}
        </span>
      </div>
      <div className="flex h-1.5 rounded-full overflow-hidden bg-white/5">
        <div
          className={`transition-all duration-500 ease-out ${homeWins ? "bg-fenrix-volt" : "bg-zinc-600"}`}
          style={{ width: `${homePct}%` }}
        />
        <div className="w-px bg-fenrix-charcoal" />
        <div
          className={`ml-auto transition-all duration-500 ease-out ${awayWins ? "bg-fenrix-volt" : "bg-zinc-600"}`}
          style={{ width: `${awayPct}%` }}
        />
      </div>
    </div>
  );
}

/**
 * A metric Fenrix does not record yet. Rendered as an explicit, muted note
 * rather than a pair of zeroes, so nobody reads an unmeasured stat as "0".
 */
function UntrackedRow({ label, todo }: { label: string; todo?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-dashed border-white/10 px-3 py-2">
      <div className="min-w-0">
        <div className="text-[10px] font-black uppercase tracking-widest text-zinc-600">{label}</div>
        {todo && <p className="mt-0.5 text-[10px] leading-snug text-zinc-600">{todo}</p>}
      </div>
      <span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-zinc-600">
        Not tracked
      </span>
    </div>
  );
}

export function StatRowView({ row }: { row: TeamStatRow }) {
  if (row.home === null || row.away === null) {
    return <UntrackedRow label={row.label} todo={row.todo} />;
  }
  return (
    <StatBar
      label={row.label}
      home={row.home}
      away={row.away}
      format={row.format}
      invert={row.invert}
      homeDetail={row.homeDetail}
      awayDetail={row.awayDetail}
    />
  );
}

/** Renders grouped comparison rows with a hairline-ruled section heading. */
export function StatGroupList({ groups }: { groups: TeamStatGroup[] }) {
  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <div key={group.title}>
          <div className="mb-3 flex items-center gap-3">
            <p className="fx-label-sm shrink-0">{group.title}</p>
            <span aria-hidden className="fx-rule-x flex-1" />
          </div>
          <div className="space-y-3.5">
            {group.rows.map((row) => (
              <StatRowView key={row.label} row={row} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Shared card shell with the home / title / away header rail. */
export function ComparisonShell({
  homeShort,
  awayShort,
  title,
  children,
}: {
  homeShort?: string;
  awayShort?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl p-5 space-y-5">
      <div className="flex items-center justify-between gap-3 text-xs font-black uppercase tracking-wider">
        <span className="text-white truncate">{homeShort ?? "Home"}</span>
        <span className="shrink-0 text-zinc-600">{title}</span>
        <span className="text-white truncate text-right">{awayShort ?? "Away"}</span>
      </div>
      {children}
    </div>
  );
}
