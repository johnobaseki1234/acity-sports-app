import { SITE_URL } from "@/lib/siteUrl";

export function buildRecapCardUrl(id: string) {
  return SITE_URL + "/recap/" + encodeURIComponent(id);
}

/** Replace obsolete Cloudinary fetch cards while keeping custom artwork. */
export function publicRecapUrl(url: string, id: string): string {
  return url.startsWith("https://res.cloudinary.com/") && url.includes("/image/fetch/")
    ? buildRecapCardUrl(id) : url;
}
