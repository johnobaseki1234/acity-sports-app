"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star, Users, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useFollowedEntities } from "@/hooks/useFollowedEntities";
import { EmptyState } from "@/components/ui/EmptyState";

type FollowedTeam = { id: string; name: string; short_name: string; slug: string; primary_color?: string | null };
type FollowedPlayer = { id: string; name: string; jersey_number: number | null; team?: { name: string; slug: string } | null };

export default function FollowingPage() {
  const { follows, loading: followsLoading } = useFollowedEntities();
  const [teams, setTeams] = useState<FollowedTeam[]>([]);
  const [players, setPlayers] = useState<FollowedPlayer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (followsLoading) return;

    async function loadEntities() {
      const teamIds = follows.filter((f) => f.entity_type === "team").map((f) => f.entity_id);
      const playerIds = follows.filter((f) => f.entity_type === "player").map((f) => f.entity_id);

      if (teamIds.length === 0 && playerIds.length === 0) {
        setLoading(false);
        return;
      }

      const supabase = createClient();
      const [{ data: teamRows }, { data: playerRows }] = await Promise.all([
        teamIds.length > 0
          ? supabase.from("teams").select("id, name, short_name, slug, primary_color").in("id", teamIds)
          : Promise.resolve({ data: [] }),
        playerIds.length > 0
          ? supabase.from("players").select("id, name, jersey_number, team:teams(name, slug)").in("id", playerIds)
          : Promise.resolve({ data: [] }),
      ]);

      setTeams((teamRows ?? []) as FollowedTeam[]);
      setPlayers((playerRows ?? []) as unknown as FollowedPlayer[]);
      setLoading(false);
    }
    loadEntities();
  }, [follows, followsLoading]);

  const isLoading = followsLoading || loading;
  const total = teams.length + players.length;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <Star className="h-6 w-6 text-fenrix-volt" strokeWidth={2.25} />
        <div>
          <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-white">Following</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Players and teams you follow — quick access to their fixtures and results.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="w-6 h-6 border-2 border-zinc-300 dark:border-white/10 border-t-fenrix-volt rounded-full animate-spin mx-auto" />
      ) : total === 0 ? (
        <EmptyState
          Icon={Star}
          title="You're not following anyone yet"
          message="Open a team or player page and tap Follow to keep their matches close at hand."
        />
      ) : (
        <div className="space-y-6">
          {teams.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <Users className="h-4 w-4 text-fenrix-volt" />
                <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300">Teams</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {teams.map((team) => (
                  <Link
                    key={team.id}
                    href={`/team/${team.slug}`}
                    className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-white/10 bg-zinc-900/70 hover:border-fenrix-volt/40 transition"
                  >
                    <span
                      className="grid place-items-center h-9 w-9 rounded-lg text-xs font-black text-white shrink-0"
                      style={{ background: team.primary_color ?? "#52525b" }}
                    >
                      {team.short_name?.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="font-bold text-zinc-100 truncate">{team.name}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {players.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <User className="h-4 w-4 text-fenrix-volt" />
                <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300">Players</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {players.map((player) => (
                  <Link
                    key={player.id}
                    href={`/player/${player.id}`}
                    className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-white/10 bg-zinc-900/70 hover:border-fenrix-volt/40 transition"
                  >
                    <span className="grid place-items-center h-9 w-9 rounded-lg text-xs font-black text-white bg-zinc-800 shrink-0">
                      #{player.jersey_number ?? "00"}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-zinc-100 truncate">{player.name}</p>
                      {player.team && <p className="text-[11px] text-zinc-500 truncate">{player.team.name}</p>}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
