export default function LeadersLoading() {
  return (
    <div className="min-h-screen bg-fenrix-charcoal py-8 px-4 sm:px-6 lg:px-8 animate-pulse">
      <div className="max-w-7xl mx-auto mb-8 border-b border-white/10 pb-6 space-y-4">
        <div>
          <div className="h-9 w-64 rounded bg-white/5" />
          <div className="mt-2 h-4 w-80 max-w-full rounded bg-white/5" />
        </div>
        <div className="flex gap-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-7 w-16 rounded-full bg-white/5" />
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
            <div className="h-4 w-28 rounded bg-white/5 mb-4" />
            <div className="space-y-3">
              {[...Array(5)].map((_, j) => (
                <div key={j} className="flex items-center gap-2.5">
                  <div className="h-7 w-7 rounded-full bg-white/5 shrink-0" />
                  <div className="h-3 flex-1 rounded bg-white/5" />
                  <div className="h-5 w-10 rounded bg-white/5 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
