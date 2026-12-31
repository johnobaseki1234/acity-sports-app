import type { Player, Team } from "@/lib/supabase/types";
import type { createClient } from "@/lib/supabase/server";

type Club = Pick<Team, "id" | "name" | "short_name" | "is_active">;
type Member = Pick<Player, "team_id" | "position" | "secondary_position" | "status" | "is_free_agent" | "is_active">;
type Sport = "football" | "basketball";
type Registration = { group_label: string | null; team: Club };

export function checkSquad(sport: Sport, members: Member[]) {
  const active = members.filter(p => p.is_active && !p.is_free_agent && (!p.status || p.status === "active"));
  const minimum = sport === "football" ? 8 : 5;
  const missing = active.filter(p => !p.position?.trim()).length;
  const keeper = active.some(p => [p.position, p.secondary_position].some(
    value => /^(gk|goalkeeper|goal keeper|keeper)$/i.test(value?.trim() ?? "")
  ));
  const issues: string[] = [];
  if (active.length < minimum) issues.push(`Needs ${minimum - active.length} more`);
  if (sport === "football" && !keeper) issues.push("No keeper listed");
  if (missing) issues.push(`${missing} missing primary position${missing === 1 ? "" : "s"}`);
  return { count: active.length, issues };
}

export async function loadRegistrations(db: Awaited<ReturnType<typeof createClient>>, id: string) {
  const registrations = await db.from("season_teams")
    .select("group_label, team:teams(id,name,short_name,is_active)", { count: "exact" })
    .eq("season_id", id);
  if (registrations.error || !registrations.data || registrations.data.length !== registrations.count) return null;
  const rows: Registration[] = [];
  const seen = new Set<string>();
  for (const row of registrations.data) {
    const team = (Array.isArray(row.team) ? row.team[0] : row.team) as Club | null;
    if (!team || seen.has(team.id)) return null;
    seen.add(team.id);
    rows.push({ team, group_label: row.group_label });
  }
  const teams = rows.filter(r => r.team.is_active !== false).map(r => r.team)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { rows, teams };
}

export async function loadReadiness(db: Awaited<ReturnType<typeof createClient>>, id: string, sport: Sport) {
  const registrations = await loadRegistrations(db, id);
  if (!registrations) return null;
  const { rows, teams } = registrations;
  const players: Member[] = [];
  while (teams.length) {
    const { data, error, count } = await db.from("players")
      .select("team_id,position,secondary_position,status,is_free_agent,is_active", { count: "exact" })
      .in("team_id", teams.map(t => t.id)).eq("is_active", true)
      .order("id").range(players.length, players.length + 499);
    if (error || !data || count === null || (!data.length && players.length < count)) {
      return { rows, teams, squads: null };
    }
    players.push(...data as Member[]);
    if (players.length >= count) break;
  }
  const squads = teams.map(team => ({
    team, ...checkSquad(sport, players.filter(p => p.team_id === team.id)),
  }));
  return { rows, teams, squads };
}
