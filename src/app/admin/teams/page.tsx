import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Plus, Shield, CalendarRange } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { AdminRowActions } from "@/components/admin/AdminRowActions";
import { setTeamHidden, deleteTeam } from "./actions";
import type { Team, Season } from "@/lib/supabase/types";

type SeasonTeamRow = { season_id: string; team: Team };
type SeasonWithTeams = Season & { teams: Team[] };

export default async function TeamsPage() {
  const supabase = await createClient();

  const [{ data: teamsRaw }, { data: seasonsRaw }, { data: seasonTeamsRaw }] = await Promise.all([
    supabase.from("teams").select("*").order("name"),
    supabase
      .from("seasons")
      .select("*, sport:sports(*)")
      .order("is_active", { ascending: false })
      .order("name"),
    supabase.from("season_teams").select("season_id, team:teams(*)"),
  ]);

  const allTeams = (teamsRaw ?? []) as Team[];
  const seasons = (seasonsRaw ?? []) as Season[];
  const seasonTeams = (seasonTeamsRaw ?? []) as unknown as SeasonTeamRow[];

  // Map teams to their seasons
  const teamsBySeason = new Map<string, Team[]>();
  const teamsInAny = new Set<string>();
  for (const st of seasonTeams) {
    if (!st.team) continue;
    const list = teamsBySeason.get(st.season_id) ?? [];
    list.push(st.team);
    teamsBySeason.set(st.season_id, list);
    teamsInAny.add(st.team.id);
  }

  const seasonsWithTeams: SeasonWithTeams[] = seasons.map((s) => ({
    ...s,
    teams: teamsBySeason.get(s.id) ?? [],
  }));

  const unassignedTeams = allTeams.filter((t) => !teamsInAny.has(t.id));

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
          Leagues &amp; Teams
        </h1>
        <div className="flex gap-2">
          <Link href="/admin/seasons/new" className="btn-primary gap-2 text-sm">
            <CalendarRange className="h-4 w-4" /> New League
          </Link>
          <Link href="/admin/teams/new" className="btn-primary gap-2 text-sm">
            <Plus className="h-4 w-4" /> New Team
          </Link>
        </div>
      </div>

      {/* Seasons / Leagues */}
      {seasonsWithTeams.length === 0 ? (
        <EmptyCard icon={<CalendarRange className="h-8 w-8" strokeWidth={1.75} />} message="No leagues yet. Create a league to get started." />
      ) : (
        <div className="space-y-6">
          {seasonsWithTeams.map((season) => (
            <div
              key={season.id}
              className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-lg"
            >
              {/* Season header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white/40 dark:bg-zinc-800/40">
                <div className="flex items-center gap-3">
                  <SportIcon slug={season.sport?.slug} className="h-5 w-5 text-fenrix-volt" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-zinc-900 dark:text-white">{season.name}</span>
                      {season.is_active && (
                        <span className="text-[10px] font-bold bg-fenrix-volt/10 text-fenrix-volt border border-fenrix-volt/25 px-2 py-0.5 rounded-full">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      {new Date(season.start_date).toLocaleDateString()} – {new Date(season.end_date).toLocaleDateString()}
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

      {allTeams.length === 0 && (
        <EmptyCard icon={<Shield className="h-8 w-8" strokeWidth={1.75} />} message="No teams yet. Add your first team to get started." />
      )}
    </div>
  );
}

function TeamRow({ team }: { team: Team }) {
  return (
    <div className="flex items-center justify-between px-5 py-4">
      <div className="flex items-center gap-3">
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
        <div>
          <div className="flex items-center gap-2">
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
