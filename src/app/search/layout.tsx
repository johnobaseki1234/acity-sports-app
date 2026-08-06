import type { Metadata } from "next";

// search/page.tsx is "use client" (it queries Supabase from the browser as
// the visitor types), so it can't export its own metadata — this layout
// supplies it instead.
export const metadata: Metadata = {
  title: "Search",
  description: "Search teams, players and schools across every active Fenrix league.",
};

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
