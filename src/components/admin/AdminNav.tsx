"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Shield, UserRound, CalendarRange, Swords, Trophy, Network, Megaphone, ArrowLeftRight, UploadCloud, Inbox, RotateCcw, ScrollText, Sparkles, UserCheck, type LucideIcon } from "lucide-react";

type NavItem = { href: string; label: string; Icon: LucideIcon; danger?: boolean };

/**
 * Admin nav grouped into labelled sections instead of 12 identically-weighted
 * items in one horizontal scroll (audit M9). The destructive Season Reset is
 * pushed to its own trailing group with a crimson treatment so it can never be
 * mistaken for — or fat-fingered next to — a routine tool like Leads.
 */
const DASHBOARD: NavItem = { href: "/admin", label: "Dashboard", Icon: LayoutDashboard };

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Roster",
    items: [
      { href: "/admin/teams", label: "Teams", Icon: Shield },
      { href: "/admin/players", label: "Players", Icon: UserRound },
    ],
  },
  {
    label: "Competitions",
    items: [
      { href: "/admin/seasons", label: "Seasons", Icon: CalendarRange },
      { href: "/admin/matches", label: "Matches", Icon: Swords },
      { href: "/admin/tournaments", label: "Brackets", Icon: Trophy },
      { href: "/admin/transfers", label: "Transfers", Icon: ArrowLeftRight },
    ],
  },
  {
    label: "Content",
    items: [
      { href: "/admin/content", label: "Content", Icon: Megaphone },
      { href: "/admin/sponsors", label: "Sponsors", Icon: Sparkles },
      { href: "/admin/leads", label: "Leads", Icon: Inbox },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/admin/import", label: "Import", Icon: UploadCloud },
      { href: "/admin/network", label: "Network", Icon: Network },
      { href: "/admin/users", label: "Users", Icon: UserCheck },
      { href: "/admin/audit", label: "Audit Log", Icon: ScrollText },
    ],
  },
  {
    label: "Danger",
    items: [{ href: "/admin/reset", label: "Season Reset", Icon: RotateCcw, danger: true }],
  },
];

export function AdminNav() {
  const pathname = usePathname();

  const renderItem = ({ href, label, Icon, danger }: NavItem) => {
    const isActive = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
    const skin = isActive
      ? danger
        ? "bg-fenrix-crimson text-white shadow-md shadow-fenrix-crimson/25"
        : "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
      : danger
        ? "text-fenrix-crimson hover:bg-fenrix-crimson/10"
        : "text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/5";
    return (
      <Link
        key={href}
        href={href}
        className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold transition-all duration-300 ${skin}`}
      >
        <Icon className="h-4 w-4" strokeWidth={2.25} />
        {label}
      </Link>
    );
  };

  return (
    <nav className="sticky top-16 z-30 glass border-x-0 border-t-0">
      <div className="max-w-5xl mx-auto px-4 sm:px-5 flex items-center gap-2 overflow-x-auto scrollbar-hide py-2.5">
        {renderItem(DASHBOARD)}
        {GROUPS.map((group) => (
          <div key={group.label} className="flex shrink-0 items-center gap-2">
            {/* Section divider + label so the rail reads as grouped sections. */}
            <span aria-hidden className="h-6 w-px shrink-0 bg-white/10" />
            <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-zinc-500">
              {group.label}
            </span>
            {group.items.map(renderItem)}
          </div>
        ))}
      </div>
    </nav>
  );
}
