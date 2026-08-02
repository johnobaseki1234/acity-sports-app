import { createClient } from "@/lib/supabase/server";
import { LiveMatchTape } from "@/components/home/LiveMatchTape";
import { MarqueeMatch } from "@/components/home/MarqueeMatch";
import { NewsFeed } from "@/components/home/NewsFeed";
import { OnboardingCheck } from "@/components/home/OnboardingCheck";
import { CountdownBar } from "@/components/home/CountdownBar";
import { TournamentFlyer } from "@/components/home/TournamentFlyer";
import { EmptyState } from "@/components/ui/EmptyState";
import { getNewsFeed } from "@/lib/utils/content";
import type { Match, Season, SiteSettings } from "@/lib/supabase/types";
import { CalendarX, Radio, CalendarDays, ArrowRight } from "lucide-react";
import Link from "next/link";

const MATCH_SELECT = `
  *,
  home_team:teams!matches_home_team_id_fkey(*),
  away_team:teams!matches_away_team_id_fkey(*),
  season:seasons(*, sport:sports(*))
`;

/**
 * Home is a daily engagement surface, not the fixture database. It surfaces
 * only what's happening NOW or TODAY — live matches, today's kickoffs, and
 * today's finished results. Every future fixture lives on the Fixtures
 * calendar, so generating a whole season's schedule never floods Home.
 */
async function getTodayBoard() {
  const supabase = await createClient();
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);

  const [{ data: live }, { data: today }] = await Promise.all([
    // Live is always shown, regardless of scheduled date.
    supabase
      .from("matches")
      .select(MATCH_SELECT)
      .in("status", ["live", "halftime"])
      .order("scheduled_at", { ascending: true }),
    // Everything else kicking off (or finished) today.
    supabase
      .from("matches")
      .select(MATCH_SELECT)
      .gte("scheduled_at", startOfDay.toISOString())
      .lte("scheduled_at", endOfDay.toISOString())
      .in("status", ["scheduled", "finished", "postponed"])
      .order("scheduled_at", { ascending: true }),
  ]);

  const liveMatches = (live ?? []) as Match[];
  const liveIds = new Set(liveMatches.map((m) => m.id));
  const todayMatches = ((today ?? []) as Match[]).filter((m) => !liveIds.has(m.id));
  return { matches: [...liveMatches, ...todayMatches], liveCount: liveMatches.length, todayCount: todayMatches.length };
}

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Team + player names the news feed turns into links, bounded to the teams
 *  actually competing right now. */
async function getLinkDirectory(supabase: Supa): Promise<{ name: string; href: string }[]> {
  const { data: liveSeasons } = await supabase
    .from("seasons")
    .select("id")
    .eq("is_active", true);
  const seasonIds = (liveSeasons ?? []).map((s) => s.id as string);
  if (seasonIds.length === 0) return [];

  const { data: seasonTeams } = await supabase
    .from("season_teams")
    .select("team_id")
    .in("season_id", seasonIds);
  const teamIds = [...new Set((seasonTeams ?? []).map((st) => st.team_id as string))];
  if (teamIds.length === 0) return [];

  const [{ data: teams }, { data: players }] = await Promise.all([
    supabase.from("teams").select("name, slug").eq("is_active", true).in("id", teamIds),
    supabase.from("players").select("id, name").eq("is_active", true).in("team_id", teamIds),
  ]);

  return [
    ...(teams ?? []).map((t) => ({ name: t.name as string, href: `/team/${t.slug}` })),
    ...(players ?? []).map((p) => ({ name: p.name as string, href: `/player/${p.id}` })),
  ];
}

