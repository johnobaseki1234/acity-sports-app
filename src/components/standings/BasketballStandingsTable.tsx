import Link from "next/link";
import styles from "@/components/standings/StandingsTable.module.css";
import { RemoteImage } from "@/components/ui/RemoteImage";
import type { Team } from "@/lib/supabase/types";
import type { BasketballRow } from "@/lib/utils/basketballStandings";
import { DEFAULT_ZONES, isZoneBoundary, zoneAt, type QualificationZone } from "@/lib/standings/qualification";

/** Basketball convention: "1.000" for undefeated, otherwise a leading-dot triplet like ".600". */
export function formatWinPct(winPct: number): string {
  const digits = Math.round(winPct * 1000).toString().padStart(3, "0");
  return winPct >= 1 ? "1.000" : `.${digits}`;
}

/** Interactive team cell (routes to the team profile hub). */
export function TeamCell({ team, emphasis }: { team?: Team; emphasis?: boolean }) {
  const badge = team?.logo_url ? (
    <div className="relative h-5 w-5 shrink-0 overflow-hidden rounded bg-white/5">
      <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="20px" />
    </div>
  ) : (
    <span
      className="grid place-items-center h-5 w-5 rounded text-[8px] font-black text-white shrink-0"
      style={{ background: team?.primary_color ?? "#52525b" }}
    >
      {team?.short_name?.slice(0, 2).toUpperCase()}
    </span>
  );
  const label = (
    <span className={`truncate text-[13px] ${emphasis ? "font-black text-white" : "font-semibold text-zinc-200"}`}>
      {team?.name}
    </span>
  );

  if (!team?.slug) {
    return <div className="flex items-center gap-2 min-w-0">{badge}{label}</div>;
  }

  return (
    <Link
      href={`/team/${team.slug}`}
      className="group/team flex items-center gap-2 min-w-0 transition-all duration-200 hover:opacity-100 opacity-90 hover:scale-[1.02] origin-left"
    >
      {badge}
      <span className={`truncate text-[13px] group-hover/team:text-fenrix-volt transition-colors ${emphasis ? "font-black text-white" : "font-semibold text-zinc-200"}`}>
        {team?.name}
      </span>
    </Link>
  );
}

// ─── Basketball NBA/NCAA Record Grid ─────────────────────────────────────────

export function BasketballStandingsTable({
  rows,
  leagueName,
  zones = DEFAULT_ZONES,
}: {
  rows: BasketballRow[];
  leagueName?: string;
  /** Season-configurable playoff cutoff (standings_config.qualification_zones) — defaults to top-4. */
  zones?: QualificationZone[];
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl">
      {leagueName && (
        <div className="sticky left-0 px-3 py-2 border-b border-white/10 bg-white/[0.03]">
          <span className="text-[10px] font-black uppercase tracking-widest text-fenrix-volt">
            {leagueName}
          </span>
        </div>
      )}
      <table className={`${styles.table} w-full min-w-[500px] text-sm`}>
        <thead className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">
          <tr className="border-b border-white/10">
            <th className="pl-3 pr-1 py-2.5 text-left font-black">#</th>
            <th className="px-2 py-2.5 text-left font-black">Team</th>
            <th className="px-2 py-2.5 text-center font-black whitespace-nowrap">W</th>
            <th className="px-2 py-2.5 text-center font-black whitespace-nowrap">L</th>
            <th className="px-2 py-2.5 text-center font-black whitespace-nowrap">WIN%</th>
            <th className="px-2 py-2.5 text-center font-black whitespace-nowrap">GB</th>
            <th className="px-2 py-2.5 text-center font-black whitespace-nowrap">PTS DIFF</th>
            <th className="px-3 py-2.5 text-right font-black whitespace-nowrap">STRK</th>
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {rows.map((row, index) => {
            const isLeader = index === 0;
            const isCutoff = isZoneBoundary(zones, index, rows.length);
            const zone = zoneAt(zones, index);
            return (
              <tr
                key={row.team_id}
                className={`h-11 transition-colors ${isCutoff ? "border-b-2 border-fenrix-volt/30" : "border-b border-white/5"}`}
              >
                <td className="pl-3 pr-1 py-1.5">
                  <span
                    className={`grid place-items-center w-5 h-5 rounded text-[10px] font-black tabular-nums ${
                      isLeader
                        ? "bg-fenrix-volt text-black shadow-sm shadow-fenrix-volt/40"
                        : zone?.tone === "qualify"
                        ? "text-fenrix-volt border border-fenrix-volt/30"
                        : zone?.tone === "playoff"
                        ? "text-sky-400 border border-sky-400/30"
                        : "text-zinc-500"
                    }`}
                  >
                    {index + 1}
                  </span>
                </td>
                <td className="px-2 py-1.5">
                  <TeamCell team={row.team} emphasis={isLeader} />
                </td>
                <td className="px-2 py-1.5 text-center tabular-nums text-sm font-black text-white">{row.won}</td>
                <td className="px-2 py-1.5 text-center tabular-nums text-sm font-bold text-zinc-400">{row.lost}</td>
                <td className="px-2 py-1.5 text-center tabular-nums text-xs font-black text-fenrix-volt">
                  {formatWinPct(row.winPct)}
                </td>
                <td className="px-2 py-1.5 text-center tabular-nums text-xs text-zinc-400">
                  {row.gamesBehind === 0 ? "—" : row.gamesBehind.toFixed(1)}
                </td>
                <td
                  className={`px-2 py-1.5 text-center tabular-nums text-xs font-black ${
                    row.goal_diff > 0
                      ? "text-fenrix-volt"
                      : row.goal_diff < 0
                      ? "text-fenrix-crimson"
                      : "text-zinc-500"
                  }`}
                >
                  {row.goal_diff > 0 ? "+" : ""}
                  {row.goal_diff}
                </td>
                <td className="px-3 py-1.5 text-right">
                  {row.streak ? (
                    <span
                      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                        row.streak.result === "W"
                          ? "bg-fenrix-volt/15 text-fenrix-volt"
                          : "bg-fenrix-crimson/15 text-fenrix-crimson"
                      }`}
                    >
                      {row.streak.result}{row.streak.count}
                    </span>
                  ) : (
                    <span className="text-[10px] text-zinc-600">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
