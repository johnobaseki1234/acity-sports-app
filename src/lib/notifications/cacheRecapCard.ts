import "server-only";
import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildRecapCardUrl } from "@/lib/cloudinary/recapCard";

/** Football goals or basketball points per player, from raw match_events —
 *  best-effort like the rest of the app's derived stats (volleyball has no
 *  natural "top scorer" and is skipped). */
function computeTopScorerLine(
  sportSlug: string,
  events: { event_type: string; period: number | null; player_id: string | null }[],
  playerNames: Map<string, string>
): string | null {
  const tally = new Map<string, number>();

  for (const e of events) {
    if (!e.player_id) continue;
    let weight = 0;
    if (sportSlug === "football" && (e.event_type === "goal" || e.event_type === "penalty_scored") && (e.period ?? 1) < FOOTBALL_SHOOTOUT_PERIOD) weight = 1;
    if (sportSlug === "basketball") {
      if (e.event_type === "points_2") weight = 2;
      else if (e.event_type === "points_3") weight = 3;
      else if (e.event_type === "free_throw_made") weight = 1;
    }
    if (weight > 0) tally.set(e.player_id, (tally.get(e.player_id) ?? 0) + weight);
  }

  let topId: string | null = null;
  let topValue = 0;
  for (const [id, value] of tally) {
    if (value > topValue) {
      topId = id;
      topValue = value;
    }
  }
  if (!topId || topValue <= 0) return null;

  const name = playerNames.get(topId) ?? "Unknown";
  const label = sportSlug === "football" ? (topValue === 1 ? "goal" : "goals") : "pts";
  return `Top Scorer: ${name} (${topValue} ${label})`;
}

export async function cacheRecapCard(matchId: string) {
  const supabase = createAdminClient();
  const { data: match } = await supabase
    .from("matches")
    .select(`
      id, home_score, away_score,
      home_team:teams!matches_home_team_id_fkey(name, short_name),
      away_team:teams!matches_away_team_id_fkey(name, short_name),
      season:seasons(sport:sports(name, slug))
    `)
    .eq("id", matchId)
    .eq("status", "finished")
    .single();

  if (!match) return NextResponse.json({ error: "match not found" }, { status: 404 });

  const homeTeam = match.home_team as unknown as { name: string; short_name: string };
  const awayTeam = match.away_team as unknown as { name: string; short_name: string };
  const sport = (match.season as unknown as { sport?: { name: string; slug: string } })?.sport;
  if (!sport) return NextResponse.json({ error: "match has no sport" }, { status: 400 });

  const { data: events, error: eventsError } = await supabase
    .from("match_events")
    .select("event_type, period, player_id")
    .eq("match_id", matchId)
    .is("voided_at", null);
  if (eventsError) throw new Error("Match ledger unavailable");

  const playerIds = [...new Set((events ?? []).map((e) => e.player_id).filter(Boolean) as string[])];
  const { data: players } = playerIds.length
    ? await supabase.from("players").select("id, name").in("id", playerIds)
    : { data: [] };
  const playerNames = new Map((players ?? []).map((p) => [p.id as string, p.name as string]));

  const topScorerLine = computeTopScorerLine(sport.slug, events ?? [], playerNames);

  const url = buildRecapCardUrl({
    homeTeamName: homeTeam.short_name || homeTeam.name,
    awayTeamName: awayTeam.short_name || awayTeam.name,
    homeScore: match.home_score ?? 0,
    awayScore: match.away_score ?? 0,
    sportName: sport.name,
    topScorerLine,
  });

  const saved = await supabase.from("matches").update({ recap_card_url: url }).eq("id", matchId).eq("status", "finished").select("id").single();
  if (saved.error) throw new Error("Card unavailable");

  return NextResponse.json({ url });
}
