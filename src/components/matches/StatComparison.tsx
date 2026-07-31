"use client";

import type { TeamStatGroup, TeamStatRow } from "@/lib/match/teamStats";

/**
 * Shared head-to-head presentation for the Match Center and both match
 * reports, so a statistic can never look different in two places.
 *
 * Design rules enforced here (FENRIX Charter):
 *   • `fx-surface` is the only card recipe — no hand-rolled bg/border pairs.
 *   • `fx-rule-x` / `fx-rule-y` are the only dividers — never a "|" or "·"
 *     text glyph doing a border's job.
 *   • Volt is the home side's accent, cyan the away side's. Two teams both
 *     lighting up volt made a head-to-head board unreadable at a glance.
 *   • Everything is flow layout — no fixed heights, no absolute positioning,
 *     so a long label grows the row instead of colliding with its neighbours.
 */

/** Fill anchored to the centre line, growing outwards. */
type Side = "home" | "away";

/**
 * Bar geometry. Two different scales, because one of them was lying:
 *
 *   • Counting stats (shots, tackles) use each side's SHARE OF THE TOTAL, so
 *     the two halves read proportionally against each other.
 *   • Percentage stats (FG%, 3PT%) use the value against 100. Scaling 80% vs
 *     75% by share-of-total rendered them as 51.6% / 48.4% — a five-point gap
 *     flattened into a near-dead-heat.
 *
 * When both sides are zero the track stays EMPTY. The previous implementation
 * fell back to 50/50, so "0 Clearances vs 0 Clearances" drew two half-full
 * bars that read as a measured even split rather than no data at all.
 */
function fillPercents(home: number, away: number, format: "num" | "pct") {
  if (format === "pct") {
    return { home: clamp(home), away: clamp(away) };
  }
  const total = home + away;
  if (total <= 0) return { home: 0, away: 0 };
  return { home: (home / total) * 100, away: (away / total) * 100 };
}

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/**
 * Symmetric head-to-head bar:
 *   [home value] [bar filling leftwards] │ [bar filling rightwards] [away value]
 *
 * The home fill is pinned to the right edge of its track (`ml-auto`) so it
 * grows towards the LEFT away from the centre rule; the away fill is pinned
 * left (`mr-auto`) and grows RIGHT. Both start at the same centre line, which
 * is what makes the two sides comparable at a glance.
 */
export function SplitStatBar({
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
  /** Lower is better (fouls, turnovers) — flips which side is highlighted. */
  invert?: boolean;
  homeDetail?: string;
  awayDetail?: string;
}) {
  const fill = fillPercents(home, away, format);
  const homeWins = invert ? home < away : home > away;
  const awayWins = invert ? away < home : away > home;

  const fmt = (v: number) => (format === "pct" ? `${v}%` : v.toString());

  return (
    <div className="flex w-full flex-col gap-y-1.5">
      <p className="text-center text-[10px] font-bold uppercase tracking-wider text-zinc-500">
        {label}
      </p>

      <div className="grid grid-cols-[2.75rem_1fr_auto_1fr_2.75rem] items-center gap-x-2">
        <ValueCell value={fmt(home)} detail={homeDetail} side="home" winning={homeWins} align="right" />

        <Track>
          <Fill percent={fill.home} side="home" winning={homeWins} anchor="ml-auto" />
        </Track>

        {/* Structural hairline, not a glyph — the fixed centre both bars grow from. */}
        <span aria-hidden className="fx-rule-y h-3" />

        <Track>
          <Fill percent={fill.away} side="away" winning={awayWins} anchor="mr-auto" />
        </Track>

        <ValueCell value={fmt(away)} detail={awayDetail} side="away" winning={awayWins} align="left" />
      </div>
    </div>
  );
}

function Track({ children }: { children: React.ReactNode }) {
  return <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/5">{children}</div>;
}

function Fill({
  percent,
  side,
  winning,
  anchor,
}: {
  percent: number;
  side: Side;
  winning: boolean;
  anchor: "ml-auto" | "mr-auto";
}) {
  const tone = winning
    ? side === "home"
      ? "bg-fenrix-volt"
      : "bg-[color:var(--fenrix-cyan)]"
    : "bg-zinc-600";
  // rounded-full on the OUTER end only, so the centre edge stays flush against
  // the rule and both bars visually originate from the same line.
  const cap = side === "home" ? "rounded-l-full" : "rounded-r-full";
  return (
    <div
      className={`h-full ${anchor} ${cap} ${tone} transition-[width] duration-500 ease-out`}
      style={{ width: `${percent}%` }}
    />
  );
}

