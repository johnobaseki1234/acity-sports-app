import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushToUsers } from "@/lib/notifications/push";
import { formatPushKeyMoment } from "@/lib/notifications/formatter";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Notifies fans following either team (and the scoring player, for goals)
 * of an in-game key moment: a football goal or a basketball quarter ending.
 * Called fire-and-forget from ScorerConsole right after the event/score is
 * committed — failures here should never block scoring. */
export async function POST(request: Request) {
  const { matchId, eventType, playerId, playerName, quarterNumber } = await request.json();
  if (!matchId || !eventType || !UUID_RE.test(matchId)) {
    return NextResponse.json({ error: "matchId and eventType required" }, { status: 400 });
  }
  // playerId feeds a raw PostgREST `.or()` filter string below — only ever
  // interpolate it once it's confirmed to be a UUID, never the raw input.
  const safePlayerId = typeof playerId === "string" && UUID_RE.test(playerId) ? playerId : null;

  const supabase = createAdminClient();
  const { data: match } = await supabase
    .from("matches")
    .select(`
      id, home_team_id, away_team_id, home_score, away_score,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(sport:sports(slug))
    `)
    .eq("id", matchId)
    .single();

  if (!match) return NextResponse.json({ error: "match not found" }, { status: 404 });

  const homeTeam = match.home_team as unknown as { name: string };
  const awayTeam = match.away_team as unknown as { name: string };
  const sportSlug = (match.season as unknown as { sport?: { slug: string } })?.sport?.slug ?? "football";

  const push = formatPushKeyMoment(sportSlug, eventType, {
    leagueName: "",
    homeTeamName: homeTeam?.name ?? "Home",
    awayTeamName: awayTeam?.name ?? "Away",
    homeScore: match.home_score ?? 0,
    awayScore: match.away_score ?? 0,
    playerName,
    quarterNumber,
  });
  if (!push) return NextResponse.json({ notified: 0 });

  const { data: follows } = await supabase
    .from("user_follows")
    .select("user_id")
    .or(
      [
        `and(entity_type.eq.team,entity_id.in.(${[match.home_team_id, match.away_team_id].join(",")}))`,
        safePlayerId ? `and(entity_type.eq.player,entity_id.eq.${safePlayerId})` : undefined,
      ]
        .filter(Boolean)
        .join(",")
    );

  const userIds = [...new Set((follows ?? []).map((f) => f.user_id))];

  await sendPushToUsers(userIds, { ...push, url: `/match/${matchId}` });

  return NextResponse.json({ notified: userIds.length });
}
