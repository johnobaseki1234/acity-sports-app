import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import { ScorerConsoleRouter, type ScorerRole } from "@/components/scorer/ScorerConsoleRouter";
import type { TwoLeggedContext } from "@/lib/scorer/useScorerEngine";
import type { Match, Sport } from "@/lib/supabase/types";

export default async function ScorerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ role?: string }>;
}) {
  const { id } = await params;
  const { role: roleParam } = await searchParams;
  const role: ScorerRole =
    roleParam === "official" || roleParam === "home" || roleParam === "away"
      ? roleParam
      : "full";
  const supabase = await createClient();

  const { data: match } = await supabase
    .from("matches")
    .select(`
      *,
      home_team:teams!matches_home_team_id_fkey(*),
      away_team:teams!matches_away_team_id_fkey(*),
      season:seasons(*, sport:sports(*))
    `)
    .eq("id", id)
    .single();

  if (!match) notFound();
  if (match.status === "finished" || match.status === "cancelled") {
    // Role-scoped scoring devices never see the admin console — after full
    // time their link lands on the public page of the game they just scored.
    redirect(role === "full" ? "/admin" : `/match/${id}`);
  }

  const sport = match.season?.sport as Sport | undefined;
  if (!sport) notFound();

  const [{ data: homePlayers }, { data: awayPlayers }] = await Promise.all([
    supabase.from("players").select("*").eq("team_id", match.home_team_id).eq("is_active", true).order("jersey_number"),
    supabase.from("players").select("*").eq("team_id", match.away_team_id).eq("is_active", true).order("jersey_number"),
  ]);

  // Two-legged tie context (football only): this match's own row has no idea
  // it's leg 1 or leg 2 — that linkage lives on tournament_nodes. Resolving
  // it here means the scorer console can correctly withhold Extra Time /
  // Penalties on leg 1 (a level or losing scoreline just carries to leg 2 on
  // aggregate) and check the AGGREGATE, not leg 2's own score, once there.
  let twoLeggedContext: TwoLeggedContext | null = null;
  if (sport.slug === "football") {
    const { data: node } = await supabase
      .from("tournament_nodes")
      .select("match_id, leg2_match_id")
      .eq("two_legged", true)
      .or(`match_id.eq.${id},leg2_match_id.eq.${id}`)
      .maybeSingle();
    if (node?.match_id === id) {
      twoLeggedContext = { isFirstLeg: true };
    } else if (node?.leg2_match_id === id && node.match_id) {
      const { data: leg1 } = await supabase
        .from("matches")
        .select("home_team_id, away_team_id, home_score, away_score")
        .eq("id", node.match_id)
        .single();
      if (leg1) {
        twoLeggedContext = {
          isFirstLeg: false,
          leg1HomeTeamId: leg1.home_team_id,
          leg1AwayTeamId: leg1.away_team_id,
          leg1HomeScore: leg1.home_score ?? 0,
          leg1AwayScore: leg1.away_score ?? 0,
        };
      }
    }
  }

  // ScorerConsoleRouter picks the right console (volleyball / basketball /
  // football) by sport — see that file for why.
  return (
    <ScorerConsoleRouter
      match={match as Match}
      sport={sport}
      homePlayers={homePlayers ?? []}
      awayPlayers={awayPlayers ?? []}
      role={role}
      twoLeggedContext={twoLeggedContext}
    />
  );
}
