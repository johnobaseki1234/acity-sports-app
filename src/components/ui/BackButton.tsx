"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/**
 * History-first back control: pops the navigation stack so the user returns to
 * their exact previous location. Falls back to `fallbackHref` only when the
 * page was opened directly (deep link / new tab) and there's nothing to pop.
 */
export function BackButton({
  fallbackHref = "/",
  label = "Back",
  className,
}: {
  fallbackHref?: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  }

  return (
    <button
      onClick={goBack}
      className={
        className ??
        "flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-500 hover:text-fenrix-volt transition-colors"
      }
    >
      <ArrowLeft className="h-4 w-4 stroke-[2.5]" /> {label}
    </button>
  );
}
