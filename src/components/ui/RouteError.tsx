"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

/**
 * Shared Fenrix-branded error surface for route `error.tsx` boundaries.
 *
 * Before this existed only two routes (player, team) had a boundary; every
 * other malformed row fell through to Next's default unstyled error screen
 * with no recovery path. This gives every segment a consistent branded fallback
 * with a "Try again" that re-runs the failed render.
 */
export default function RouteError({
  error,
  reset,
  title = "Something went wrong",
  message = "We hit a problem loading this page. This is usually temporary.",
  context,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  message?: string;
  /** Short label logged with the error to aid triage, e.g. "Standings". */
  context?: string;
}) {
  useEffect(() => {
    console.error(`${context ? `${context} ` : ""}route error:`, error);
  }, [error, context]);

  return (
    <div className="max-w-md mx-auto text-center py-16 px-4">
      <div className="bg-fenrix-crimson/10 text-fenrix-crimson w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5">
        <AlertTriangle className="h-7 w-7" strokeWidth={2.25} />
      </div>
      <h2 className="text-2xl font-extrabold text-zinc-900 dark:text-white mb-2">{title}</h2>
      <p className="fx-meta mb-6">{message}</p>
      <button onClick={() => reset()} className="btn-primary">
        Try again
      </button>
    </div>
  );
}
