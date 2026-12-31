"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

const messages = {
  both: "Live scores and today’s fixtures are unavailable.",
  live: "Live scores are unavailable.",
  today: "Today’s fixtures and results are unavailable.",
};

export function BoardRetry({ missing }: { missing: keyof typeof messages }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
      <p className="min-w-32 flex-1 text-sm text-zinc-300">{messages[missing]}</p>
      <button type="button" disabled={pending} onClick={() => startTransition(() => router.refresh())}
        className="fx-btn fx-btn-md fx-btn-volt shrink-0 disabled:opacity-60">
        {pending ? "Checking…" : "Try again"}
      </button>
    </div>
  );
}
