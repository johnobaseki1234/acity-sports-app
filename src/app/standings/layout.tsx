import type { Metadata } from "next";

// standings/page.tsx is a "use client" redirector (it forwards visitors to
// their followed league), so it can't export its own metadata — this layout
// supplies a default title/description for it. /standings/[sport] sets its
// own page-level metadata, which always wins over this layout's for that
// segment, so this only ever applies to the /standings root itself.
export const metadata: Metadata = {
  // A plain-string title here would silently stop the root layout's
  // "%s | Fenrix Sports" template from applying to /standings/[sport]'s own
  // title (verified: without this, /standings/football rendered as
  // "Football Standings" with no site suffix) — restate the template
  // explicitly so it keeps propagating to this segment's children.
  title: { default: "Standings", template: "%s | Fenrix Sports" },
  description: "League tables and standings across every active Fenrix competition.",
};

export default function StandingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
