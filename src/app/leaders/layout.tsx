import type { Metadata } from "next";

// leaders/page.tsx is "use client" (it fetches stats and subscribes to
// realtime updates from the browser), so it can't export its own metadata —
// this layout supplies it instead.
export const metadata: Metadata = {
  title: "League Leaders",
  description: "Top performers and season leaderboards across every active Fenrix league.",
};

export default function LeadersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
