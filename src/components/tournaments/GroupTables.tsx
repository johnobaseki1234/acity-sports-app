import Link from "next/link";
import type { Team } from "@/lib/supabase/types";

/** Structural shape of a computeStandings() row, plus the resolved team. */
export type GroupRow = {
  team_id: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goal_diff: number;
  points: number;
  team?: Team;
};

export type GroupTable = {
  label: string;
  rows: GroupRow[];
  /** How many from each group advance — rows above this line are highlighted. */
  qualifiers: number;
};

/**
 * FA Cup group standings — one table per group, top N highlighted as
 * qualifiers. Deliberately lighter than the full league table (no form guide,
 * no goals-for/against split on mobile): a 3-team group over 2 games doesn't
 * carry enough data for that to be meaningful.
 */
export function GroupTables({ groups }: { groups: GroupTable[] }) {
  if (groups.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {groups.map((g) => (
        <div key={g.label} className="rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl overflow-hidden">
          <div className="px-3 py-2 bg-white/[0.03] border-b border-white/10">
            <p className="text-[11px] font-black uppercase tracking-widest text-fenrix-volt">Group {g.label}</p>
          </div>
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-wider text-zinc-500 border-b border-white/5">
              <tr>
                <th className="pl-3 pr-1 py-2 text-left font-black w-6">#</th>
                <th className="px-2 py-2 text-left font-black">Team</th>
                <th className="px-1.5 py-2 text-center font-black">P</th>
                <th className="px-1.5 py-2 text-center font-black">W</th>
                <th className="px-1.5 py-2 text-center font-black">D</th>
                <th className="px-1.5 py-2 text-center font-black">L</th>
                <th className="px-1.5 py-2 text-center font-black">GD</th>
                <th className="px-3 py-2 text-center font-black text-fenrix-volt">PTS</th>
              </tr>
            </thead>
            <tbody className="text-zinc-300">
              {g.rows.map((row, i) => {
                const qualifies = i < g.qualifiers;
                return (
                  <tr
                    key={row.team_id}
                    className={`h-9 ${
                      i === g.qualifiers - 1 && g.rows.length > g.qualifiers
                        ? "border-b-2 border-fenrix-volt/30"
                        : "border-b border-white/5"
                    } ${qualifies ? "bg-fenrix-volt/[0.05]" : ""}`}
                  >
                    <td className="pl-3 pr-1 py-1.5">
                      <span
                        className={`grid place-items-center w-5 h-5 rounded text-[10px] font-black tabular-nums ${
                          qualifies ? "text-fenrix-volt border border-fenrix-volt/30" : "text-zinc-500"
                        }`}
                      >
                        {i + 1}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">
                      {row.team?.slug ? (
                        <Link href={`/team/${row.team.slug}`} className="font-bold text-white hover:text-fenrix-volt transition-colors">
                          {row.team?.name ?? "—"}
                        </Link>
                      ) : (
                        <span className="font-bold text-white">{row.team?.name ?? "—"}</span>
                      )}
                    </td>
                    <td className="px-1.5 py-1.5 text-center tabular-nums text-xs">{row.played}</td>
                    <td className="px-1.5 py-1.5 text-center tabular-nums text-xs font-bold text-zinc-200">{row.won}</td>
                    <td className="px-1.5 py-1.5 text-center tabular-nums text-xs">{row.drawn}</td>
                    <td className="px-1.5 py-1.5 text-center tabular-nums text-xs">{row.lost}</td>
                    <td
                      className={`px-1.5 py-1.5 text-center tabular-nums text-xs font-black ${
                        row.goal_diff > 0 ? "text-fenrix-volt" : row.goal_diff < 0 ? "text-fenrix-crimson" : "text-zinc-500"
                      }`}
                    >
                      {row.goal_diff > 0 ? "+" : ""}
                      {row.goal_diff}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <span className="text-sm font-black tabular-nums text-white">{row.points}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
