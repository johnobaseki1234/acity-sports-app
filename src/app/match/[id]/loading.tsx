/**
 * Match Centre is the core live-score surface — the one page where a blank
 * flash during the RSC fetch reads worst, since it's exactly where a fan
 * expects the page to feel alive. Shapes the real header (crests either side
 * of a scoreline, a tab rail underneath) rather than a generic block, so the
 * transition into real content doesn't jump.
 */
export default function MatchLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-4 w-16 rounded bg-white/5" />

      <div className="rounded-2xl border border-[color:var(--fenrix-line)] bg-fenrix-charcoal p-4 sm:p-5">
        <div className="mx-auto mb-3 h-3 w-40 rounded bg-white/5" />
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-4">
          <div className="flex flex-col items-end gap-2">
            <div className="h-10 w-10 rounded-xl bg-white/5 sm:h-11 sm:w-11" />
            <div className="h-3 w-16 rounded bg-white/5" />
          </div>
          <div className="h-10 w-20 rounded bg-white/5" />
          <div className="flex flex-col items-start gap-2">
            <div className="h-10 w-10 rounded-xl bg-white/5 sm:h-11 sm:w-11" />
            <div className="h-3 w-16 rounded bg-white/5" />
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 border-t border-white/5 pt-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-3 rounded bg-white/5" />
          ))}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-[color:var(--fenrix-line)] bg-zinc-900/70 p-4">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-3 rounded bg-white/5" style={{ width: `${85 - i * 8}%` }} />
        ))}
      </div>
    </div>
  );
}
