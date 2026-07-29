/** Subtle gray chip marking a non-competitive exhibition game (phase-ad). */
export function FriendlyBadge({ label = "Friendly" }: { label?: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-zinc-200/70 dark:bg-zinc-800 border border-zinc-300/60 dark:border-zinc-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 shrink-0">
      {label}
    </span>
  );
}
