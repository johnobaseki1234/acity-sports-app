"use client";

import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import type { SponsorSlot } from "@/lib/supabase/types";
import { RemoteImage } from "@/components/ui/RemoteImage";

/** Fixed bottom sponsorship unit. Renders the active "footer" sponsor if
 *  configured, otherwise falls back to the static Fenrix Partners credit.
 *  Sits above BottomNav on mobile. */
export default function MonetizationBannerClient({ sponsor }: { sponsor: SponsorSlot | null }) {
  const pathname = usePathname();

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/scorer") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/onboarding")
  )
    return null;

  const content = sponsor ? (
    <a
      href={sponsor.link_url ?? undefined}
      target={sponsor.link_url ? "_blank" : undefined}
      rel={sponsor.link_url ? "noopener noreferrer" : undefined}
      className="flex items-center gap-2 max-w-5xl mx-auto px-4 sm:px-5 h-9 justify-center"
    >
      {sponsor.logo_url && (
        <div className="relative h-5 w-5 rounded overflow-hidden shrink-0">
          <RemoteImage src={sponsor.logo_url} alt={sponsor.sponsor_name} className="object-cover" sizes="20px" />
        </div>
      )}
      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
        Sponsored by {sponsor.sponsor_name}
      </span>
    </a>
  ) : (
    <div className="max-w-5xl mx-auto px-4 sm:px-5 h-9 flex items-center justify-center gap-1.5">
      <Sparkles className="h-3 w-3 text-fenrix-volt shrink-0" strokeWidth={2.5} />
      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
        Powered by Fenrix Partners
      </span>
    </div>
  );

  return (
    <div className="fixed inset-x-0 z-30 bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] md:bottom-0">
      <div className="glass-strong border-t border-white/10 md:border-x-0">{content}</div>
    </div>
  );
}
