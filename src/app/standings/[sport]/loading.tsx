export default function StandingsLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div className="space-y-3">
        <div className="h-9 w-56 rounded bg-white/5" />
        <div className="flex gap-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-7 w-16 rounded-full bg-white/5" />
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70">
        <div className="grid grid-cols-[2rem_1fr_repeat(4,2.5rem)] gap-2 border-b border-white/10 p-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-3 rounded bg-white/5" />
          ))}
        </div>
        {[...Array(6)].map((_, i) => (
          <div key={i} className="grid grid-cols-[2rem_1fr_repeat(4,2.5rem)] items-center gap-2 border-b border-white/5 p-3 last:border-0">
            <div className="h-5 w-5 rounded bg-white/5" />
            <div className="h-4 w-28 rounded bg-white/5" />
            {[...Array(4)].map((_, j) => (
              <div key={j} className="h-4 rounded bg-white/5" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
