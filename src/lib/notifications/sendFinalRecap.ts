import "server-only";
import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushToUsers } from "@/lib/notifications/push";
import { generateMatchRecap } from "@/lib/notifications/recap";

export async function sendFinalRecap(matchId: string) {
  const supabase = createAdminClient();
  const { data: match } = await supabase
    .from("matches")
    .select(`
      id, home_team_id, away_team_id, home_score, away_score,
      home_team:teams!matches_home_team_id_fkey(id, name, short_name),
      away_team:teams!matches_away_team_id_fkey(id, name, short_name),
      season:seasons(sport:sports(slug))
    `)
    .eq("id", matchId)
    .eq("status", "finished")
    .single();

  if (!match) return NextResponse.json({ error: "match not found" }, { status: 404 });

  const homeTeam = match.home_team as unknown as { id: string; name: string; short_name: string };
  const awayTeam = match.away_team as unknown as { id: string; name: string; short_name: string };
  const sportSlug = (match.season as unknown as { sport?: { slug: string } })?.sport?.slug ?? "football";

  const { data: events, error: eventsError } = await supabase
    .from("match_events")
    .select("event_type, period, team_id, player_id, assist_player_id, player:players!match_events_player_id_fkey(name), assist_player:players!match_events_assist_player_id_fkey(name)")
    .eq("match_id", matchId)
    .is("voided_at", null);
  if (eventsError) throw new Error("Match ledger unavailable");

  const recap = await generateMatchRecap({
    sportSlug,
    homeTeam,
    awayTeam,
    homeScore: match.home_score ?? 0,
    awayScore: match.away_score ?? 0,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    events: (events ?? []).filter(e => sportSlug !== "football" || (e.period ?? 1) < FOOTBALL_SHOOTOUT_PERIOD) as any,
  });

  const playerIds = [
    ...new Set((events ?? []).flatMap((e) => [e.player_id, e.assist_player_id]).filter(Boolean) as string[]),
  ];

  const { data: follows, error: followError } = await supabase
    .from("user_follows")
    .select("user_id")
    .or(
      [
        `and(entity_type.eq.team,entity_id.in.(${[match.home_team_id, match.away_team_id].join(",")}))`,
        playerIds.length > 0 ? `and(entity_type.eq.player,entity_id.in.(${playerIds.join(",")}))` : undefined,
      ]
        .filter(Boolean)
        .join(",")
    );

  if (followError) throw new Error("Followers unavailable");
  const userIds = [...new Set((follows ?? []).map((f) => f.user_id))];

  await sendPushToUsers(userIds, { ...recap, url: `/match/${matchId}` });

  return NextResponse.json({ notified: userIds.length, recap });
}
