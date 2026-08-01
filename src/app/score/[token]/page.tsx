import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import { ScorerConsole, type ScorerRole } from "@/components/scorer/ScorerConsole";
import { VolleyballScorerConsole } from "@/components/scorer/VolleyballScorerConsole";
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

  if (sport.slug === "volleyball") {
    return (
      <VolleyballScorerConsole
        match={match as Match}
        sport={sport}
        homePlayers={homePlayers ?? []}
        awayPlayers={awayPlayers ?? []}
        role={role}
        // Without this the console rendered but every write silently failed:
        // a token device has no auth session for the RLS policies to key off.
        scorerToken={token}
      />
    );
  }

  return (
    <ScorerConsole
      match={match as Match}
      sport={sport}
      homePlayers={homePlayers ?? []}
      awayPlayers={awayPlayers ?? []}
      role={role}
      scorerToken={token}
    />
  );
}
