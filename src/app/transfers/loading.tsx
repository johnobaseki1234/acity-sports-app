export default function TransfersLoading() {
  return (
    <div className="space-y-5 animate-pulse">
      <div>
        <div className="h-9 w-40 rounded bg-white/5" />
        <div className="mt-2 h-4 w-80 max-w-full rounded bg-white/5" />
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-16 rounded-2xl border border-white/10 bg-zinc-900/70" />
        ))}
      </div>

      <div className="flex gap-2">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-7 w-16 rounded-full bg-white/5" />
        ))}
      </div>

      <div className="space-y-2.5">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-20 rounded-2xl border border-white/10 bg-zinc-900/70" />
        ))}
      </div>
    </div>
  );
}
