"use client";

import { useRouter } from "next/navigation";
import { Trophy, ChevronRight } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";

type Props = {
  tournamentId: string;
  title: string;
  sportSlug?: string;
  imageUrl?: string | null;
  dateRange?: string;
};

/**
 * Homepage billboard flyer for the featured tournament — one tap deep-links to
 * the public bracket at /tournaments/[id]. Whole card is the hit target, with
 * a lift micro-interaction signalling it's clickable.
 */
export function TournamentFlyer({ tournamentId, title, sportSlug, imageUrl, dateRange }: Props) {
  const router = useRouter();

  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={`${title} — view tournament bracket`}
      onClick={() => router.push(`/tournaments/${tournamentId}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          router.push(`/tournaments/${tournamentId}`);
        }
      }}
      className="group relative block w-full overflow-hidden rounded-3xl border border-fenrix-volt/30 cursor-pointer select-none shadow-lg hover:shadow-2xl hover:shadow-fenrix-volt/10 hover:scale-[1.02] active:scale-[0.99] transition-transform duration-300"
    >
      {/* Artwork: admin image when provided, branded gradient billboard otherwise */}
      <div className="relative aspect-[16/7] sm:aspect-[16/5] bg-fenrix-charcoal">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div aria-hidden className="absolute inset-0">
            <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 via-fenrix-charcoal to-black" />
            <div className="absolute -top-24 -right-16 h-72 w-72 rounded-full bg-fenrix-volt/[0.14] blur-3xl" />
            <div className="absolute -bottom-28 -left-16 h-72 w-72 rounded-full bg-fenrix-crimson/[0.12] blur-3xl" />
            <Trophy className="absolute right-6 bottom-4 h-24 w-24 text-fenrix-volt/[0.15] rotate-12" />
          </div>
        )}
        {/* Legibility scrim + copy */}
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-transparent" />
        <div className="absolute inset-0 flex flex-col justify-center px-5 sm:px-8">
          <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-fenrix-volt mb-1.5">
            <Trophy className="h-3.5 w-3.5" /> Featured Tournament
          </span>
          <h3 className="text-xl sm:text-3xl font-black tracking-tight text-white leading-tight drop-shadow flex items-center gap-2">
            {title}
            <SportIcon slug={sportSlug} className="h-5 w-5 sm:h-6 sm:w-6 text-zinc-300 shrink-0" />
          </h3>
          {dateRange && <p className="text-[11px] sm:text-xs font-semibold text-zinc-300 mt-1">{dateRange}</p>}
          <span className="mt-3 inline-flex items-center gap-1 text-xs sm:text-sm font-black uppercase tracking-wide text-black bg-fenrix-volt rounded-xl px-3.5 py-1.5 w-fit shadow-md shadow-fenrix-volt/25 group-hover:gap-2 transition-all">
            View Bracket <ChevronRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </div>
  );
}
