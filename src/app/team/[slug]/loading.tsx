export default function TeamLoading() {
  return (
    <div className="max-w-6xl mx-auto px-4 py-8 animate-pulse">
      {/* Skeleton banner */}
      <div className="bg-zinc-900/70 border border-white/10 h-40 rounded-2xl mb-8" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Skeleton sidebar */}
        <div className="bg-zinc-900/70 border border-white/10 h-96 rounded-xl" />
        {/* Skeleton main panel */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-zinc-900/70 border border-white/10 h-44 rounded-xl" />
          <div className="bg-zinc-900/70 border border-white/10 h-44 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
