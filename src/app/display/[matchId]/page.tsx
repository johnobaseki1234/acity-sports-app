import { notFound } from "next/navigation";
import { Scoreboard } from "./Scoreboard";

export const metadata = { title: "Match display", robots: { index: false, follow: false } };

export default async function DisplayPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(matchId)) notFound();
  return <Scoreboard key={matchId} matchId={matchId} />;
}
