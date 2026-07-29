import Link from "next/link";
import { Trophy, Table2, Swords, Medal } from "lucide-react";

export type StageKey = "regular" | "cup" | "super";

type Props = {
  leagueName: string;
  regularHref: string;
  cupHref: string | null;
  superHref: string | null;
  active: StageKey;
};

/**
 * Stage navigation that ties a league season to its embedded knockout stages
 * (Agha Cup, Super Cup) so they read as ONE ACFL competition, not unrelated
 * standalone leagues. A stage with no season yet renders disabled.
 */
export function CompetitionStages({ leagueName, regularHref, cupHref, superHref, active }: Props) {
  const stages: { key: StageKey; label: string; href: string | null; Icon: typeof Trophy }[] = [
    { key: "regular", label: "League", href: regularHref, Icon: Table2 },
    { key: "cup", label: "Agha Cup", href: cupHref, Icon: Swords },
    { key: "super", label: "Super Cup", href: superHref, Icon: Medal },
  ];

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-3">
      <div className="flex items-center gap-1.5 px-1 pb-2 text-[10px] font-black uppercase tracking-widest text-fenrix-volt">
        <Trophy className="h-3.5 w-3.5" /> {leagueName}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {stages.map(({ key, label, href, Icon }) => {
          const isActive = key === active;
          const base = "flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 text-center transition";
          const content = (
            <>
              <Icon className="h-4 w-4" />
              <span className="text-[11px] font-black leading-tight">{label}</span>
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
