import { readMatchCovers } from "@/lib/match/cover";
import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/public";
import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";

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

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: matchId } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(matchId)) return new Response(null, { status: 404 });
  const supabase = createPublicClient();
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
  if (!sport || !homeTeam || !awayTeam) return NextResponse.json({ error: "match has no sport" }, { status: 400 });

  const { data: events, error: eventsError } = await supabase
    .from("match_events")
    .select("event_type, period, player_id")
    .eq("match_id", matchId)
    .is("voided_at", null);
  if (eventsError) return new Response(null, { status: 503 });

  const playerIds = [...new Set((events ?? []).map((e) => e.player_id).filter(Boolean) as string[])];
  const { data: players } = playerIds.length
    ? await supabase.from("players").select("id, name").in("id", playerIds)
    : { data: [] };
  const playerNames = new Map((players ?? []).map((p) => [p.id as string, p.name as string]));

  const topScorerLine = computeTopScorerLine(sport.slug, events ?? [], playerNames);

  const covers = await readMatchCovers(supabase, [matchId]);
  let photo: string | undefined;
  if (covers[matchId]) {
    try {
      const response = await fetch(covers[matchId], { redirect: "error", signal: AbortSignal.timeout(3500) });
      if (response.ok && response.headers.get("content-type")?.startsWith("image/jpeg")) {
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes[0] === 0xff && bytes[1] === 0xd8) photo = "data:image/jpeg;base64," + bytes.toString("base64");
      }
    } catch { /* Keep the scorecard available during a photo service outage. */ }
  }

  const names = [homeTeam, awayTeam].map(team => (team.short_name || team.name).slice(0, 18));
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#0d0e10", color: "white", fontWeight: 700, borderTop: "16px solid #ccff00" }}>
      {photo && <img alt="" src={photo} width={1080} height={1080} style={{ position: "absolute", top: 0, left: 0, objectFit: "cover", opacity: 0.5 }} />}
      <div style={{ fontSize: 56, letterSpacing: 9, color: "#ccff00" }}>FENRIX</div>
      <div style={{ fontSize: 32, marginTop: 34 }}>{sport.name.toUpperCase() + " · FULL TIME"}</div>
      <div style={{ display: "flex", alignItems: "center", marginTop: 88, fontSize: 48 }}>
        {names.map((name, i) => <div key={i} style={{ display: "flex", width: 480, justifyContent: "center", fontSize: name.length > 12 ? 34 : 48 }}>{name}</div>)}
      </div>
      <div style={{ display: "flex", fontSize: 180, color: "#ccff00", alignItems: "center" }}>
        <div style={{ display: "flex", width: 430, justifyContent: "center" }}>{match.home_score ?? 0}</div>
        <div style={{ display: "flex", width: 50, justifyContent: "center", color: "#888", fontSize: 90 }}>–</div>
        <div style={{ display: "flex", width: 430, justifyContent: "center" }}>{match.away_score ?? 0}</div>
      </div>
      {topScorerLine && <div style={{ marginTop: 84, fontSize: 30, color: "#ddd" }}>{topScorerLine}</div>}
    </div>,
    { width: 1080, height: 1080, headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } }
  );
}
