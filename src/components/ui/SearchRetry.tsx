export function SearchRetry({ partial, retry }: { partial: boolean; retry: () => void }) {
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900 p-4">
      <span className="flex-1 min-w-32 text-sm text-zinc-300">
        {partial ? "Some results could not load." : "Search unavailable. Check your connection."}
      </span>
      <button type="button" className="fx-btn fx-btn-md fx-btn-volt shrink-0" onClick={retry}>Try again</button>
    </div>
  );
}
