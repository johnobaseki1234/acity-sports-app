import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushToUsers } from "@/lib/notifications/push";
import { authorizeMatchWriter } from "@/lib/auth/matchAccess";

/** Notifies fans following either team when their match goes live. Called
 * fire-and-forget from ScorerConsole.startMatch() — failures here should
 * never block the scorer from running the match.
 *
 * Gated: this route pushes copy, under Fenrix's name, to every fan following
 * either team. Only the device actually scoring the match may trigger it. */
export async function POST(request: Request) {
  const { matchId, scorerToken } = await request.json();
  const access = await authorizeMatchWriter(matchId, scorerToken);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const supabase = createAdminClient();
  const { data: match } = await supabase
    .from("matches")
    .select("id, home_team_id, away_team_id, home_team:teams!matches_home_team_id_fkey(name), away_team:teams!matches_away_team_id_fkey(name)")
    .eq("id", matchId)
    .single();

  if (!match) return NextResponse.json({ error: "match not found" }, { status: 404 });

  const homeTeam = match.home_team as unknown as { name: string };
  const awayTeam = match.away_team as unknown as { name: string };

  const { data: follows } = await supabase
    .from("user_follows")
    .select("user_id")
    .eq("entity_type", "team")
    .in("entity_id", [match.home_team_id, match.away_team_id]);

  const userIds = [...new Set((follows ?? []).map((f) => f.user_id))];

  await sendPushToUsers(userIds, {
    title: "Live now",
    body: `${homeTeam?.name ?? "Home"} vs ${awayTeam?.name ?? "Away"} just kicked off.`,
    url: `/match/${matchId}`,
  });

  return NextResponse.json({ notified: userIds.length });
}
