"use server";

import { revalidatePath } from "next/cache";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";

export type TeamPayload = {
  name: string;
  short_name: string;
  slug: string;
  logo_url: string | null;
  primary_color: string;
  secondary_color: string;
};

export type TeamActionResult = { ok: true; teamId: string } | { ok: false; error: string };

/**
 * Creates or updates a team and syncs its league (season) enrolments in one
 * pass, then revalidates every page that renders team data. Runs server-side
 * with the caller's session, so the admin RLS policies still apply.
 */
export async function saveTeam(
  payload: TeamPayload,
  seasonIds: string[],
  teamId?: string
): Promise<TeamActionResult> {
  if (!payload.name.trim() || !payload.short_name.trim() || !payload.slug.trim()) {
    return { ok: false, error: "Name, short name and slug are all required." };
  }

  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const clean: TeamPayload = {
    ...payload,
    name: payload.name.trim(),
    short_name: payload.short_name.trim(),
    slug: payload.slug.trim(),
    logo_url: payload.logo_url?.trim() || null,
  };

  let id = teamId;
  if (teamId) {
    const { error } = await supabase.from("teams").update(clean).eq("id", teamId);
    if (error) return { ok: false, error: error.message };
  } else {
    const { data, error } = await supabase.from("teams").insert(clean).select("id").single();
    if (error) return { ok: false, error: error.message };
    id = data.id;
  }

  // Sync league enrolment: drop stale rows, add new ones (idempotent upsert).
  const { data: existing, error: readError } = await supabase
    .from("season_teams")
    .select("season_id")
    .eq("team_id", id!);
  if (readError) return { ok: false, error: readError.message };

  const current = new Set((existing ?? []).map((r) => r.season_id as string));
  const wanted = new Set(seasonIds);

  const toRemove = [...current].filter((s) => !wanted.has(s));
  if (toRemove.length > 0) {
    const { error } = await supabase
      .from("season_teams")
      .delete()
      .eq("team_id", id!)
      .in("season_id", toRemove);
    if (error) return { ok: false, error: error.message };
  }

  const toAdd = [...wanted].filter((s) => !current.has(s)).map((season_id) => ({ season_id, team_id: id! }));
  if (toAdd.length > 0) {
    const { error } = await supabase
      .from("season_teams")
      .upsert(toAdd, { onConflict: "season_id,team_id", ignoreDuplicates: true });
    if (error) return { ok: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return { ok: true, teamId: id! };
}

/**
 * Only hard-deletes a team with zero match history — deleting one that has
 * played matches would violate matches_home/away_team_id_fkey and, if forced,
 * would silently corrupt that match's box score. Teams with history should
 * be archived instead (see archiveTeam below).
 */
export async function deleteTeam(teamId: string): Promise<TeamActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  const { data: team } = await supabase.from("teams").select("name").eq("id", teamId).maybeSingle();

  const { count } = await supabase
    .from("matches")
    .select("id", { count: "exact", head: true })
    .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`);

  if (count && count > 0) {
    return {
      ok: false,
      error: `This team has ${count} match${count === 1 ? "" : "es"} on record and can't be deleted — archive it instead to remove it from new leagues/matches while keeping its history intact.`,
    };
  }

  const { error } = await supabase.from("teams").delete().eq("id", teamId);
  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, "team.delete", { type: "team", id: teamId, label: team?.name });
  revalidatePath("/", "layout");
  return { ok: true, teamId };
}

/** Hides a team from new-match/roster pickers without touching its history. */
export async function archiveTeam(teamId: string): Promise<TeamActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { error } = await supabase.from("teams").update({ is_active: false }).eq("id", teamId);
  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, "team.archive", { type: "team", id: teamId });
  revalidatePath("/", "layout");
  return { ok: true, teamId };
}

export async function unarchiveTeam(teamId: string): Promise<TeamActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  const { error } = await supabase.from("teams").update({ is_active: true }).eq("id", teamId);
  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, "team.unarchive", { type: "team", id: teamId });
  revalidatePath("/", "layout");
  return { ok: true, teamId };
}

export type ResetTeamResult =
  | { ok: true; eventsVoided: number; fixturesCancelled: number }
  | { ok: false; error: string };

/**
 * "Fresh start" for a team: voids (soft-deletes) every active match_event
 * this team is directly responsible for, across every match it has ever
 * played, and cancels its not-yet-started fixtures. Matches themselves are
 * NOT deleted or touched for the opponent's side — the phase-i score-cascade
 * trigger recomputes home_score/away_score from whatever events remain, so
 * an opponent's own record in a shared match is left intact.
 *
 * Deliberately voids rather than hard-deletes, matching the append-only
 * ledger the rest of the scorer already uses (see undoLast/voidEvent in
 * ScorerConsole) — the events disappear from every stats/box-score view,
 * but stay recoverable at the DB level instead of being unrecoverably gone.
 *
 * Volleyball's set/point counters are derived from match_events by the same
 * trigger (phase-bu extended it to volleyball, closing audit finding M11),
 * so voiding a volleyball team's events now recomputes home_sets/away_sets/
 * home_score/away_score from whatever completed-set points remain, same as
 * football/basketball.
 */
export async function resetTeam(teamId: string): Promise<ResetTeamResult> {
  // This voids every event a team ever produced across its whole history — the
  // single most destructive per-team action. It must never rest on RLS alone.
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  const { data: team } = await supabase.from("teams").select("name").eq("id", teamId).maybeSingle();

  const { data: voided, error: voidError } = await supabase
    .from("match_events")
    .update({ voided_at: new Date().toISOString() })
    .eq("team_id", teamId)
    .is("voided_at", null)
    .select("id");
  if (voidError) return { ok: false, error: voidError.message };

  const { data: cancelled, error: cancelError } = await supabase
    .from("matches")
    .update({ status: "cancelled" })
    .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
    .eq("status", "scheduled")
    .select("id");
  if (cancelError) return { ok: false, error: cancelError.message };

  await auditLog(
    admin.ctx.userId,
    "team.reset",
    { type: "team", id: teamId, label: team?.name },
    { events_voided: voided?.length ?? 0, fixtures_cancelled: cancelled?.length ?? 0 }
  );

  revalidatePath("/", "layout");
  return { ok: true, eventsVoided: voided?.length ?? 0, fixturesCancelled: cancelled?.length ?? 0 };
}

/** Unified hide/show toggle used by the admin list-view eye control. */
export async function setTeamHidden(teamId: string, hidden: boolean): Promise<{ ok: boolean; error?: string }> {
  const result = hidden ? await archiveTeam(teamId) : await unarchiveTeam(teamId);
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

/** Invalidates the team's existing coach link by swapping in a fresh token. */
export async function rotateCoachToken(teamId: string): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;
  // Lives in the locked-down team_coach_tokens table (phase-w), not on teams
  // itself — only this admin-gated RPC can read or rotate it.
  const { data, error } = await supabase.rpc("admin_rotate_coach_token", { p_team_id: teamId });

  if (error) return { ok: false, error: error.message };
  await auditLog(admin.ctx.userId, "team.rotate_coach_token", { type: "team", id: teamId });
  revalidatePath(`/admin/teams/${teamId}`);
  return { ok: true, token: data as string };
}
