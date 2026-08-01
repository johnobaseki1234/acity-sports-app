"use server";

import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";
import { revalidatePath } from "next/cache";

export type ImportRow = {
  team_name: string;
  player_name: string;
  position: string;
  jersey_number: string;
  photo_url?: string;
};

export type ImportRowResult = {
  row: number;
  player_name: string;
  team_name: string;
  status: "created" | "skipped" | "error";
  message: string;
};

export type BulkImportResult =
  | {
      ok: true;
      results: ImportRowResult[];
      teamsCreated: string[];
      playersCreated: number;
    }
  | { ok: false; error: string };

function slugify(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
}

const TEAM_COLORS = ["#1e3a5f", "#7f1d1d", "#14532d", "#581c87", "#7c2d12", "#0c4a6e", "#713f12", "#134e4a"];

/**
 * Imports a CSV roster: creates any teams that don't exist yet, enrols them in
 * the chosen league, and creates the players — reporting success/error per row.
 */
export async function runBulkImport(rows: ImportRow[], seasonId: string): Promise<BulkImportResult> {
  if (!seasonId) return { ok: false, error: "Pick a league before importing." };
  if (rows.length === 0) return { ok: false, error: "No rows to import." };
  if (rows.length > 500) return { ok: false, error: "Max 500 rows per import." };

  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  const { data: season, error: seasonError } = await supabase
    .from("seasons")
    .select("id, name")
    .eq("id", seasonId)
    .single();
  if (seasonError || !season) return { ok: false, error: "Selected league not found." };

  const { data: teamsRaw, error: teamsError } = await supabase.from("teams").select("id, name, slug");
  if (teamsError) return { ok: false, error: teamsError.message };

  const teamByName = new Map<string, { id: string; name: string }>();
  const existingSlugs = new Set<string>();
  for (const t of teamsRaw ?? []) {
    teamByName.set(t.name.trim().toLowerCase(), { id: t.id, name: t.name });
    existingSlugs.add(t.slug);
  }

  // 1. Resolve/create every distinct team, then enrol each in the league.
  const teamsCreated: string[] = [];
  const teamErrors = new Map<string, string>();
  const wantedTeams = [...new Set(rows.map((r) => r.team_name.trim()).filter(Boolean))];

  for (const [i, teamName] of wantedTeams.entries()) {
    const key = teamName.toLowerCase();
    if (!teamByName.has(key)) {
      let slug = slugify(teamName) || `team-${Date.now()}`;
      if (existingSlugs.has(slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
      const { data: created, error } = await supabase
        .from("teams")
        .insert({
          name: teamName,
          short_name: teamName.split(" ").slice(-1)[0].slice(0, 8),
          slug,
          primary_color: TEAM_COLORS[i % TEAM_COLORS.length],
          secondary_color: "#ffffff",
        })
        .select("id, name")
        .single();
      if (error || !created) {
        teamErrors.set(key, error?.message ?? "Team creation failed.");
        continue;
      }
      teamByName.set(key, created);
      existingSlugs.add(slug);
      teamsCreated.push(teamName);
    }

    const team = teamByName.get(key);
    if (team) {
      const { error } = await supabase
        .from("season_teams")
        .upsert({ season_id: seasonId, team_id: team.id }, { onConflict: "season_id,team_id", ignoreDuplicates: true });
      if (error) teamErrors.set(key, `League enrolment failed: ${error.message}`);
    }
  }

  // 2. Existing rosters — so re-importing the same CSV skips instead of duplicating.
  const teamIds = [...teamByName.values()].map((t) => t.id);
  const { data: existingPlayers } = await supabase
    .from("players")
    .select("team_id, name")
    .in("team_id", teamIds);
  const rosterKeys = new Set((existingPlayers ?? []).map((p) => `${p.team_id}::${p.name.trim().toLowerCase()}`));

  // 3. Row-by-row player creation with per-row reporting.
  const results: ImportRowResult[] = [];
  let playersCreated = 0;

  for (const [index, row] of rows.entries()) {
    const rowNum = index + 1;
    const teamName = row.team_name.trim();
    const playerName = row.player_name.trim();
    const base = { row: rowNum, player_name: playerName, team_name: teamName };

    if (!teamName || !playerName) {
      results.push({ ...base, status: "error", message: "team_name and player_name are required." });
      continue;
    }
    const teamKey = teamName.toLowerCase();
    if (teamErrors.has(teamKey)) {
      results.push({ ...base, status: "error", message: teamErrors.get(teamKey)! });
      continue;
    }
    const team = teamByName.get(teamKey);
    if (!team) {
      results.push({ ...base, status: "error", message: "Team could not be resolved." });
      continue;
    }

    const jersey = parseInt(row.jersey_number, 10);
    if (Number.isNaN(jersey) || jersey < 0 || jersey > 99) {
      results.push({ ...base, status: "error", message: `Invalid jersey number "${row.jersey_number}".` });
      continue;
    }

    const rosterKey = `${team.id}::${playerName.toLowerCase()}`;
    if (rosterKeys.has(rosterKey)) {
      results.push({ ...base, status: "skipped", message: "Player already exists on this team." });
      continue;
    }

    const { error } = await supabase.from("players").insert({
      team_id: team.id,
      name: playerName,
      jersey_number: jersey,
      position: row.position.trim() || null,
      photo_url: row.photo_url?.trim() || null,
      is_active: true,
    });

    if (error) {
      results.push({ ...base, status: "error", message: error.message });
    } else {
      rosterKeys.add(rosterKey);
      playersCreated++;
      results.push({ ...base, status: "created", message: `Added to ${team.name} (#${jersey}).` });
    }
  }

  await auditLog(admin.ctx.userId, "roster.import", { type: "season", id: seasonId, label: season.name }, { teams_created: teamsCreated.length, players_created: playersCreated });
  revalidatePath("/", "layout");
  return { ok: true, results, teamsCreated, playersCreated };
}
