"use client";

import RouteError from "@/components/ui/RouteError";

export default function MatchError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteError
      error={error}
      reset={reset}
      context="Match centre"
      title="Failed to load match"
      message="There was a problem loading this match's live data or statistics."
    />
  );
}
