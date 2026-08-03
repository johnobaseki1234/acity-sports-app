export default function FixturesLoading() {
  return (
    <div className="space-y-5 animate-pulse">
      <div>
        <div className="h-9 w-40 rounded bg-white/5" />
        <div className="mt-2 h-4 w-72 max-w-full rounded bg-white/5" />
      </div>

      {/* Calendar grid */}
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
        <div className="mx-auto mb-3 h-4 w-24 rounded bg-white/5" />
        <div className="grid grid-cols-7 gap-1.5">
          {[...Array(28)].map((_, i) => (
            <div key={i} className="aspect-square rounded-lg bg-white/5" />
          ))}
        </div>
      </div>

      {/* Fixture list for the selected day */}
      <div className="space-y-2.5">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-16 rounded-2xl border border-white/10 bg-zinc-900/70" />
        ))}
      </div>
    </div>
  );
}
