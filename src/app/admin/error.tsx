"use client";

import RouteError from "@/components/ui/RouteError";

export default function AdminError({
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
      context="Admin"
      title="Admin console error"
      message="This admin view failed to load. Your data is unaffected — try again."
    />
  );
}
