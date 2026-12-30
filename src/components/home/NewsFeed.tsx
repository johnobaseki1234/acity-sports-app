"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Megaphone, Newspaper, Star, Clock, ArrowRight, Loader2, Newspaper as FeedIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getNewsFeed, type NewsPage } from "@/lib/utils/content";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { cloudinaryUrl } from "@/lib/cloudinary/image";
import { linkifyEntities, type EntityLink } from "@/lib/utils/entityLinks";
import type { ContentType, SiteContent } from "@/lib/supabase/types";

const TYPE_META: Record<ContentType, { label: string; Icon: LucideIcon }> = {
  hero_spotlight: { label: "Spotlight", Icon: Star },
  announcement: { label: "Announcement", Icon: Megaphone },
  editorial_feature: { label: "Feature", Icon: Newspaper },
};

/** Full weekday + date + time — the "exact timestamp" beneath each flyer. */
function formatExact(iso: string): string {
  return new Date(iso).toLocaleString("en-GH", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Infinite vertical News & Flyers stream (TikTok/SofaScore style). Server hands
 * over the first page; an IntersectionObserver sentinel fetches the next range
 * as the reader nears the bottom. Every card leads with a square image window.
 */
export function NewsFeed({ initial, directory = [] }: { initial: NewsPage | null; directory?: EntityLink[] }) {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState(initial?.items ?? []);
  const [next, setNext] = useState(initial ? initial.next : { posts: 0, matches: 0 });
  const [failed, setFailed] = useState(initial === null);
  const busy = useRef(false);
  const sentinel = useRef<HTMLDivElement | null>(null);

  const loadMore = useCallback(async () => {
    if (busy.current || !next) return;
    busy.current = true;
    setFailed(false);
    try {
      const page = await getNewsFeed(supabase, next);
      setItems(prev => {
        const seen = new Set(prev.map(item => item.id));
        return [...prev, ...page.items.filter(item => !seen.has(item.id))];
      });
      setNext(page.next);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }, [next, supabase]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || failed || !next) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "600px 0px" }
    );
    io.observe(el);
    return () => { io.disconnect(); io.takeRecords(); };
  }, [loadMore, failed, next]);

  if (items.length === 0 && !next) {
    return initial === null ? <p role="status" className="text-sm text-zinc-400">No news yet.</p> : null;
  }

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-2 px-0.5">
        <span className="grid place-items-center h-6 w-6 rounded-lg bg-fenrix-volt text-black">
          <FeedIcon className="h-3.5 w-3.5" strokeWidth={2.75} />
        </span>
        <h2 className="text-sm font-black uppercase tracking-widest text-white">News</h2>
      </div>

      <div className="space-y-5">
        {items.map((item) => (
          <NewsCard key={item.id} item={item} directory={directory} />
        ))}
      </div>

      {failed ? (
        <div role="status" className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
          <span className="text-sm text-zinc-300">{items.length ? "Couldn’t load more news." : "Couldn’t load news."}</span>
          <button type="button" className="fx-btn fx-btn-md fx-btn-volt shrink-0" onClick={loadMore}>Try again</button>
        </div>
      ) : next && (
        <div ref={sentinel} role="status" aria-label="Loading news" className="flex items-center justify-center py-6 text-zinc-500">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}
    </section>
  );
}

/** Square, cover-cropped flyer render; broken/missing URLs fall back to the sport-media glyph instead of a browser broken-image icon. */
function FlyerImage({ src, FallbackIcon }: { src: string | null; FallbackIcon: LucideIcon }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="absolute inset-0 grid place-items-center">
        <FallbackIcon className="h-12 w-12 text-white/10" strokeWidth={1.5} />
      </div>
    );
  }
  // Flyer cards render edge-to-edge at up to ~640px wide — transform to that
  // width (Cloudinary sources only; RemoteImage passes non-Cloudinary URLs
  // through untouched) so the browser isn't downloading a full-res upload.
  return (
    <RemoteImage
      src={cloudinaryUrl(src, { width: 640, crop: "fill" })}
      alt=""
      onError={() => setFailed(true)}
      className="object-cover"
      sizes="100vw"
    />
  );
}

function NewsCard({ item, directory }: { item: SiteContent; directory: EntityLink[] }) {
  const meta = TYPE_META[item.type];
  const Icon = meta.Icon;
  const desc = item.subtitle || item.body;

  // Flyer window + title are the CTA surface; the description stays outside it
  // so athlete/team names inside the copy can carry their own entity links.
  const headline = (
    <>
      <div className="relative aspect-square w-full bg-gradient-to-br from-zinc-800 to-zinc-900">
        <FlyerImage src={item.image_url} FallbackIcon={Icon} />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/70 backdrop-blur px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-fenrix-volt">
          <Icon className="h-3 w-3" strokeWidth={2.75} /> {meta.label}
        </span>
      </div>
      <h3 className="px-4 sm:px-5 pt-4 text-lg sm:text-xl font-black leading-tight tracking-tight text-white">
        {item.title}
      </h3>
    </>
  );

  return (
    <article className="group overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/70 backdrop-blur-xl shadow-lg shadow-black/30 transition-colors hover:border-white/20">
      {item.cta_href ? (
        <Link href={item.cta_href} className="block">
          {headline}
        </Link>
      ) : (
        headline
      )}

      <div className="px-4 sm:px-5 pb-4 sm:pb-5">
        {desc && (
          <p className="mt-2 text-sm leading-relaxed text-zinc-300">
            <LinkedText text={desc} directory={directory} />
          </p>
        )}

        <div className="mt-3.5 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            <Clock className="h-3.5 w-3.5" /> {formatExact(item.published_at)}
          </span>
          {item.cta_href && (
            <Link
              href={item.cta_href}
              className="inline-flex items-center gap-1 text-xs font-bold text-fenrix-volt hover:underline"
            >
              {item.cta_label || "Open"}
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

/** Renders copy with every recognized athlete/team name as a live route link. */
function LinkedText({ text, directory }: { text: string; directory: EntityLink[] }) {
  const segments = useMemo(() => linkifyEntities(text, directory), [text, directory]);
  return (
    <>
      {segments.map((seg, i) =>
        seg.type === "link" ? (
          <Link key={i} href={seg.href} className="font-semibold text-fenrix-volt hover:underline">
            {seg.value}
          </Link>
        ) : (
          <span key={i}>{seg.value}</span>
        )
      )}
    </>
  );
}