export default async function HomePage() {
  const supabase = await createClient();
  const [board, news, { data: settingsRaw }] = await Promise.all([
    getTodayBoard(),
    getNewsFeed(supabase),
    supabase.from("site_settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  const { matches, liveCount, todayCount } = board;

  // Dominance hierarchy: one game leads Home as a broadcast hero, the rest drop
  // to the secondary rail. Prefer a live match, then the next thing to kick off,
  // and only fall back to a finished result when nothing else is on.
  const marquee =
    matches.find((m) => m.status === "live" || m.status === "halftime") ??
    matches.find((m) => m.status === "scheduled" || m.status === "postponed") ??
    matches[0];
  const restMatches = matches.filter((m) => m.id !== marquee?.id);

  // Entity directory — athlete/team names inside news copy become live links.
  //
  // Scoped to teams competing in a currently-active season rather than every
  // team and player ever stored. Home is the highest-traffic route in the app,
  // and this list was two unbounded table reads on every render whose only job
  // is link-ification of a handful of names. Archived squads from finished
  // seasons were never going to be named in today's news anyway.
  const directory = await getLinkDirectory(supabase);

  // Admin-controlled promo surfaces (phase-ac). Each renders nothing at all
  // when off, so an inactive promo never shifts the layout.
  const settings = (settingsRaw ?? null) as SiteSettings | null;
  const showCountdown = !!(
    settings?.is_countdown_active &&
    settings.countdown_target_time &&
    new Date(settings.countdown_target_time).getTime() > Date.now()
  );
  let featured: Season | null = null;
  if (settings?.featured_tournament_id) {
    const { data } = await supabase
      .from("seasons")
      .select("*, sport:sports(*)")
      .eq("id", settings.featured_tournament_id)
      .maybeSingle();
    featured = (data ?? null) as Season | null;
  }
  const flyerDates = featured
    ? `${new Date(featured.start_date).toLocaleDateString("en-GH", { month: "short", day: "numeric" })} – ${new Date(featured.end_date).toLocaleDateString("en-GH", { month: "short", day: "numeric" })}`
    : undefined;

  return (
    <div className="space-y-6">
      <OnboardingCheck />

      {/* Marquee event countdown — admin-toggled */}
      {showCountdown && (
        <CountdownBar targetIso={settings!.countdown_target_time!} label={settings!.countdown_label} />
      )}

      {/* Today's board — live now + today's fixtures only (no future flooding) */}
      {matches.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-zinc-300">
              {liveCount > 0 ? (
                <><Radio className="h-4 w-4 text-fenrix-volt animate-pulse" /> Live Now</>
              ) : (
                <><CalendarDays className="h-4 w-4 text-fenrix-volt" /> Today</>
              )}
              <span className="text-[11px] font-bold text-zinc-500 normal-case tracking-normal">
                {liveCount > 0 && `${liveCount} live`}
                {liveCount > 0 && todayCount > 0 && " · "}
                {todayCount > 0 && `${todayCount} today`}
              </span>
            </h2>
            <Link href="/fixtures" className="inline-flex items-center gap-1 text-xs font-bold text-fenrix-volt hover:underline">
              All fixtures <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {marquee && <MarqueeMatch match={marquee} />}
          {restMatches.length > 0 && <LiveMatchTape matches={restMatches} />}
        </section>
      )}

      {/* Featured tournament billboard — taps through to the public bracket */}
      {featured && (
        <TournamentFlyer
          tournamentId={featured.id}
          title={settings?.flyer_title?.trim() || featured.name}
          sportSlug={featured.sport?.slug}
          imageUrl={settings?.flyer_image_url}
          dateRange={flyerDates}
        />
      )}

      {/* No live/today games, but there's still content below */}
      {matches.length === 0 && news.length > 0 && (
        <Link
          href="/fixtures"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-3 hover:border-fenrix-volt/40 transition-colors"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-zinc-300">
            <CalendarDays className="h-4 w-4 text-fenrix-volt" /> No games live or scheduled today
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-black text-fenrix-volt">
            Browse fixtures <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}

      {/* Infinite news stream — flyers, announcements, recaps */}
      <NewsFeed initial={news} directory={directory} />

      {matches.length === 0 && news.length === 0 && (
        <EmptyState
          Icon={CalendarX}
          title="Nothing here just yet"
          message="Live scores, fixtures and campus news will appear here as soon as the season kicks off."
        />
      )}
    </div>
  );
}
