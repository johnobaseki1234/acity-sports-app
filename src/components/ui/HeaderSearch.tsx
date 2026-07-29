"use client";

import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Search, Trophy, ArrowRight, User, Shield, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { isSeasonLive } from "@/lib/utils/leagues";

type ResultKind = "league" | "team" | "player";

type SearchItem = {
  kind: ResultKind;
  id: string;
  label: string;
  sublabel: string;
  href: string;
};

/**
 * Rendered in this order — the strict Leagues → Teams → Players boundary.
 * One icon system only: Lucide. The previous emoji column duplicated the
 * same three concepts in a second, unstyleable iconography that rendered
 * at a different optical weight from the Lucide glyphs in the rows below.
 */
const SECTIONS: { kind: ResultKind; title: string; Icon: LucideIcon; cap: number }[] = [
  { kind: "league", title: "Leagues", Icon: Trophy, cap: 8 },
  { kind: "team", title: "Teams", Icon: Shield, cap: 10 },
  { kind: "player", title: "Players", Icon: User, cap: 14 },
];

export function HeaderSearch() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [isSearchActive, setIsSearchActive] = useState(false);
  const [query, setQuery] = useState("");
  const [pool, setPool] = useState<SearchItem[]>([]);
  // Portal target: the header's backdrop-blur wrapper is a CSS containing
  // block for `position: fixed` descendants, which would clip this overlay
  // to the header's own height. Rendering into document.body escapes that.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Build the search index from real base tables (not the player_stats view,
  // which PostgREST can't embed a players relationship from — that returned 0).
  useEffect(() => {
    if (!isSearchActive || pool.length > 0) return;

    async function buildIndex() {
      const [players, teams, leagues] = await Promise.all([
        supabase
          .from("players")
          .select("id, name, jersey_number, position, is_active, team:teams(name, short_name)")
          .eq("is_active", true),
        supabase.from("teams").select("id, name, short_name, slug").eq("is_active", true),
        supabase.from("seasons").select("id, name, is_active, end_date, sport:sports(slug, name)").eq("is_active", true),
      ]);

      const items: SearchItem[] = [];

      for (const p of players.data ?? []) {
        const team = (p.team as unknown as { name?: string; short_name?: string } | null) ?? null;
        items.push({
          kind: "player",
          id: p.id,
          label: p.name,
          sublabel: [team?.short_name, p.position && `${p.position}`, p.jersey_number != null && `#${p.jersey_number}`]
            .filter(Boolean)
            .join(" · "),
          href: `/player/${p.id}`,
        });
      }
      for (const t of teams.data ?? []) {
        items.push({ kind: "team", id: t.id, label: t.name, sublabel: t.short_name ?? "", href: `/team/${t.slug}` });
      }
      for (const s of (leagues.data ?? []).filter(isSeasonLive)) {
        const sport = (s.sport as unknown as { slug?: string; name?: string } | null) ?? null;
        items.push({
          kind: "league",
          id: s.id,
          label: s.name,
          sublabel: sport?.name ?? "League",
          href: sport?.slug ? `/standings/${sport.slug}` : "/standings",
        });
      }

      setPool(items);
    }
    buildIndex();
  }, [isSearchActive, pool.length, supabase]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsSearchActive(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Prevent the page behind the fullscreen overlay from scrolling.
  useEffect(() => {
    if (!isSearchActive) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isSearchActive]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const matched = pool
      .filter((item) => item.label.toLowerCase().includes(q) || item.sublabel.toLowerCase().includes(q))
      // Prefix matches first, then alphabetical — keeps the most likely hit on top.
      .sort((a, b) => {
        const ap = a.label.toLowerCase().startsWith(q) ? 0 : 1;
        const bp = b.label.toLowerCase().startsWith(q) ? 0 : 1;
        return ap - bp || a.label.localeCompare(b.label);
      });
    return {
      league: matched.filter((i) => i.kind === "league"),
      team: matched.filter((i) => i.kind === "team"),
      player: matched.filter((i) => i.kind === "player"),
    } satisfies Record<ResultKind, SearchItem[]>;
  }, [query, pool]);

  const total = grouped ? grouped.league.length + grouped.team.length + grouped.player.length : 0;

  function close() {
    setIsSearchActive(false);
    setQuery("");
  }

  function go(item: SearchItem) {
    close();
    router.push(item.href);
  }

  return (
    <>
      {/* Sized identically to the NavigationDrawer trigger (h-10 w-10 /
          rounded-xl) so the two header controls sit on one optical baseline
          instead of one being padding-sized and the other box-sized. */}
      <button
        onClick={() => setIsSearchActive(true)}
        className="fx-icon-btn"
        aria-label="Open global search"
      >
        <Search className="h-5 w-5 stroke-[2.5]" />
      </button>

      {isSearchActive && mounted && createPortal(
        <div className="fixed inset-0 z-[100] bg-fenrix-charcoal p-6 flex flex-col">
          {/* Top layout: input + cancel, side by side */}
          <div className="flex items-center gap-3 shrink-0">
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Leagues, teams, players…"
              className="flex-1 rounded-2xl bg-white/5 border border-[color:var(--fenrix-line)] px-4 py-3 text-sm font-medium text-white placeholder:text-zinc-600 outline-none transition-all duration-150 focus:border-fenrix-volt/40 focus:bg-white/[0.07]"
            />
            <button onClick={close} className="fx-btn fx-btn-sm fx-btn-ghost uppercase tracking-wider">
              Cancel
            </button>
          </div>

          {/* Results */}
          <div className="flex-1 overflow-y-auto mt-6">
            <div className="max-w-2xl mx-auto w-full">
              {query.trim() === "" ? (
                <div className="py-16 text-center">
                  <Users className="h-9 w-9 text-zinc-700 mx-auto mb-3" />
                  <p className="fx-meta">
                    Search the entire network — leagues, teams and players.
                  </p>
                </div>
              ) : total === 0 ? (
                <div className="py-16 text-center fx-meta">
                  No leagues, teams or players matched &ldquo;{query}&rdquo;.
                </div>
              ) : (
                <div className="space-y-6">
                  {SECTIONS.map((section) => {
                    const list = grouped![section.kind].slice(0, section.cap);
                    if (list.length === 0) return null;
                    return (
                      <div key={section.kind}>
                        <div className="flex items-center gap-2.5 mb-2.5 px-1">
                          <section.Icon className="h-3.5 w-3.5 text-fenrix-volt shrink-0" aria-hidden />
                          <h3 className="fx-label">{section.title}</h3>
                          {/* Hairline rule, not a "|" or "·" glyph. */}
                          <span aria-hidden className="fx-rule-x flex-1" />
                          <span className="fx-label-sm tabular-nums">
                            {grouped![section.kind].length}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {list.map((item) => (
                            <ResultRow key={`${item.kind}-${item.id}`} item={item} onSelect={go} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

/** Derived from SECTIONS so section headers and result rows can never
 *  disagree about which glyph represents a kind. */
const KIND_ICON = Object.fromEntries(
  SECTIONS.map((s) => [s.kind, s.Icon])
) as Record<ResultKind, LucideIcon>;

function ResultRow({ item, onSelect }: { item: SearchItem; onSelect: (item: SearchItem) => void }) {
  const Icon = KIND_ICON[item.kind];
  return (
    <button
      onClick={() => onSelect(item)}
      className="fx-surface fx-tap group w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-white/5 hover:border-fenrix-volt/25"
    >
      <div className="flex items-center gap-3 min-w-0">
        {/* One radius step inside the rounded-2xl parent — never two. */}
        <span className="fx-chip group-hover:text-fenrix-volt group-hover:bg-fenrix-volt/10 group-hover:border-fenrix-volt/30 transition-colors text-zinc-400">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <span className="block text-sm font-bold text-white group-hover:text-fenrix-volt transition-colors truncate">
            {item.label}
          </span>
          {item.sublabel && <p className="fx-meta truncate mt-0.5">{item.sublabel}</p>}
        </div>
      </div>
      <ArrowRight className="h-4 w-4 text-zinc-600 group-hover:text-fenrix-volt group-hover:translate-x-0.5 transition-all shrink-0" />
    </button>
  );
}
