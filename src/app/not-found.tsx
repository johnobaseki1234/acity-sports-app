import Link from "next/link";
import { Compass } from "lucide-react";

/**
 * Root-level 404. Before this existed, ANY bad URL — a typo'd match id, a
 * stale bookmark to a deleted team, a mistyped path — fell through to Next's
 * generic unstyled "404 | This page could not be found," the one screen in
 * the entire app carrying zero Fenrix branding. Same visual language as
 * `RouteError` (the render-error sibling of this file), so a wrong turn and a
 * broken render read as the same product instead of two different ones.
 */
export default function NotFound() {
  return (
    <div className="max-w-md mx-auto text-center py-16 px-4">
      <div className="bg-fenrix-volt/10 text-fenrix-volt w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5">
        <Compass className="h-7 w-7" strokeWidth={2.25} />
      </div>
      <h2 className="text-2xl font-extrabold text-zinc-900 dark:text-white mb-2">Page not found</h2>
      <p className="fx-meta mb-6">
        This link doesn&apos;t lead anywhere — the page may have moved, or the match, team or player it
        pointed to is no longer around.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <Link href="/" className="fx-tap fx-btn fx-btn-md fx-btn-volt">
          Back to Home
        </Link>
        <Link href="/fixtures" className="fx-tap fx-btn fx-btn-md fx-btn-neutral">
          Browse Fixtures
        </Link>
      </div>
    </div>
  );
}
