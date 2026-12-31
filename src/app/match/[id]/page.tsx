import { MatchRetry } from "@/components/matches/MatchRetry";
import { readMatch, type MissingMatchData } from "@/lib/match/readMatch";
import { publicRecapUrl } from "@/lib/cloudinary/recapCard";
import { leagueResults } from "@/lib/standings/leagueResults";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { notFound } from "next/navigation";
import { LiveMatchView } from "@/components/matches/LiveMatchView";
import { computeStandings } from "@/lib/utils/standings";
import { formatMatchScoreline } from "@/lib/utils/matchResult";
import { roundLabel } from "@/lib/tournaments/bracket";
import type { Match, MatchEvent, MatchLineup, MatchPhoto, Player, Sport } from "@/lib/supabase/types";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { data: match } = await readMatch(createPublicClient()
    .from("matches")
    .select("home_team:teams!matches_home_team_id_fkey(name), away_team:teams!matches_away_team_id_fkey(name), status, home_score, away_score, home_shootout_score, away_shootout_score, home_team_id, away_team_id")
    .eq("id", id)
    .maybeSingle());
  if (!match) return { title: "Match" };

  const home = (match.home_team as unknown as { name?: string } | null)?.name ?? "TBD";
  const away = (match.away_team as unknown as { name?: string } | null)?.name ?? "TBD";
  const played = match.status === "finished" && match.home_score !== null && match.away_score !== null;
  const title = played ? `${home} ${formatMatchScoreline(match as unknown as Match)} ${away}` : `${home} vs ${away}`;
  return {
    title,
    description: played
      ? `Final result: ${home} ${match.home_score}-${match.away_score} ${away}. Full match stats, events and lineups on Fenrix.`
      : `Match preview and live score for ${home} vs ${away} on Fenrix.`,
  };
}

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) notFound();
  const [result, { data: events }, { data: lineups }, { data: photos }] = await Promise.all([
    readMatch(supabase
      .from("matches")
      .select(`*, home_team:teams!matches_home_team_id_fkey(*), away_team:teams!matches_away_team_id_fkey(*), season:seasons(*, sport:sports(*))`)
      .eq("id", id)
      .maybeSingle()),
    readMatch(supabase
      .from("match_events")
      .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
      .eq("match_id", id)
      .order("created_at", { ascending: false })),
    // RLS already hides drafts from the public; the explicit filter keeps
    // admin/scorer sessions from leaking their own drafts onto the fan page.
    readMatch(supabase
      .from("match_lineups")
      .select("*, player:players(*)")
      .eq("match_id", id)
      .not("submitted_at", "is", null)),
    readMatch(supabase.from("match_photos").select("*").eq("match_id", id).order("created_at", { ascending: false })),
  ]);

  if (result.available && !result.data) notFound();
  const match = result.data;
  if (!match?.season?.sport) {
    return <MatchRetry message="This match could not load. Check your connection and try again." />;
  }

  const { data: roster } = await readMatch(supabase
    .from("players")
    .select("*")
    .in("team_id", [match.home_team_id, match.away_team_id])
    .eq("is_active", true)
    .order("jersey_number", { ascending: true }));

  const missing: MissingMatchData[] = [];
  if (!events) missing.push("events");
  if (!lineups) missing.push("lineups");
  if (!roster) missing.push("roster");
  if (!photos) missing.push("photos");

  // Scoreboard team records come from the same standings table the /standings
  // page uses. Basketball reads W–L + seed; football additionally reads draws
  // and points, since a football table is points-based.
  const sportSlug = match.season.sport.slug as string;
  let standings:
    | Record<string, { wins: number; losses: number; rank: number; draws?: number; points?: number }>
    | null = null;
  if (!match.season.is_tournament && (sportSlug === "basketball" || sportSlug === "football")) {
    // An unavailable table must never take down live scoring or show invented records.
    const data = await leagueResults(supabase, match.season_id).catch(() => null);
    if (data) {
      const table = computeStandings({
        teams: data.teams,
        matches: data.results,
        season: match.season,
        sportSlug,
      });
      standings = Object.fromEntries(
        table.map((row, index) => [
          row.team_id,
          { wins: row.won, losses: row.lost, rank: index + 1, draws: row.drawn, points: row.points },
        ])
      );
    }
  }

  // Knockout context: if this fixture is a bracket tie, resolve its round name
  // ("Semi-Final", "Final") so the header shows the round instead of a
  // meaningless matchday. Football cups are single matches — never a series.
  let knockoutRound: string | null = null;
  const { data: node } = await supabase
    .from("tournament_nodes")
    .select("round_number, season_id")
    .eq("match_id", id)
    .maybeSingle();
  if (node) {
    const { data: siblingRounds } = await supabase
      .from("tournament_nodes")
      .select("round_number")
      .eq("season_id", node.season_id);
    const totalRounds = siblingRounds?.length ? Math.max(...siblingRounds.map((r) => r.round_number as number)) : 0;
    // Bracket columns are plural ("Semi-finals"); a single tie reads singular.
    if (totalRounds) knockoutRound = roundLabel(node.round_number as number, totalRounds).replace(/finals$/, "final");
  }

  return (
    <>
      {/* LiveMatchView shows the scoreboard visually but never emits a real
       *  <h1> (audit fix: /match/[id] had no <h1>). */}
      <h1 className="sr-only">
        {match.home_team?.name ?? "TBD"} vs {match.away_team?.name ?? "TBD"}
      </h1>
      <LiveMatchView
        key={id + missing.join()}
        missing={missing}
        match={{ ...match, recap_card_url: match.recap_card_url ? publicRecapUrl(match.recap_card_url, match.id) : null } as Match}
        initialEvents={(events ?? []) as MatchEvent[]}
        sport={match.season.sport as Sport}
        roster={(roster ?? []) as Player[]}
        lineups={(lineups ?? []) as MatchLineup[]}
        standings={standings}
        knockoutRound={knockoutRound}
        photos={(photos ?? []) as MatchPhoto[]}
      />
    </>
  );
}
