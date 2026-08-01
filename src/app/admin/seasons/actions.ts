"use server";

import { revalidatePath } from "next/cache";
import type { Season } from "@/lib/supabase/types";
import { requireAdmin, checkAdmin, auditLog } from "@/lib/auth/adminGuard";

/** Manually closes out a season early — the same effect end_date has automatically once it passes. */
export async function endSeason(seasonId: string): Promise<void> {
  const { userId, supabase } = await requireAdmin();
  await supabase.from("seasons").update({ is_active: false }).eq("id", seasonId);
  await auditLog(userId, "season.end", { type: "season", id: seasonId });
  revalidatePath("/admin/seasons");
  revalidatePath("/leagues");
}

export type StartSeasonResult = { ok: true; newSeasonId: string } | { ok: false; error: string };

/**
 * Rolls a league forward into a new season, carrying forward what should
 * persist and leaving behind what shouldn't.
 *
 * Carried forward: the team roster (same clubs re-enrolled without re-adding
 * them one by one), the league's shape (sport, school, squad size, playoff
 * format, points config), and empty shells for whatever child competitions
 * the old league had (cup/super_cup for ACPL's shape, fa_cup/champions_league
 * for AFA's) — same `competition_kind`, relinked to the new league, named by
 * substituting the old league name for the new one.
 *
 * Deliberately NOT carried forward: matches, events, group draws, brackets —
 * those stay on the old (now-retired) season forever, exactly where they
 * already are, untouched. Nothing here ever writes to the old season's
 * results; retiring it only flips `is_active`.
 *
 * The new name is a free text field, not an auto-increment — leagues don't
 * all start on the same schedule, and a season number doesn't have to follow
 * "how many seasons have actually been played" (ACBL is on Season 9 despite
 * far fewer than 9 having run). The caller supplies whatever name they want.
 */
export async function startNextSeason(input: {
  seasonId: string;
  name: string;
  startDate: string;
  endDate: string;
}): Promise<StartSeasonResult> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Give the new season a name." };
  if (
    !input.startDate ||
    !input.endDate ||
    Number.isNaN(new Date(input.startDate).getTime()) ||
    Number.isNaN(new Date(input.endDate).getTime())
  ) {
    return { ok: false, error: "Set valid start and end dates." };
  }

  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { data: sourceRow } = await supabase.from("seasons").select("*").eq("id", input.seasonId).single();
  const old = sourceRow as Season | null;
  if (!old) return { ok: false, error: "Season not found." };
  if (old.is_tournament) return { ok: false, error: "Pick the league season itself, not a cup/tournament." };
  if (old.is_friendlies) return { ok: false, error: "Friendlies containers don't roll over into a new season." };

  const { data: created, error: createErr } = await supabase
    .from("seasons")
    .insert({
      name,
      sport_id: old.sport_id,
      school_id: old.school_id,
      start_date: input.startDate,
      end_date: input.endDate,
      is_active: true,
      is_tournament: false,
      is_friendlies: false,
      competition_kind: null,
      parent_season_id: null,
      standings_config: old.standings_config,
      squad_size: old.squad_size,
      playoff_format: old.playoff_format,
      regular_season_matchweeks: old.regular_season_matchweeks,
    })
    .select("id")
    .single();
  if (createErr || !created) return { ok: false, error: createErr?.message ?? "Failed to create the new season." };
  const newId = created.id as string;

  // Carry the roster forward — same clubs, fresh competition. season_teams
  // carries no group_label here; those are per-competition and only meaningful
  // once a group stage is actually drawn for the new season's own children.
  const { data: rosterRows } = await supabase.from("season_teams").select("team_id").eq("season_id", input.seasonId);
  const teamIds = [...new Set((rosterRows ?? []).map((r) => r.team_id as string))];
  if (teamIds.length > 0) {
    await supabase
      .from("season_teams")
      .upsert(
        teamIds.map((team_id) => ({ season_id: newId, team_id })),
        { onConflict: "season_id,team_id", ignoreDuplicates: true }
      );
  }

  // Recreate empty shells for whatever child competitions the old league had.
  // Rosters/groups/brackets stay empty — the existing seed/draw actions
  // (Agha Cup, Champions League, FA Cup group draw) populate them once the
  // new season actually produces standings, exactly as they did the first time.
  const { data: childRows } = await supabase.from("seasons").select("*").eq("parent_season_id", input.seasonId);
  const children = (childRows ?? []) as Season[];
  for (const child of children) {
    const childName = child.name.includes(old.name) ? child.name.replace(old.name, name) : `${child.name} · ${name}`;
    await supabase.from("seasons").insert({
      name: childName,
      sport_id: child.sport_id,
      school_id: child.school_id,
      start_date: input.startDate,
      end_date: input.endDate,
      is_active: true,
      is_tournament: true,
      competition_kind: child.competition_kind,
      parent_season_id: newId,
      standings_config: child.standings_config,
      squad_size: child.squad_size,
      playoff_format: child.playoff_format,
    });
  }

  // Retire the old league and its old children — kept forever exactly as they
  // are, just no longer "the" active season anywhere in the app.
  await supabase.from("seasons").update({ is_active: false }).eq("id", input.seasonId);
  if (children.length > 0) {
    await supabase
      .from("seasons")
      .update({ is_active: false })
      .in("id", children.map((c) => c.id));
  }

  await auditLog(admin.ctx.userId, "season.rollover", { type: "season", id: newId, label: name }, { from_season: input.seasonId });
  revalidatePath("/admin/seasons", "layout");
  revalidatePath("/leagues");
  return { ok: true, newSeasonId: newId };
}
