"use client";

import RouteError from "@/components/ui/RouteError";

export default function PlayerError({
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
      context="Player profile"
      title="Failed to load player"
      message="An error occurred while compiling this player's season logs and bio details."
    />
  );
}