function ValueCell({
  value,
  detail,
  side,
  winning,
  align,
}: {
  value: string;
  detail?: string;
  side: Side;
  winning: boolean;
  align: "left" | "right";
}) {
  const tone = winning
    ? side === "home"
      ? "text-fenrix-volt"
      : "text-[color:var(--fenrix-cyan)]"
    : "text-zinc-300";
  return (
    <div className={`min-w-0 ${align === "right" ? "text-right" : "text-left"}`}>
      <div className={`text-xs font-bold tabular-nums leading-tight ${tone}`}>{value}</div>
      {detail && (
        <div className="text-[9px] font-medium tabular-nums leading-tight text-zinc-600">{detail}</div>
      )}
    </div>
  );
}

/**
 * A metric Fenrix does not record yet. Rendered as an explicit, muted note
 * rather than a pair of zeroes, so nobody reads an unmeasured stat as "0".
 */
function UntrackedRow({ label, todo }: { label: string; todo?: string }) {
  return (
    <div className="flex w-full items-start justify-between gap-3 rounded-xl border border-dashed border-[color:var(--fenrix-line)] px-3 py-2">
      <div className="min-w-0">
        <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-600">{label}</div>
        {todo && <p className="mt-0.5 text-[10px] leading-snug text-zinc-600">{todo}</p>}
      </div>
      <span className="shrink-0 rounded-lg bg-white/5 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-600">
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
    <SplitStatBar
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

/** Grouped comparison rows under a hairline-ruled section heading. */
export function StatGroupList({ groups }: { groups: TeamStatGroup[] }) {
  return (
    <div className="flex w-full flex-col gap-y-6 md:gap-y-8">
      {groups.map((group) => (
        <Block key={group.title} title={group.title}>
          <div className="flex w-full flex-col gap-y-4">
            {group.rows.map((row) => (
              <StatRowView key={row.label} row={row} />
            ))}
          </div>
        </Block>
      ))}
    </div>
  );
}

/** Section heading + hairline rule. The only sub-section wrapper. */
export function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex w-full flex-col gap-y-3">
      <div className="flex items-center gap-x-3">
        <p className="shrink-0 text-xs font-bold uppercase tracking-wider text-zinc-300">{title}</p>
        <span aria-hidden className="fx-rule-x flex-1" />
      </div>
      {children}
    </section>
  );
}

/**
 * The card shell for every panel in the match centre: one recipe, one header
 * rail. The score is deliberately absent — the scoreboard above the tabs
 * already states it, and repeating it inside each panel was pure noise.
 */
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
    <div className="fx-surface flex w-full flex-col gap-y-5 p-5">
      <div className="flex items-center justify-between gap-x-3">
        <span className="min-w-0 flex-1 truncate text-xs font-bold uppercase tracking-wider text-fenrix-volt">
          {homeShort ?? "Home"}
        </span>
        <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-zinc-500">
          {title}
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-xs font-bold uppercase tracking-wider text-[color:var(--fenrix-cyan)]">
          {awayShort ?? "Away"}
        </span>
      </div>
      {children}
    </div>
  );
}

/**
 * home · label · away report line, for figures that read better as a table
 * than as a bar (quarter scores, goals by half).
 */
export function ReportRow({
  label,
  home,
  away,
  homeSub,
  awaySub,
  lowerIsBetter = false,
}: {
  label: string;
  home: number | string;
  away: number | string;
  homeSub?: string;
  awaySub?: string;
  lowerIsBetter?: boolean;
}) {
  const hn = typeof home === "number" ? home : null;
  const an = typeof away === "number" ? away : null;
  const homeWins = hn !== null && an !== null && (lowerIsBetter ? hn < an : hn > an);
  const awayWins = hn !== null && an !== null && (lowerIsBetter ? an < hn : an > hn);

  return (
    <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-x-3 border-b border-[color:var(--fenrix-line)] py-2 last:border-0">
      <div
        className={`min-w-0 text-left text-sm font-bold tabular-nums ${
          homeWins ? "text-fenrix-volt" : "text-zinc-200"
        }`}
      >
        {home}
        {homeSub && <span className="ml-1.5 text-[10px] font-medium text-zinc-500">{homeSub}</span>}
      </div>
      <div className="shrink-0 text-center text-[10px] font-bold uppercase tracking-wider text-zinc-500">
        {label}
      </div>
      <div
        className={`min-w-0 text-right text-sm font-bold tabular-nums ${
          awayWins ? "text-[color:var(--fenrix-cyan)]" : "text-zinc-200"
        }`}
      >
        {awaySub && <span className="mr-1.5 text-[10px] font-medium text-zinc-500">{awaySub}</span>}
        {away}
      </div>
    </div>
  );
}
