"use client";

import Image from "next/image";

// Mirrors next.config.ts's `images.remotePatterns` — the only two hosts
// next/image is configured to optimize.
const SAFE_HOST = /(^|\.)supabase\.co$|^res\.cloudinary\.com$/;

function isOptimizable(src: string): boolean {
  try {
    const url = new URL(src);
    return url.protocol === "https:" && SAFE_HOST.test(url.hostname);
  } catch {
    return false;
  }
}

type Props = {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  /** Fires on a broken/404'd image in either render path (optimized or
   *  plain), e.g. to swap in a fallback glyph — used where a free-text URL
   *  is uncurated enough that a dead link is a real, expected case. */
  onError?: () => void;
};

/**
 * Fills its (positioned, sized) parent with an optimized `next/image` when
 * the src is on a whitelisted host, otherwise falls back to a plain `<img>`.
 *
 * `logo_url`/`photo_url` are admin-editable free text in a couple of forms
 * (school logo "paste a URL" field, bulk player-photo CSV import) that can
 * still point at an arbitrary external host even though the primary upload
 * path now goes through Cloudinary/Supabase Storage. next/image throws
 * instead of degrading gracefully on a non-whitelisted host — this is what
 * hard-500'd the homepage the last time this was attempted (see
 * FENRIX_AUDIT.md M3) — so this checks first rather than widening
 * `remotePatterns` to `**`, which would open an SSRF vector via
 * `/_next/image`.
 */
export function RemoteImage({ src, alt, className, sizes = "128px", onError }: Props) {
  if (isOptimizable(src)) {
    return <Image src={src} alt={alt} fill sizes={sizes} className={className} onError={onError} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} onError={onError} className={`absolute inset-0 h-full w-full ${className ?? ""}`} />;
}
