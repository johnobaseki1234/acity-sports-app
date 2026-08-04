import Link from "next/link";
import { Trophy, Table2, Swords, Medal, type LucideIcon } from "lucide-react";
import { stageLabel } from "@/lib/competitions/labels";
import type { CompetitionStage } from "@/lib/supabase/types";

type StageTab = { key: CompetitionStage; href: string | null };

type Props = {
  leagueName: string;
  /** Every stage this competition runs, League first, already ordered. */
  tabs: StageTab[];
  active: CompetitionStage;
};

const STAGE_ICON: Record<CompetitionStage, LucideIcon> = {
  league: Table2,
  cup: Swords,
  fa_cup: Swords,
  champions_league: Trophy,
  super_cup: Medal,
};

// Tailwind can't build class names dynamically — enumerate the grid widths.
const GRID_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
};

/**
 * Stage navigation for a single-season competition (phase-bt): the league and
 * its cup stages are ONE season record, and these tabs move between its
 * surfaces (standings ↔ brackets). A stage with nothing drawn yet renders
 * disabled.
 */
export function CompetitionStages({ leagueName, tabs, active }: Props) {
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-3">
      <div className="flex items-center gap-1.5 px-1 pb-2 text-[10px] font-black uppercase tracking-widest text-fenrix-volt">
        <Trophy className="h-3.5 w-3.5" /> {leagueName}
      </div>
      <div className={`grid ${GRID_COLS[tabs.length] ?? "grid-cols-3"} gap-1.5`}>
        {tabs.map(({ key, href }) => {
          const Icon = STAGE_ICON[key];
          const isActive = key === active;
          const base = "flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 text-center transition";
          const content = (
            <>
              <Icon className="h-4 w-4" />
              <span className="text-[11px] font-black leading-tight">{stageLabel(key)}</span>
            </>
          );
          if (!href) {
            return (
              <div key={key} className={`${base} bg-white/[0.02] text-zinc-600 cursor-not-allowed`}>
                {content}
                <span className="text-[8px] font-bold uppercase tracking-wider text-zinc-700">Not yet</span>
              </div>
            );
          }
          return (
            <Link
              key={key}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`${base} ${isActive ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25" : "bg-white/5 text-zinc-300 hover:bg-white/10"}`}
            >
              {content}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
