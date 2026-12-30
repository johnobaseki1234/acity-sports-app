import { SITE_URL } from "@/lib/siteUrl";
import { publicRecapUrl } from "@/lib/cloudinary/recapCard";
import { unstable_cache } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createPublicClient } from "@/lib/supabase/public";
import type { ContentType, SiteContent } from "@/lib/supabase/types";

/** Live rows for a content slot, highest priority first — RLS already filters to active + published + unexpired. */
export async function getSiteContent(
  supabase: SupabaseClient,
  type: ContentType,
  limit = 10
): Promise<SiteContent[]> {
  const { data } = await supabase
    .from("site_content")
    .select("*")
    .eq("type", type)
    .order("priority", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as SiteContent[];
}

/** The single highest-priority live hero spotlight, or null if none is configured. */
export async function getHeroSpotlight(supabase: SupabaseClient): Promise<SiteContent | null> {
  const rows = await getSiteContent(supabase, "hero_spotlight", 1);
  return rows[0] ?? null;
}

/** Every content type that flows into the unified home News & Flyers feed. */
export const NEWS_TYPES: ContentType[] = ["hero_spotlight", "announcement", "editorial_feature"];

/** How many news cards to load per page (initial server render + each infinite-scroll batch). */
export const NEWS_PAGE_SIZE = 6;

/**
 * One page of the merged News & Flyers stream, newest first. All three content
 * types share the timeline so admin flyers, announcements and recaps interleave.
 * RLS already restricts anonymous reads to active + published + unexpired rows.
 */
type NewsOffsets = { posts: number; matches: number };
export type NewsPage = { items: SiteContent[]; next: NewsOffsets | null };

export async function getNewsFeed(
  supabase: SupabaseClient,
  offsets: NewsOffsets = { posts: 0, matches: 0 },
  size = NEWS_PAGE_SIZE
): Promise<NewsPage> {
  // Fetch one extra row per source to distinguish a full last page from more results.
  const [{ data: contentRows, error: postsError }, { data: finishedMatches, error: matchesError }] = await Promise.all([
    supabase
      .from("site_content")
      .select("*")
      .in("type", NEWS_TYPES)
      .order("published_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offsets.posts, offsets.posts + size),
    supabase
      .from("matches")
      .select(`
        id, scheduled_at, status, home_score, away_score, recap_card_url,
        home_team:teams!matches_home_team_id_fkey(name, short_name),
        away_team:teams!matches_away_team_id_fkey(name, short_name),
        season:seasons(name, sport:sports(name, slug))
      `)
      .eq("status", "finished")
      .order("scheduled_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offsets.matches, offsets.matches + size),
  ]);

  if (postsError || matchesError) throw new Error("News unavailable");
  const siteItems = (contentRows ?? []) as SiteContent[];

  type FinishedMatchRow = {
    id: string;
    scheduled_at: string | null;
    status: string;
    home_score: number | null;
    away_score: number | null;
    recap_card_url: string | null;
    home_team: { name?: string | null; short_name?: string | null } | null;
    away_team: { name?: string | null; short_name?: string | null } | null;
    season: { name?: string | null; sport?: { name?: string | null; slug?: string | null } | null } | null;
  };

  const matchRecapItems: SiteContent[] = ((finishedMatches ?? []) as unknown as FinishedMatchRow[]).map((m) => {
    const homeName = m.home_team?.short_name || m.home_team?.name || "Home";
    const awayName = m.away_team?.short_name || m.away_team?.name || "Away";
    const homeFull = m.home_team?.name || homeName;
    const awayFull = m.away_team?.name || awayName;
    const sportName = m.season?.sport?.name || "Sports";
    const seasonName = m.season?.name || "League";
    const dateStr = m.scheduled_at || new Date().toISOString();

    return {
      id: `match-recap-${m.id}`,
      type: "editorial_feature",
      title: `${homeName} ${m.home_score ?? 0}–${m.away_score ?? 0} ${awayName}`,
      subtitle: `${sportName} · ${seasonName}`,
      body: `${homeFull} faced ${awayFull} in ${seasonName}. Final result: ${homeName} ${m.home_score ?? 0}–${m.away_score ?? 0} ${awayName}.`,
      image_url: m.recap_card_url ? publicRecapUrl(m.recap_card_url, m.id).replace(SITE_URL + "/recap/", "/recap/") : null,
      cta_label: "View Match",
      cta_href: `/match/${m.id}`,
      priority: 0,
      is_active: true,
      published_at: dateStr,
      expires_at: null,
      created_by: null,
      created_at: dateStr,
      updated_at: dateStr,
    };
  });

  const combined = [...siteItems, ...matchRecapItems];
  combined.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  const items = combined.slice(0, size);
  // Only advance each source by the rows actually shown in this merged page.
  const posts = items.filter(item => siteItems.includes(item)).length;
  return {
    items,
    next: combined.length > size
      ? { posts: offsets.posts + posts, matches: offsets.matches + items.length - posts }
      : null,
  };
}

/**
 * Home's first news page, cached 60s on the cookieless public client — Home
 * itself stays cookie-bound (live board data), so this is the one query on
 * that route that gets Next's data-cache treatment instead of a cold read
 * per hit (audit fix 16).
 */
export const getCachedHomeNewsFeed = unstable_cache(
  () => getNewsFeed(createPublicClient()),
  ["home-news-feed-merged-v2"],
  { revalidate: 60 }
);
