"use client";

import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";

/** Fixed bottom sponsorship placeholder — reserved for future partner ads. Sits above BottomNav on mobile. */
export default function MonetizationBanner() {
  const pathname = usePathname();

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/scorer") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/onboarding")
  )
    return null;

  return (
    <div className="fixed inset-x-0 z-30 bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] md:bottom-0">
      <div className="glass-strong border-t border-white/10 md:border-x-0">
        <div className="max-w-5xl mx-auto px-4 sm:px-5 h-9 flex items-center justify-center gap-1.5">
          <Sparkles className="h-3 w-3 text-fenrix-volt shrink-0" strokeWidth={2.5} />
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Powered by Fenrix Partners
          </span>
        </div>
      </div>
    </div>
  );
}
