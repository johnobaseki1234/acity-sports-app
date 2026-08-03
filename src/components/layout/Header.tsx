"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { HeaderSearch } from "@/components/ui/HeaderSearch";
import { NavigationDrawer } from "@/components/layout/NavigationDrawer";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { createClient } from "@/lib/supabase/client";
import { getActiveSeasons } from "@/lib/utils/leagues";

const NAV = [
  { label: "Home",      href: "/",           match: (p: string) => p === "/" },
  { label: "Fixtures",  href: "/fixtures",   match: (p: string) => p.startsWith("/fixtures") },
  { label: "Standings", href: "/standings/basketball", match: (p: string) => p.startsWith("/standings") },
  { label: "Stats",     href: "/leaders",    match: (p: string) => p.startsWith("/leaders") },
  { label: "Transfers", href: "/transfers",  match: (p: string) => p.startsWith("/transfers") },
];

export default function Header() {
  const pathname = usePathname();
  const { leagueIds } = useLeagueOfInterest();
  const [standingsHref, setStandingsHref] = useState("/standings/basketball");

  useEffect(() => {
    if (leagueIds.length === 0) return;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const seasons = await getActiveSeasons(supabase);
      if (cancelled) return;
      const preferred = seasons.find((s) => leagueIds.includes(s.id));
      if (preferred?.sport?.slug) {
        setStandingsHref(`/standings/${preferred.sport.slug}?season=${preferred.id}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [leagueIds]);

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/scorer") ||
    pathname.startsWith("/coach") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/onboarding")
  )
    return null;

  return (
    <header className="sticky top-0 z-40 w-full">
      <div className="relative glass-strong border-x-0 border-t-0">
        {/* Sharp volt tracking line */}
        <div aria-hidden className="absolute bottom-0 inset-x-0 h-px bg-fenrix-volt/25" />
        <div className="max-w-5xl mx-auto px-4 sm:px-5 h-16 flex items-center justify-between gap-4">
          {/* Brand lockup */}
          <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
            <span className="grid place-items-center h-10 w-10 rounded-2xl bg-black shadow-lg shadow-fenrix-volt/10 transition-transform group-active:scale-95 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/fenrix-logo.png" alt="FENRIX" className="h-full w-full object-cover" />
            </span>
            <span className="leading-tight">
              <span className="block font-extrabold tracking-tight text-[15px] text-white">
                FEN<span className="text-fenrix-volt">RIX</span>
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                The Collegiate Sports OS
              </span>
            </span>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-1">
            {NAV.map((item) => {
              const active = item.match(pathname);
              const href = item.label === "Standings" ? standingsHref : item.href;
              return (
                <Link
                  key={item.label}
                  href={href}
                  className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-all duration-300 ${
                    active
                      ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
                      : "text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Embedded Live Multi-Sport Stats Search Trigger Component */}
            <HeaderSearch />

            <NotificationBell />

            {/* Right-hand drawer trigger — panel slides in from the right edge */}
            <NavigationDrawer />
          </div>
        </div>
      </div>
    </header>
  );
}