"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

export function MatchRetry({ message, retry }: { message: string; retry?: () => Promise<void> }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
      <span className="min-w-32 flex-1 text-sm text-zinc-300">{message}</span>
      <button type="button" disabled={pending} className="fx-btn fx-btn-md fx-btn-volt shrink-0 disabled:opacity-60"
        onClick={() => startTransition(() => retry ? retry() : router.refresh())}>
        {pending ? "Checking…" : "Try again"}
      </button>
    </div>
  );
}
