import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import { ScorerConsoleRouter, type ScorerRole } from "@/components/scorer/ScorerConsoleRouter";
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

  // ScorerConsoleRouter picks the right console (volleyball / basketball /
  // football) by sport — see that file for why.
  return (
    <ScorerConsoleRouter
      match={match as Match}
      sport={sport}
      homePlayers={homePlayers ?? []}
      awayPlayers={awayPlayers ?? []}
      role={role}
    />
  );
}
