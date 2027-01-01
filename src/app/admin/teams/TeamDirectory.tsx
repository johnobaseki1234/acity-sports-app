"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarRange, Search, Shield } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { AdminRowActions } from "@/components/admin/AdminRowActions";
import { setTeamHidden, deleteTeam } from "./actions";
import type { Season, Sport, Team } from "@/lib/supabase/types";

export type DirectoryTeam = Pick<Team, "id" | "name" | "short_name" | "logo_url" | "primary_color" | "is_active">;
type DirectorySeason = Pick<Season, "id" | "name" | "is_active" | "start_date" | "end_date"> & {
  sport: Pick<Sport, "name" | "slug"> | null;
};

type DirectoryProps = {
  teams: DirectoryTeam[];
  seasons: DirectorySeason[];
  registrations: { season_id: string; team_id: string }[];
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

export function TeamDirectory({ teams, seasons, registrations }: DirectoryProps) {
  const [query, setQuery] = useState("");
  const [sport, setSport] = useState("");
  const [league, setLeague] = useState("");
  const sports = new Map(seasons.flatMap(s => s.sport ? [[s.sport.slug, s.sport.name] as const] : []));
  const available = seasons.filter(s => !sport || s.sport?.slug === sport);
  const needle = normalize(query);
  const filtering = Boolean(query.trim() || league || sport);
  const memberships = new Map<string, Set<string>>();
  for (const row of registrations) {
    const ids = memberships.get(row.team_id) ?? new Set<string>();
    ids.add(row.season_id);
    memberships.set(row.team_id, ids);
  }
  const matching = teams.filter(t => normalize(t.name).includes(needle) || normalize(t.short_name ?? "").includes(needle));
  const seasonsWithTeams = available
    .filter(s => !league || s.id === league)
    .map(s => ({ ...s, teams: matching.filter(t => memberships.get(t.id)?.has(s.id)) }))
    .filter(s => !filtering || s.teams.length > 0);
  const unassignedTeams = !sport && (!league || league === "unassigned")
    ? matching.filter(t => !memberships.has(t.id)) : [];
  const visible = new Set([...seasonsWithTeams.flatMap(s => s.teams), ...unassignedTeams]);

  function reset() {
    setQuery("");
    setSport("");
    setLeague("");
  }

  return (
    <>
      <section aria-label="Team filters" className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1.5fr]">
          <div className="col-span-2 min-w-0 sm:col-span-1">
            <label htmlFor="team-search" className="label">Team name</label>
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input id="team-search" type="search" className="input pl-10" placeholder="Name or abbreviation"
                value={query} onChange={e => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="min-w-0">
            <label htmlFor="team-sport" className="label">Sport</label>
            <select id="team-sport" className="input" value={sport} onChange={e => {
              const next = e.target.value;
              setSport(next);
              if (next && !seasons.some(s => s.id === league && s.sport?.slug === next)) setLeague("");
            }}>
              <option value="">All sports</option>
              {Array.from(sports, ([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="team-league" className="label">League</label>
            <select id="team-league" className="input" value={league} onChange={e => setLeague(e.target.value)}>
              <option value="">All leagues</option>
              {available.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              {!sport && <option value="unassigned">Unassigned</option>}
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span role="status" className="text-zinc-400">{visible.size} of {teams.length} teams</span>
          {filtering && <button type="button" className="font-bold text-fenrix-volt" onClick={reset}>Clear filters</button>}
        </div>
      </section>
      {/* Seasons / Leagues */}
      {filtering && visible.size === 0 ? (
        <EmptyCard icon={<Search className="h-8 w-8" />} message="No teams match these filters." />
      ) : seasons.length === 0 ? (
        <EmptyCard icon={<CalendarRange className="h-8 w-8" strokeWidth={1.75} />} message="No leagues yet. Create a league to get started." />
      ) : (
        <div className="space-y-6">
          {seasonsWithTeams.map((season) => (
            <div
              key={season.id}
              className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-lg"
            >
              {/* Season header */}
              <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white/40 dark:bg-zinc-800/40">
                <div className="flex items-center gap-3">
                  <SportIcon slug={season.sport?.slug} className="h-5 w-5 text-fenrix-volt" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-zinc-900 dark:text-white">{season.name}</span>
                      {season.is_active && (
                        <span className="text-[10px] font-bold bg-fenrix-volt/10 text-fenrix-volt border border-fenrix-volt/25 px-2 py-0.5 rounded-full">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      {new Date(season.start_date).toLocaleDateString("en-GB", { timeZone: "Africa/Accra" })} – {new Date(season.end_date).toLocaleDateString("en-GB", { timeZone: "Africa/Accra" })}
                    </div>
                  </div>
                </div>
                <Link
                  href={`/admin/seasons/${season.id}`}
                  className="text-sm font-semibold text-fenrix-volt hover:underline shrink-0"
                >
                  Edit League
                </Link>
              </div>

              {/* Teams in this season */}
              {season.teams.length === 0 ? (
                <div className="px-5 py-6 text-sm text-zinc-400 text-center">
                  No teams enrolled in this league yet.
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {season.teams.map((team) => (
                    <TeamRow key={team.id} team={team} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Teams not assigned to any league */}
      {unassignedTeams.length > 0 && (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-lg">
          <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white/40 dark:bg-zinc-800/40">
            <span className="font-bold text-sm text-zinc-500 dark:text-zinc-400">Teams not in any league</span>
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {unassignedTeams.map((team) => (
              <TeamRow key={team.id} team={team} />
            ))}
          </div>
        </div>
      )}

      {!filtering && teams.length === 0 && seasons.length > 0 && (
        <EmptyCard icon={<Shield className="h-8 w-8" strokeWidth={1.75} />} message="No teams yet. Add your first team to get started." />
      )}
    </>
  );
}

function TeamRow({ team }: { team: DirectoryTeam }) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-4">
      <div className="flex min-w-0 items-center gap-2 break-words">
        {team.logo_url ? (
          <div className="relative w-10 h-10 rounded-2xl overflow-hidden bg-white/5 border border-zinc-200 dark:border-white/10 shadow-sm shrink-0">
            <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="40px" />
          </div>
        ) : (
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center text-white text-xs font-black shadow-sm shrink-0"
            style={{ backgroundColor: team.primary_color || "#dc2626" }}
          >
            {team.short_name?.slice(0, 3).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-sm text-zinc-900 dark:text-white">{team.name}</span>
            {team.is_active === false && (
              <span className="text-[10px] font-bold uppercase bg-amber-400/10 text-amber-500 border border-amber-400/25 px-1.5 py-0.5 rounded-full">
                Archived
              </span>
            )}
          </div>
          <div className="text-xs text-zinc-400">{team.short_name}</div>
        </div>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <Link
          href={`/admin/teams/${team.id}`}
          className="text-sm font-semibold text-fenrix-volt hover:underline"
        >
          Edit
        </Link>
        <AdminRowActions
          id={team.id}
          isHidden={team.is_active === false}
          onToggle={setTeamHidden}
          onDelete={deleteTeam}
          entityLabel="team"
        />
      </div>
    </div>
  );
}

function EmptyCard({ icon, message }: { icon: React.ReactNode; message: string }) {
  return (
    <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl py-14 text-center shadow-lg">
      <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-3xl bg-fenrix-volt/10 text-fenrix-volt">
        {icon}
      </div>
      <p className="text-zinc-500 dark:text-zinc-400">{message}</p>
    </div>
  );
}
