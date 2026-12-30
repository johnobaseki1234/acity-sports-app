import { NextResponse } from "next/server";
import { authorizeMatchWriter } from "@/lib/auth/matchAccess";
import { cacheRecapCard } from "@/lib/notifications/cacheRecapCard";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: matchId } = await params;
  const { scorerToken } = await request.json().catch(() => ({}));

  const access = await authorizeMatchWriter(matchId, scorerToken);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  return cacheRecapCard(matchId);
}
