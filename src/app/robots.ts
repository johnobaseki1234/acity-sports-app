import type { MetadataRoute } from "next";
import { SITE_URL } from "../lib/siteUrl";

/**
 * Served at /robots.txt by Next.js. Allows crawling of public content and
 * keeps private / non-indexable areas (admin, API, auth, scorer & coach
 * consoles, personal pages) out of the index. Points crawlers at the sitemap.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/api",
        "/auth",
        "/login",
        "/register",
        "/reset-password",
        "/onboarding",
        "/profile",
        "/following",
        "/score",
        "/scorer",
        "/coach",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
