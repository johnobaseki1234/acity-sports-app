export default function TournamentBracketLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-9 w-64 bg-white/5 rounded-lg" />
      <div className="flex gap-4 overflow-x-auto">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="shrink-0 w-56 space-y-3">
            {[...Array(2)].map((_, j) => (
              <div key={j} className="h-20 bg-white/5 rounded-xl border border-white/10" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
