import { CoachConsole } from "@/components/coach/CoachConsole";

export default async function CoachPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <CoachConsole token={token} />;
}
