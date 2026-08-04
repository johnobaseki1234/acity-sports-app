export default function SeriesLoading() {
  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-pulse">
      <div className="h-9 w-72 bg-white/5 rounded-lg" />
      <div className="h-24 bg-white/5 rounded-2xl border border-white/10" />
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-16 bg-white/5 rounded-xl border border-white/10" />
        ))}
      </div>
    </div>
  );
}
