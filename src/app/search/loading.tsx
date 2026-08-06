export default function SearchLoading() {
  return (
    <div className="space-y-7 animate-pulse">
      <div>
        <div className="h-9 w-32 rounded bg-white/5" />
        <div className="mt-2 h-4 w-72 max-w-full rounded bg-white/5" />
      </div>

      <div className="h-14 rounded-2xl border border-white/10 bg-zinc-900/70" />

      <div className="space-y-3">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-16 rounded-2xl border border-white/10 bg-zinc-900/70" />
        ))}
      </div>
    </div>
  );
}
