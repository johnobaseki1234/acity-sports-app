/**
 * Canonical, absolute public origin for the site (no trailing slash).
 *
 * Used by robots.txt / sitemap.xml and anywhere an absolute PUBLIC URL must be
 * emitted for search engines. This is deliberately hardcoded to the real public
 * domain rather than read from NEXT_PUBLIC_SITE_URL, because that env var is
 * "http://localhost:3000" in local dev and is set to the legacy
 * "vanguard-sports-pi.vercel.app" alias in Vercel production — neither is the
 * domain visitors and crawlers actually use. Emitting a sitemap/canonical on a
 * different host than the live site is itself an SEO defect. If the public
 * domain ever changes, update this one constant.
 */
export const SITE_URL = "https://fenrix-sports.vercel.app";
