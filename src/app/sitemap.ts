import type { MetadataRoute } from "next";
import { createPublicClient } from "../lib/supabase/public";
import { SITE_URL } from "../lib/siteUrl";

// Rebuild the sitemap at most once an hour; the DB is queried on regeneration,
// not on every crawler hit.
export const revalidate = 3600;

const SPORTS = ["football", "basketball", "volleyball"] as const;

/** Static, always-present public routes. */
const STATIC_PATHS = [
  "/",
  "/fixtures",
  "/standings",
  "/leaders",
  "/leagues",
  "/tournaments",
  "/transfers",
  "/search",
  "/privacy",
  "/terms",
];

type Entry = MetadataRoute.Sitemap[number];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const url = (path: string): string => `${SITE_URL}${path}`;

  const entries: Entry[] = [
    ...STATIC_PATHS.map((p) => ({
      url: url(p),
      lastModified: now,
      changeFrequency: (p === "/" ? "hourly" : "daily") as Entry["changeFrequency"],
      priority: p === "/" ? 1 : 0.7,
    })),
    // Per-sport standings & fixtures landing pages.
    ...SPORTS.flatMap((s) => [
      { url: url(`/sport/${s}`), lastModified: now, changeFrequency: "daily" as const, priority: 0.6 },
      { url: url(`/standings/${s}`), lastModified: now, changeFrequency: "daily" as const, priority: 0.6 },
      { url: url(`/fixtures/${s}`), lastModified: now, changeFrequency: "daily" as const, priority: 0.6 },
    ]),
  ];

  // Dynamic content pages. A DB hiccup must not 500 the sitemap, so each query
  // is best-effort and simply contributes nothing on failure.
  try {
    const supabase = createPublicClient();
    const [teams, players, matches, tournaments] = await Promise.all([
      supabase.from("teams").select("slug, created_at").eq("is_active", true),
      supabase.from("players").select("id, created_at").eq("is_active", true),
      supabase.from("matches").select("id, created_at").order("created_at", { ascending: false }).limit(5000),
      supabase.from("seasons").select("id, created_at").eq("is_tournament", true),
    ]);

    for (const t of teams.data ?? []) {
      if (t.slug) {
        entries.push({ url: url(`/team/${t.slug}`), lastModified: dateOr(t.created_at, now), changeFrequency: "weekly", priority: 0.6 });
      }
    }
    for (const p of players.data ?? []) {
      entries.push({ url: url(`/player/${p.id}`), lastModified: dateOr(p.created_at, now), changeFrequency: "weekly", priority: 0.5 });
    }
    for (const m of matches.data ?? []) {
      entries.push({ url: url(`/match/${m.id}`), lastModified: dateOr(m.created_at, now), changeFrequency: "weekly", priority: 0.5 });
    }
    for (const s of tournaments.data ?? []) {
      entries.push({ url: url(`/tournaments/${s.id}`), lastModified: dateOr(s.created_at, now), changeFrequency: "weekly", priority: 0.5 });
    }
  } catch {
    // Fall back to the static entries already collected above.
  }

  return entries;
}

function dateOr(value: string | null | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : d;
}
