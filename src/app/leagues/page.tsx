import { readPages } from "@/lib/supabase/batch";
import { MatchRetry } from "@/components/matches/MatchRetry";
﻿import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Users, Trophy } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { isSeasonLive } from "@/lib/utils/leagues";
import type { Team, Season } from "@/lib/supabase/types";

type SeasonTeamRow = {
  season_id: string;
  team: Team | Team[] | null;
};

type SeasonWithTeams = Season & { teams: Team[] };

type SportGroup = {
  slug: string;
  name: string;
  seasons: SeasonWithTeams[];
};

export const metadata = { title: "Leagues", description: "Every active league and division across football, basketball and volleyball on Fenrix." };

export default async function LeaguesPage() {
  const supabase = await createClient();

  const [seasons, seasonTeams] = await Promise.all([
    readPages<Season>((from, to) => supabase.from("seasons")
      .select("*, sport:sports(*)")
      .order("is_active", { ascending: false }).order("name").order("id").range(from, to)
    ).catch(() => null),
    readPages<SeasonTeamRow>((from, to) => supabase.from("season_teams")
      .select("season_id, team:teams(*)")
      .order("id").range(from, to)
    ).catch(() => null),
  ]);

  if (!seasons) return <MatchRetry message="Could not load leagues." />;
  let missingTeams = !seasonTeams;

  // Group teams by season.
  const teamsBySeason = new Map<string, Team[]>();
  for (const st of seasonTeams ?? []) {
    const team = Array.isArray(st.team) ? st.team[0] : st.team;
    if (!team) {
      missingTeams = true;
      continue;
    }
    const list = teamsBySeason.get(st.season_id) ?? [];
    list.push(team);
    teamsBySeason.set(st.season_id, list);
  }

  const seasonsWithTeams: SeasonWithTeams[] = seasons
    .map((s) => ({ ...s, teams: teamsBySeason.get(s.id) ?? [] }))
    .filter((s) => missingTeams || s.teams.length > 0);

  // Group seasons by sport.
  const sportMap = new Map<string, SportGroup>();
  for (const s of seasonsWithTeams) {
    const slug = s.sport?.slug ?? "unknown";
    if (!sportMap.has(slug)) {
      sportMap.set(slug, { slug, name: s.sport?.name ?? slug, seasons: [] });
    }
    sportMap.get(slug)!.seasons.push(s);
  }

  const sportGroups = [...sportMap.values()];

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <span className="grid place-items-center h-11 w-11 rounded-2xl bg-fenrix-volt/10 text-fenrix-volt">
          <Trophy className="h-6 w-6" strokeWidth={2.25} />
        </span>
        <div>
          <h1 className="text-3xl font-black tracking-tight text-white">Leagues</h1>
          {seasonTeams && !missingTeams && <p className="text-sm text-zinc-500 mt-0.5">
            {seasonsWithTeams.length} {seasonsWithTeams.length === 1 ? "league" : "leagues"} ·{" "}
            {seasonTeams.length} team enrollments
          </p>}
        </div>
      </div>

      {missingTeams && <MatchRetry message="Could not load all team registrations." />}
      {sportGroups.length === 0 && !missingTeams ? (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 py-20 text-center">
          <Trophy className="h-10 w-10 text-zinc-700 mx-auto mb-3" />
          <p className="font-semibold text-zinc-500">No leagues yet</p>
          <p className="text-sm text-zinc-600 mt-1">Seasons and teams will appear here once added.</p>
        </div>
      ) : (
        sportGroups.map((group) => (
          <section key={group.slug} className="space-y-4">
            {/* Sport header */}
            <div className="flex items-center gap-2.5">
              <SportIcon slug={group.slug} className="h-5 w-5 text-fenrix-volt" />
              <h2 className="text-xl font-black tracking-tight text-white">{group.name}</h2>
            </div>

            {/* Seasons in this sport */}
            <div className="space-y-5">
              {group.seasons.map((season) => (
                <SeasonCard key={season.id} season={season} missingTeams={missingTeams} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function SeasonCard({ season, missingTeams }: { season: SeasonWithTeams; missingTeams: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      {/* Season header row */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-white/[0.03]">
        <div className="flex items-center gap-2.5 min-w-0">
          <SportIcon slug={season.sport?.slug} className="h-4 w-4 text-zinc-500 shrink-0" />
          <h3 className="font-black text-sm text-white truncate">{season.name}</h3>
          {isSeasonLive(season) && (
            <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-fenrix-volt text-black text-[10px] font-black px-2 py-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-black animate-pulse" />
              ACTIVE
            </span>
          )}
        </div>
        {!missingTeams && <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 shrink-0 ml-4">
          <Users className="h-3.5 w-3.5" />
          {season.teams.length} team{season.teams.length !== 1 ? "s" : ""}
        </div>}
      </div>

      {/* Teams grid */}
      {season.teams.length > 0 && <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {season.teams.map((team) => (
          <TeamCard key={team.id} team={team} />
        ))}
      </div>}
    </div>
  );
}

function TeamCard({ team }: { team: Team }) {
  return (
    <Link
      href={`/team/${team.slug}`}
      className="group flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-4 hover:border-fenrix-volt/40 hover:bg-white/[0.05] transition-all active:scale-95"
    >
      {/* Team crest / color badge */}
      {team.logo_url ? (
        <div className="relative h-12 w-12 rounded-lg overflow-hidden bg-white/5">
          <RemoteImage src={team.logo_url} alt={team.name} className="object-contain" sizes="48px" />
        </div>
      ) : (
        <span
          className="grid place-items-center h-12 w-12 rounded-xl text-base font-black text-white shrink-0 shadow-md"
          style={{ background: team.primary_color ?? "#27272a" }}
        >
          {team.short_name?.slice(0, 3)}
        </span>
      )}
      <span className="text-[13px] font-bold text-zinc-200 text-center leading-snug group-hover:text-white transition-colors truncate w-full text-center">
        {team.name}
      </span>
      <span className="text-[10px] font-black uppercase tracking-wider text-fenrix-volt/70 group-hover:text-fenrix-volt transition-colors">
        View Roster
      </span>
    </Link>
  );
}
