import { NextResponse } from "next/server";
import { authorizeMatchWriter } from "@/lib/auth/matchAccess";
import { createAdminClient } from "@/lib/supabase/admin";
import { canFinish } from "@/lib/scorer/finish";
import { sendFinalRecap } from "@/lib/notifications/sendFinalRecap";
import { cacheRecapCard } from "@/lib/notifications/cacheRecapCard";
import { runProgression } from "@/lib/competitions/seeding";
import { computeShootoutState } from "@/lib/football/shootout";
import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";
import type { Match } from "@/lib/supabase/types";

const conflict = () => NextResponse.json({ error: "Refresh and verify the period and score before finishing." }, { status: 409 });

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id = body?.matchId;
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return conflict();
  const access = await authorizeMatchWriter(id, body?.scorerToken, { officialOnly: true });
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const db = createAdminClient();
  const { data, error } = await db.from("matches")
    .select("*, season:seasons(sport:sports(slug,periods))").eq("id", id).single();
  const match = data as unknown as Match;
  const sport = match?.season?.sport;
  if (error || !sport) return conflict();
  if (!canFinish(match, sport.slug, Number(sport.periods?.count), body.expected)) return conflict();

  if (sport.slug === "football" && match.current_period >= FOOTBALL_SHOOTOUT_PERIOD) {
    const { data: kicks, error } = await db.from("match_events").select("team_id,event_type")
      .eq("match_id", id).gte("period", FOOTBALL_SHOOTOUT_PERIOD).is("voided_at", null)
      .in("event_type", ["penalty_scored", "penalty_miss", "penalty_missed"]).order("sequence").order("created_at").order("id");
    if (error || !kicks || kicks.some(k => k.team_id !== match.home_team_id && k.team_id !== match.away_team_id)) return conflict();
    const state = computeShootoutState(kicks.map(k => ({
      side: k.team_id === match.home_team_id ? "home" : "away", scored: k.event_type === "penalty_scored",
    })));
    if (!state.isComplete || state.homeScore !== match.home_shootout_score || state.awayScore !== match.away_shootout_score) return conflict();
  }

  // Only the winner of this conditional transition may dispatch follow-up work.
  // Never accept a score, season, team, recipient or schedule from the caller.
  let update = db.from("matches").update({
    status: "finished", clock_running: false, finished_at: new Date().toISOString(),
  })
    .eq("id", id).eq("status", "live").eq("season_id", match.season_id)
    .eq("home_team_id", match.home_team_id).eq("away_team_id", match.away_team_id)
    .eq("current_period", match.current_period).eq("home_score", match.home_score).eq("away_score", match.away_score);
  for (const key of ["home_shootout_score", "away_shootout_score"] as const) {
    update = match[key] == null ? update.is(key, null) : update.eq(key, match[key]);
  }
  const saved = await update.select("id").maybeSingle();
  if (saved.error || !saved.data) return conflict();

  const marker = async (event_type: string) => !(await db.from("match_events").insert({
    match_id: id, event_type, team_id: match.home_team_id, period: match.current_period,
  })).error;
  const pending: string[] = [];
  if (!(await marker("match_end").catch(() => false))) pending.push("final marker");
  const tasks = [
    async () => (await sendFinalRecap(id)).ok,
    async () => (await cacheRecapCard(id)).ok,
    async () => (await runProgression(db, match.season_id, {})).ok,
  ];
  const outcomes = await Promise.allSettled(tasks.map(task => task()));
  outcomes.forEach((outcome, i) => {
    if (outcome.status === "rejected" || !outcome.value) {
      pending.push(["notifications", "recap card", "competition update"][i]);
    }
  });
  return NextResponse.json({ finished: true, pending });
}
