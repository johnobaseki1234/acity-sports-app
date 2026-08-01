"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Home, Calendar, Trophy, BarChart2, ArrowLeftRight, type LucideIcon } from "lucide-react";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { createClient } from "@/lib/supabase/client";
import { getActiveSeasons } from "@/lib/utils/leagues";

const BASE_ITEMS: { label: string; Icon: LucideIcon; href: string; match: (p: string) => boolean }[] = [
  { label: "Home",      Icon: Home,          href: "/",                    match: (p) => p === "/" },
  { label: "Fixtures",  Icon: Calendar,      href: "/fixtures",            match: (p) => p.startsWith("/fixtures") },
  // Default to the smart /standings index, which resolves the right sport
  // server-agnostically rather than baking basketball into the cold render —
  // a football-only school used to see a basketball table on first paint.
  { label: "Standings", Icon: Trophy,        href: "/standings",           match: (p) => p.startsWith("/standings") },
  { label: "Stats",     Icon: BarChart2,     href: "/leaders",             match: (p) => p.startsWith("/leaders") },
  { label: "Transfers", Icon: ArrowLeftRight, href: "/transfers",          match: (p) => p.startsWith("/transfers") },
];

export default function BottomNav() {
  const pathname = usePathname();
  const { leagueIds } = useLeagueOfInterest();
  const [standingsHref, setStandingsHref] = useState("/standings");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const seasons = await getActiveSeasons(supabase);
      if (cancelled) return;
      // Prefer the league the visitor actually follows; otherwise fall back to
      // the first active season's sport rather than a hardcoded basketball.
      const preferred =
        seasons.find((s) => leagueIds.includes(s.id)) ?? seasons[0];
      if (preferred?.sport?.slug) {
        const q = leagueIds.includes(preferred.id) ? `?season=${preferred.id}` : "";
        setStandingsHref(`/standings/${preferred.sport.slug}${q}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [leagueIds]);

  const ITEMS = BASE_ITEMS.map((item) => (item.label === "Standings" ? { ...item, href: standingsHref } : item));

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/scorer") ||
    pathname.startsWith("/coach") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/onboarding")
  )
    return null;

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 pb-safe">
      <div className="relative mx-3 mb-2 glass-strong rounded-3xl shadow-xl shadow-black/40 overflow-hidden">
        {/* Sharp volt tracking line */}
        <div aria-hidden className="absolute top-0 inset-x-4 h-px bg-fenrix-volt/25" />
        <div className="grid grid-cols-5">
          {ITEMS.map(({ label, Icon, href, match }) => {
            const active = match(pathname);
            return (
              <Link
                key={label}
                href={href}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className="relative flex flex-col items-center justify-center gap-1 min-h-[56px] py-2 transition active:scale-95"
              >
                {active && <span className="absolute top-1.5 h-1 w-8 rounded-full bg-fenrix-volt transition-all" />}
                <Icon
                  className={`h-[22px] w-[22px] transition-all ${
                    active
                      ? "text-fenrix-volt scale-110"
                      : "text-zinc-400 dark:text-zinc-500"
                  }`}
                  strokeWidth={active ? 2.5 : 2}
                />
                <span
                  className={`text-[10px] font-semibold ${
                    active ? "text-fenrix-volt" : "text-zinc-400 dark:text-zinc-500"
                  }`}
                >
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}