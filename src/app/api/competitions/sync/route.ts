import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runProgression } from "@/lib/competitions/seeding";
import { authorizeMatchWriter, isSystemAdmin, isUuid } from "@/lib/auth/matchAccess";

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
 *
 * Because the service key bypasses RLS, the caller must first prove they were
 * entitled to trigger it. A scorer proves it by naming the match they just
 * finished (`matchId`), which must belong to `seasonId` — so write access to
 * one friendly can never be used to seed somebody else's bracket. A
 * System_Admin needs no match at all.
 */
export async function POST(request: Request) {
  const { seasonId, matchId, scorerToken, nextRoundAt, venue } = await request.json();
  if (!isUuid(seasonId)) {
    return NextResponse.json({ ok: false, error: "A valid seasonId is required" }, { status: 400 });
  }

  const supabase = createAdminClient();

  if (!(await isSystemAdmin())) {
    const access = await authorizeMatchWriter(matchId, scorerToken);
    if (!access.ok) {
      return NextResponse.json({ ok: false, error: access.error }, { status: access.status });
    }
    const { data: match } = await supabase
      .from("matches")
      .select("season_id")
      .eq("id", matchId)
      .maybeSingle();
    if (!match || match.season_id !== seasonId) {
      return NextResponse.json(
        { ok: false, error: "That match does not belong to the requested season" },
        { status: 403 }
      );
    }
  }

  const result = await runProgression(supabase, seasonId, { nextRoundAt, venue });
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
