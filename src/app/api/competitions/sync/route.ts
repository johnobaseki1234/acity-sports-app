import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runProgression } from "@/lib/competitions/seeding";

/**
 * Advances a league's competition lifecycle — seeds the cup / Champions League
 * once the league is final, seeds an FA Cup knockout once its groups finish,
 * and schedules any bracket tie whose teams have just resolved.
 *
 * Service-role, same pattern as the notification routes: a `School_Scorer`
 * can finish a match and trigger this even though `tournament_nodes` RLS is
 * admin-only — the write happens server-side with the service key, not the
 * caller's session. Called fire-and-forget from ScorerConsole on every
 * end-match action, and from the admin "Advance competitions" button.
 */
export async function POST(request: Request) {
  const { seasonId, nextRoundAt, venue } = await request.json();
  if (!seasonId) return NextResponse.json({ ok: false, error: "seasonId required" }, { status: 400 });

  const supabase = createAdminClient();
  const result = await runProgression(supabase, seasonId, { nextRoundAt, venue });
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
