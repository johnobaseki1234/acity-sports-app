export default function LeaguesLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div className="h-9 w-40 bg-white/5 rounded-lg" />
      {[...Array(2)].map((_, i) => (
        <div key={i} className="space-y-4">
          <div className="h-6 w-32 bg-white/5 rounded-lg" />
          <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
            <div className="h-12 border-b border-white/10 bg-white/[0.03]" />
            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {[...Array(4)].map((_, j) => (
                <div key={j} className="h-28 bg-white/5 rounded-xl border border-white/10" />
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
