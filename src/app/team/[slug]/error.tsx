"use client";

import RouteError from "@/components/ui/RouteError";

export default function TeamError({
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
      context="Team profile"
      title="Failed to load team"
      message="There was an issue fetching the roster or match statistics for this team."
    />
  );
}
