import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import { ScorerConsoleRouter, type ScorerRole } from "@/components/scorer/ScorerConsoleRouter";
import type { TwoLeggedContext } from "@/lib/scorer/useScorerEngine";
import type { Match, Sport } from "@/lib/supabase/types";

/**
 * The no-login door for a Home Scorer / Away Scorer / Timekeeper link.
 *
 * Mirrors /scorer/[id] exactly, except the visitor here has no Supabase auth
 * session at all — the token itself (resolved through the admin-issued,
 * match-scoped scorer_token_resolve RPC) is the only credential. It lives
 * outside the /scorer route tree specifically so it never inherits that
 * segment's layout, which hard-redirects anyone without a System_Admin or
 * School_Scorer session to /login.
 */
export default async function ScoreTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();

  const { data: resolved } = await supabase.rpc("scorer_token_resolve", { p_token: token }).maybeSingle();
  if (!resolved) notFound();

  const { role, match_id: matchId } = resolved as { role: ScorerRole; match_id: string };

  const { data: match } = await supabase
    .from("matches")
    .select(`
      *,
      home_team:teams!matches_home_team_id_fkey(*),
      away_team:teams!matches_away_team_id_fkey(*),
      season:seasons(*, sport:sports(*))
    `)
    .eq("id", matchId)
    .single();

  if (!match) notFound();
  if (match.status === "finished" || match.status === "cancelled") {
    // Same as an authenticated role-scoped device: once the match is over,
    // this link lands on the public page of the game it just scored.
    redirect(`/match/${matchId}`);
  }

  const sport = match.season?.sport as Sport | undefined;
  if (!sport) notFound();

  const [{ data: homePlayers }, { data: awayPlayers }] = await Promise.all([
    supabase.from("players").select("*").eq("team_id", match.home_team_id).eq("is_active", true).order("jersey_number"),
    supabase.from("players").select("*").eq("team_id", match.away_team_id).eq("is_active", true).order("jersey_number"),
  ]);

  // Two-legged tie context (football only) — mirrors /scorer/[id] exactly;
  // see the comment there for why leg 1 vs leg 2 changes what ET/penalties
  // are allowed.
  let twoLeggedContext: TwoLeggedContext | null = null;
  if (sport.slug === "football") {
    const { data: node } = await supabase
      .from("tournament_nodes")
      .select("match_id, leg2_match_id")
      .eq("two_legged", true)
      .or(`match_id.eq.${matchId},leg2_match_id.eq.${matchId}`)
      .maybeSingle();
    if (node?.match_id === matchId) {
      twoLeggedContext = { isFirstLeg: true };
    } else if (node?.leg2_match_id === matchId && node.match_id) {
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
      // Without this the console rendered but every write silently failed:
      // a token device has no auth session for the RLS policies to key off.
      scorerToken={token}
      twoLeggedContext={twoLeggedContext}
    />
  );
}
