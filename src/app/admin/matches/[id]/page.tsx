import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { ClipboardList, ExternalLink, Radio, Image as ImageIcon } from "lucide-react";
import LineupBuilder from "@/components/matches/LineupBuilder";
import ReopenMatchButton from "@/components/admin/ReopenMatchButton";
import ForfeitMatchButton from "@/components/admin/ForfeitMatchButton";
import { SportIcon } from "@/components/ui/SportIcon";
import { formatMatchDate, formatMatchTime } from "@/lib/utils/match";
import type { Match, Sport, Team } from "@/lib/supabase/types";

type PageProps = { params: Promise<{ id: string }> };

export default async function AdminMatchPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();

  // Sport hangs off the season, not the match — the old version of this page
  // read match.sport_id (which doesn't exist) and 404'd on every match.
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
  const sport = match.season?.sport as Sport | undefined;
  if (!sport) notFound();

  const typedMatch = match as Match;
  const homeTeam = typedMatch.home_team as Team;
  const awayTeam = typedMatch.away_team as Team;
  const supportsLineups = sport.slug === "football" || sport.slug === "basketball";
  const canScore = ["scheduled", "live", "halftime"].includes(typedMatch.status);

  return (
    <div className="space-y-6">
      {/* Match header */}
      <div className="bg-zinc-900/70 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
              <SportIcon slug={sport.slug} className="h-4 w-4 text-fenrix-volt" />
              {typedMatch.season?.name} · {formatMatchDate(typedMatch.scheduled_at)} {formatMatchTime(typedMatch.scheduled_at)}
              {typedMatch.venue ? ` · ${typedMatch.venue}` : ""}
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white">
              {homeTeam?.name} <span className="text-zinc-500 font-light">vs</span> {awayTeam?.name}
            </h1>
            <p className="text-xs font-bold uppercase tracking-wider text-fenrix-volt mt-1">{typedMatch.status}</p>
          </div>
          <div className="flex gap-2">
            {canScore && (
              <Link href={`/scorer/${typedMatch.id}`} className="btn-primary gap-2 text-sm">
                <Radio className="h-4 w-4" /> Scorer Console
              </Link>
            )}
            {typedMatch.status === "finished" && <ReopenMatchButton matchId={typedMatch.id} />}
            {["cancelled", "postponed"].includes(typedMatch.status) && (
              <ForfeitMatchButton
                matchId={typedMatch.id}
                homeName={homeTeam?.short_name ?? homeTeam?.name ?? "Home"}
                awayName={awayTeam?.short_name ?? awayTeam?.name ?? "Away"}
              />
            )}
            <Link href={`/admin/matches/${typedMatch.id}/photos`} className="btn-ghost gap-2 text-sm">
              <ImageIcon className="h-4 w-4" /> Photos
            </Link>
            <Link href={`/match/${typedMatch.id}`} className="btn-ghost gap-2 text-sm">
              <ExternalLink className="h-4 w-4" /> Public Page
            </Link>
          </div>
        </div>
      </div>

      {/* Lineups */}
      {supportsLineups ? (
        <div className="space-y-8">
          {[
            { team: homeTeam, label: "Home" },
            { team: awayTeam, label: "Away" },
          ].map(({ team, label }) =>
            team ? (
              <section key={team.id} className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <ClipboardList className="h-4 w-4 text-fenrix-volt" />
                  <h2 className="text-sm font-black uppercase tracking-wider text-zinc-200">
                    {label} Lineup — <span style={{ color: team.primary_color }}>{team.name}</span>
                  </h2>
                </div>
                <LineupBuilder
                  teamId={team.id}
                  matchId={typedMatch.id}
                  sportSlug={sport.slug as "football" | "basketball"}
                  squadSize={typedMatch.season?.squad_size ?? null}
                  scheduledAt={typedMatch.scheduled_at}
                  seasonId={typedMatch.season?.id ?? null}
                />
              </section>
            ) : null
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 py-10 text-center text-sm text-zinc-500">
          Lineup management isn&apos;t available for {sport.name} yet.
        </div>
      )}
    </div>
  );
}
