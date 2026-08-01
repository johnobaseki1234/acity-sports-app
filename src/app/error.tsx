"use client";

import RouteError from "@/components/ui/RouteError";

/**
 * App-wide error boundary. Catches render errors in any route segment that does
 * not declare its own `error.tsx`, so a single bad row anywhere no longer drops
 * the visitor onto Next's default unbranded error screen.
 */
export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteError error={error} reset={reset} context="App" />;
}
