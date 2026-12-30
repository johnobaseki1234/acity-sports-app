import { NextResponse } from "next/server";
import { authorizeMatchWriter } from "@/lib/auth/matchAccess";
import { sendFinalRecap } from "@/lib/notifications/sendFinalRecap";

export async function POST(request: Request) {
  const { matchId, scorerToken } = await request.json();
  const access = await authorizeMatchWriter(matchId, scorerToken);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  return sendFinalRecap(matchId);
}
