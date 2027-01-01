import { readPages } from "@/lib/supabase/batch";
import { MatchRetry } from "@/components/matches/MatchRetry";
﻿import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Plus, UserRound } from "lucide-react";
import { AdminRowActions } from "@/components/admin/AdminRowActions";
import { setPlayerHidden, deletePlayer } from "./actions";
import type { Player, Team } from "@/lib/supabase/types";

type PlayerWithTeam = Omit<Player, "team"> & { team: Team | Team[] | null };

export default async function PlayersPage() {
  const supabase = await createClient();

  const players = await readPages<PlayerWithTeam>((from, to) =>
    supabase.from("players")
      .select("*, team:teams(*)")
      .order("name").order("id").range(from, to)
  ).catch(() => null);

  if (!players) return <MatchRetry message="Could not load the player list." />;

  const teams = new Map<string, Team>();

  // Group players by team
  const byTeam = new Map<string, PlayerWithTeam[]>();
  const noTeam: PlayerWithTeam[] = [];

  for (const p of players) {
    const team = Array.isArray(p.team) ? p.team[0] : p.team;
    if (p.team_id && !team) return <MatchRetry message="Could not verify all player teams." />;
    if (p.team_id && team) {
      teams.set(p.team_id, team);
      const list = byTeam.get(p.team_id) ?? [];
      list.push(p);
      byTeam.set(p.team_id, list);
    } else {
      noTeam.push(p);
    }
  }

  const teamsWithPlayers = Array.from(teams.values()).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">Players</h1>
        <Link href="/admin/players/new" className="btn-primary gap-2">
          <Plus className="h-4 w-4" /> New Player
        </Link>
      </div>

      {players.length === 0 ? (
        <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl py-14 text-center shadow-lg">
          <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-3xl bg-fenrix-volt/10 text-fenrix-volt">
            <UserRound className="h-8 w-8" strokeWidth={1.75} />
          </div>
          <p className="text-zinc-500 dark:text-zinc-400">No players yet. Add players to teams.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {teamsWithPlayers.map((team) => {
            const roster = byTeam.get(team.id) ?? [];
            return (
              <div
                key={team.id}
                className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-lg"
              >
                {/* Team header */}
                <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white/40 dark:bg-zinc-800/40">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-xs font-black shrink-0 shadow-sm"
                    style={{ backgroundColor: team.primary_color || "#dc2626" }}
                  >
                    {team.short_name?.slice(0, 3).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="font-bold text-sm text-zinc-900 dark:text-white">{team.name}</span>
                    <span className="ml-2 text-xs text-zinc-400">{roster.length} player{roster.length !== 1 ? "s" : ""}</span>
                  </div>
                </div>

                {/* Roster */}
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {roster.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 px-5 py-3.5">
                      <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-white text-xs font-black shrink-0 shadow-sm"
                        style={{ backgroundColor: team.primary_color || "#dc2626" }}
                      >
                        {p.jersey_number}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-sm text-zinc-900 dark:text-white truncate">{p.name}</div>
                        <div className="text-xs text-zinc-400 truncate">
                          {p.position || "No position"}
                          {p.status && p.status !== "active" && (
                            <span className="ml-1.5 text-[10px] font-bold uppercase text-zinc-500">· {p.status}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={`/admin/players/${p.id}`}
                          className="text-sm font-semibold text-fenrix-volt hover:underline"
                        >
                          Edit
                        </Link>
                        <AdminRowActions
                          id={p.id}
                          isHidden={p.is_active === false}
                          onToggle={setPlayerHidden}
                          onDelete={deletePlayer}
                          entityLabel="player"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Players without a team */}
          {noTeam.length > 0 && (
            <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-lg">
              <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white/40 dark:bg-zinc-800/40">
                <span className="font-bold text-sm text-zinc-500 dark:text-zinc-400">
                  Unassigned · {noTeam.length} player{noTeam.length !== 1 ? "s" : ""}
                </span>
              </div>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {noTeam.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 px-5 py-3.5">
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center text-white text-xs font-black shrink-0 bg-zinc-400">
                      {p.jersey_number}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-sm text-zinc-900 dark:text-white truncate">{p.name}</div>
                      <div className="text-xs text-zinc-400">{p.position || "No position"}</div>
                    </div>
                    <Link
                      href={`/admin/players/${p.id}`}
                      className="text-sm font-semibold text-fenrix-volt hover:underline shrink-0"
                    >
                      Edit
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
