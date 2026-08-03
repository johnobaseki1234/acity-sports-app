"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Menu,
  X,
  Trophy,
  Star,
  GraduationCap,
  CalendarDays,
  PlayCircle,
  Rocket,
  Sparkles,
  HelpCircle,
  ShieldCheck,
  FileText,
  Lock,
  ChevronDown,
  Loader2,
  Download,
  type LucideIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getActiveSeasons } from "@/lib/utils/leagues";
import { useFollowedEntities } from "@/hooks/useFollowedEntities";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { useModalA11y } from "@/hooks/useModalA11y";
import { downloadMatchesIcs } from "@/lib/utils/calendarExport";
import { DemoRequestModal } from "@/components/layout/DemoRequestModal";
import type { Match } from "@/lib/supabase/types";

type LeagueSummary = { leagueCount: number; teamCount: number; matchCount: number; sportCount: number; soloName: string | null };

/**
 * Left-hand slide-in nav drawer — personalization, media utilities, growth,
 * and settings. Deliberately does NOT repeat Home/Fixtures/Standings/Stats/
 * Transfers (those live in the header/bottom nav already).
 */
export function NavigationDrawer() {
  const [open, setOpen] = useState(false);
  const [showDemoModal, setShowDemoModal] = useState(false);
  const [summary, setSummary] = useState<LeagueSummary | null>(null);
  const [downloadingCal, setDownloadingCal] = useState(false);
  const [panels, setPanels] = useState<Record<string, boolean>>({});
  // Portal target: the header's backdrop-blur wrapper is a CSS containing
  // block for `position: fixed` descendants, which would clip the overlay
  // and panel to the header's own height. Rendering into document.body
  // escapes that entirely. Guarded for SSR (document doesn't exist there).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const { follows } = useFollowedEntities();
  const { leagueIds } = useLeagueOfInterest();

  const followedTeams = follows.filter((f) => f.entity_type === "team").length;
  const followedPlayers = follows.filter((f) => f.entity_type === "player").length;

  // Body scroll lock while the drawer is open. Escape-to-close and the
  // keyboard focus trap are the shared dialog contract — see useModalA11y.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const panelRef = useRef<HTMLDivElement>(null);
  useModalA11y(panelRef, open, () => setOpen(false));

  // Live league summary — real numbers, fetched lazily on first open.
  useEffect(() => {
    if (!open || summary) return;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const seasons = await getActiveSeasons(supabase);
      if (cancelled || seasons.length === 0) {
        if (!cancelled) setSummary({ leagueCount: 0, teamCount: 0, matchCount: 0, sportCount: 0, soloName: null });
        return;
      }
      const seasonIds = seasons.map((s) => s.id);
      const [{ count: teamCount }, { count: matchCount }] = await Promise.all([
        supabase.from("season_teams").select("team_id", { count: "exact", head: true }).in("season_id", seasonIds),
        supabase.from("matches").select("id", { count: "exact", head: true }).in("season_id", seasonIds),
      ]);
      if (cancelled) return;
      const sportSlugs = new Set(seasons.map((s) => s.sport?.slug).filter(Boolean));
      setSummary({
        leagueCount: seasons.length,
        teamCount: teamCount ?? 0,
        matchCount: matchCount ?? 0,
        sportCount: sportSlugs.size,
        soloName: seasons.length === 1 ? seasons[0].name : null,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [open, summary]);

  function togglePanel(key: string) {
    setPanels((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleDownloadCalendar() {
    setDownloadingCal(true);
    const supabase = createClient();
    const cutoff = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    const { data } = await supabase
      .from("matches")
      .select(`
        *,
        home_team:teams!matches_home_team_id_fkey(*),
        away_team:teams!matches_away_team_id_fkey(*),
        season:seasons(*, sport:sports(*))
      `)
      .eq("status", "scheduled")
      .lte("scheduled_at", cutoff)
      .order("scheduled_at", { ascending: true })
      .limit(200);
    setDownloadingCal(false);
    downloadMatchesIcs((data ?? []) as Match[]);
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        className="fx-icon-btn"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open && mounted && createPortal(
        <>
          <div
            aria-hidden
            onClick={() => setOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 animate-in fade-in duration-200"
          />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            tabIndex={-1}
            className="fixed inset-y-0 right-0 z-50 w-[85vw] max-w-[320px] bg-fenrix-charcoal/95 backdrop-blur-xl border-l border-[color:var(--fenrix-line)] shadow-2xl overflow-y-auto animate-in slide-in-from-right duration-300 ease-in-out outline-none"
          >
            {/* Close */}
            <div className="flex justify-end p-3">
              <button
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="fx-icon-btn"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="px-4 pb-6 space-y-6">
              {/* ── SECTION 1: Live league summary ── */}
              <div className="fx-surface-volt p-4">
                <div className="flex items-center gap-2 text-sm font-black text-white">
                  <Trophy className="h-4 w-4 text-fenrix-volt shrink-0" />
                  <span className="truncate">
                    {summary === null
                      ? "Loading network…"
                      : summary.soloName ?? (summary.leagueCount > 0 ? "Fenrix Network" : "No active leagues yet")}
                  </span>
                </div>
                {summary && summary.leagueCount > 0 && (
                  /* Metadata run built from real elements + hairline dots, not
                     a "·" string. Wraps cleanly and can never orphan a glyph. */
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    {[
                      summary.leagueCount > 1 && `${summary.leagueCount} Leagues`,
                      `${summary.teamCount} Teams`,
                      `${summary.matchCount} Matches`,
                      `${summary.sportCount} Sport${summary.sportCount === 1 ? "" : "s"}`,
                    ]
                      .filter(Boolean)
                      .map((part, i) => (
                        <span key={part as string} className="flex items-center gap-2">
                          {i > 0 && <span aria-hidden className="fx-dot" />}
                          <span className="fx-meta text-zinc-400">{part}</span>
                        </span>
                      ))}
                  </div>
                )}
              </div>

              {/* Follow summary — real, anonymous-visitor based (no fan login exists) */}
              <Link
                href="/following"
                onClick={() => setOpen(false)}
                className="fx-tap flex items-center gap-3 rounded-xl px-1 py-1 hover:bg-white/5 -mx-1"
              >
                {/* Boxy chip, matching every other chip in the drawer. It was
                    the lone rounded-full h-10 element in a rounded-xl h-9 set. */}
                <span className="fx-chip">
                  <Star className="h-4 w-4 text-fenrix-volt" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {followedTeams + followedPlayers === 0
                      ? "Not following anyone yet"
                      : `Following ${followedTeams} team${followedTeams === 1 ? "" : "s"}, ${followedPlayers} player${followedPlayers === 1 ? "" : "s"}`}
                  </span>
                  <span className="block fx-meta">
                    {leagueIds.length > 0 ? `${leagueIds.length} leagues in your feed` : "Tap a team to follow it"}
                  </span>
                </span>
              </Link>

              {/* ── SECTION 2: Personalization ── */}
              <NavSection>
                <NavRow Icon={GraduationCap} label="My Leagues" sub="Choose the schools & leagues you follow" href="/onboarding" onNavigate={() => setOpen(false)} />
                <NavRow Icon={Trophy} label="Tournaments" sub="Live and upcoming knockout brackets" href="/tournaments" onNavigate={() => setOpen(false)} />
                <NavRow Icon={Star} label="My Favorites" sub="Teams & players you follow" href="/following" onNavigate={() => setOpen(false)} />
              </NavSection>

              {/* ── SECTION 3: Media & utilities ── */}
              <NavSection title="Media">
                <div className="flex items-center gap-3 px-1 py-2.5 opacity-50 cursor-default">
                  <span className="fx-chip">
                    <PlayCircle className="h-4 w-4 text-zinc-400" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-zinc-300">Highlights &amp; Streams</span>
                    <span className="block fx-meta">Match wrap-up reels</span>
                  </span>
                  {/* Boxy badge — was the only rounded-full pill among rounded-xl controls. */}
                  <span className="fx-badge bg-white/5 border border-[color:var(--fenrix-line-soft)] text-zinc-500">
                    Soon
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadCalendar}
                  disabled={downloadingCal}
                  className="fx-tap w-full flex items-center gap-3 px-1 py-2.5 rounded-xl hover:bg-white/5"
                >
                  <span className="fx-chip">
                    {downloadingCal ? <Loader2 className="h-4 w-4 text-fenrix-volt animate-spin" /> : <CalendarDays className="h-4 w-4 text-fenrix-volt" />}
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block text-sm font-bold text-white">Download Match Calendar</span>
                    <span className="flex items-center gap-2 fx-meta">
                      Next 90 days <span aria-hidden className="fx-dot" /> .ics file
                    </span>
                  </span>
                  <Download className="h-3.5 w-3.5 text-zinc-600 shrink-0" />
                </button>
              </NavSection>

              {/* ── SECTION 4: Growth billboard ── */}
              <div className="fx-surface-volt relative overflow-hidden border-fenrix-volt/40 p-4">
                <div aria-hidden className="absolute -top-8 -right-8 h-24 w-24 rounded-full bg-fenrix-volt/20 blur-2xl" />
                <div className="relative">
                  <div className="flex items-center gap-1.5 fx-label text-fenrix-volt mb-1.5">
                    <Rocket className="h-3.5 w-3.5" /> Bring Fenrix to Your School
                  </div>
                  <p className="text-xs font-medium text-zinc-300 leading-snug mb-3">
                    Run automated tournaments, track live courtside stats, and showcase your players.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowDemoModal(true)}
                    className="fx-btn fx-btn-md fx-btn-volt w-full uppercase tracking-wider"
                  >
                    Request a Demo
                  </button>
                </div>
              </div>

              {/* ── SECTION 5: Utilities, security & compliance ── */}
              <NavSection title="Settings & Info">
                {/* Replays the welcome deck (?intro=1 bypasses the seen-flag),
                    then lands on league selection as usual. */}
                <NavRow
                  Icon={Sparkles}
                  label="How Fenrix Works"
                  sub="Replay the welcome tour"
                  href="/onboarding?intro=1"
                  onNavigate={() => setOpen(false)}
                />
                <AccordionRow
                  Icon={HelpCircle}
                  label="Help & Onboarding"
                  open={!!panels.help}
                  onToggle={() => togglePanel("help")}
                >
                  <ul className="fx-meta text-zinc-400 space-y-1.5 leading-relaxed list-disc pl-4">
                    <li>Live scores update instantly — no refresh needed.</li>
                    <li>Tap the star on any team or player to follow them.</li>
                    <li>Brackets auto-advance winners as results come in.</li>
                    <li>
                      Pick the schools/leagues you care about in{" "}
                      <Link href="/onboarding" onClick={() => setOpen(false)} className="text-fenrix-volt hover:underline">
                        preferences
                      </Link>
                      .
                    </li>
                  </ul>
                </AccordionRow>

                <AccordionRow
                  Icon={ShieldCheck}
                  label="Data Integrity & Ledger Audit"
                  open={!!panels.ledger}
                  onToggle={() => togglePanel("ledger")}
                >
                  <p className="fx-meta text-zinc-400 leading-relaxed">
                    Every match event is written to an append-only ledger. Nothing is silently
                    edited or deleted — corrections are recorded as a &quot;void&quot; alongside
                    the original entry, so the full history stays auditable.
                  </p>
                </AccordionRow>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link href="/privacy" onClick={() => setOpen(false)} className="fx-tap flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-400 hover:bg-white/5 hover:text-fenrix-volt">
                    <Lock className="h-3.5 w-3.5 shrink-0" /> Privacy
                  </Link>
                  <Link href="/terms" onClick={() => setOpen(false)} className="fx-tap flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-400 hover:bg-white/5 hover:text-fenrix-volt">
                    <FileText className="h-3.5 w-3.5 shrink-0" /> Terms
                  </Link>
                </div>
              </NavSection>

              {/* Hairline rule above the version stamp, not a bare gap. */}
              <div className="pt-2 space-y-3">
                <div aria-hidden className="fx-rule-x" />
                <p className="text-center fx-label-sm text-zinc-700">FENRIX v0.1.0</p>
              </div>
            </div>
          </div>
        </>,
        document.body
      )}

      {showDemoModal && <DemoRequestModal onClose={() => setShowDemoModal(false)} />}
    </>
  );
}

/** Shared row geometry. Every row in the drawer — link, button, accordion —
 *  composes this, so the icon chip, gap and vertical rhythm are provably
 *  identical instead of being retyped (and drifting) at each call site. */
const ROW = "fx-tap w-full flex items-center gap-3 px-1 py-2.5 rounded-xl hover:bg-white/5";

function NavSection({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div>
      {title && <p className="fx-label-sm tracking-widest text-zinc-600 mb-1.5 px-1">{title}</p>}
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function NavRow({
  Icon,
  label,
  sub,
  href,
  onNavigate,
}: {
  Icon: LucideIcon;
  label: string;
  sub: string;
  href: string;
  onNavigate: () => void;
}) {
  return (
    <Link href={href} onClick={onNavigate} className={`${ROW} group`}>
      <span className="fx-chip group-hover:border-fenrix-volt/40 transition-colors">
        <Icon className="h-4 w-4 text-zinc-400 group-hover:text-fenrix-volt transition-colors" />
      </span>
      <span className="min-w-0 text-left">
        <span className="block text-sm font-bold text-white group-hover:text-fenrix-volt transition-colors">{label}</span>
        <span className="block fx-meta truncate">{sub}</span>
      </span>
    </Link>
  );
}

function AccordionRow({
  Icon,
  label,
  open,
  onToggle,
  children,
}: {
  Icon: LucideIcon;
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={open} className={ROW}>
        <span className="fx-chip">
          <Icon className="h-4 w-4 text-zinc-400" />
        </span>
        <span className="flex-1 text-left text-sm font-bold text-white">{label}</span>
        <ChevronDown className={`h-4 w-4 text-zinc-600 transition-transform duration-150 shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="fx-row-indent pr-1 pb-2">{children}</div>}
    </div>
  );
}
