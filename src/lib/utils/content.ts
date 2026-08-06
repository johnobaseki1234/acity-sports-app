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
export async function getNewsFeed(
  supabase: SupabaseClient,
  page = 0,
  size = NEWS_PAGE_SIZE
): Promise<SiteContent[]> {
  const from = page * size;
  const to = from + size - 1;
  const { data } = await supabase
    .from("site_content")
    .select("*")
    .in("type", NEWS_TYPES)
    .order("published_at", { ascending: false })
    .range(from, to);
  return (data ?? []) as SiteContent[];
}

/**
 * Home's first news page, cached 60s on the cookieless public client — Home
 * itself stays cookie-bound (live board data), so this is the one query on
 * that route that gets Next's data-cache treatment instead of a cold read
 * per hit (audit fix 16).
 */
export const getCachedHomeNewsFeed = unstable_cache(
  () => getNewsFeed(createPublicClient()),
  ["home-news-feed"],
  { revalidate: 60 }
);
