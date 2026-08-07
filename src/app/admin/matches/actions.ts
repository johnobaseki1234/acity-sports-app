"use server";

import { revalidatePath } from "next/cache";
import { checkAdmin, auditLog } from "@/lib/auth/adminGuard";
import { createAdminClient } from "@/lib/supabase/admin";

export type MatchActionResult = { ok: true } | { ok: false; error: string };
export type BulkMatchActionResult = { ok: true; count: number } | { ok: false; error: string };

function revalidateMatchSurfaces() {
  revalidatePath("/admin/matches", "layout");
  revalidatePath("/fixtures", "layout");
  revalidatePath("/standings", "layout");
  revalidatePath("/", "layout");
}

/**
 * Bulk status change — "postpone every match on Saturday" or "cancel this
 * whole matchday" without opening each fixture one at a time (audit M10:
 * bulk import already existed, bulk edit didn't). Restricted to matches that
 * haven't been played yet: a match already live/finished doesn't have a
 * "status" edit that makes sense from a list view, so it's silently skipped
 * rather than erroring the whole batch over one already-started fixture.
 */
export async function bulkSetMatchStatus(
  matchIds: string[],
  status: "postponed" | "cancelled" | "scheduled"
): Promise<BulkMatchActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  if (matchIds.length === 0) return { ok: false, error: "No matches selected." };
  const { supabase, userId } = admin.ctx;

  const { data, error } = await supabase
    .from("matches")
    .update({ status })
    .in("id", matchIds)
    .in("status", ["scheduled", "postponed", "cancelled"])
    .select("id");
  if (error) return { ok: false, error: error.message };

  await auditLog(userId, "match.bulk_status", { type: "match", id: matchIds.join(","), label: `${data?.length ?? 0} matches` }, { status });
  revalidateMatchSurfaces();
  return { ok: true, count: data?.length ?? 0 };
}

/**
 * Bulk reschedule — shifts every selected match's kickoff by a fixed offset
 * (the "push everything back 2 hours" / "move Saturday's card to Sunday"
 * rain-out case). Applied per-row in JS rather than a single SQL `interval`
 * update so each match's own `scheduled_at` is the only thing read, no
 * timezone-sensitive date arithmetic happens in the query itself.
 */
export async function bulkRescheduleMatches(
  matchIds: string[],
  shiftMs: number
): Promise<BulkMatchActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  if (matchIds.length === 0) return { ok: false, error: "No matches selected." };
  if (shiftMs === 0) return { ok: false, error: "Pick a non-zero time shift." };
  const { supabase, userId } = admin.ctx;

  const { data: rows, error: fetchError } = await supabase
    .from("matches")
    .select("id, scheduled_at, status")
    .in("id", matchIds);
  if (fetchError) return { ok: false, error: fetchError.message };

  const eligible = (rows ?? []).filter((r) => ["scheduled", "postponed"].includes(r.status));
  let count = 0;
  for (const row of eligible) {
    const nextAt = new Date(new Date(row.scheduled_at).getTime() + shiftMs).toISOString();
    const { error } = await supabase.from("matches").update({ scheduled_at: nextAt }).eq("id", row.id);
    if (!error) count += 1;
  }

  await auditLog(userId, "match.bulk_reschedule", { type: "match", id: matchIds.join(","), label: `${count} matches` }, { shift_ms: shiftMs });
  revalidateMatchSurfaces();
  return { ok: true, count };
}

/**
 * Fully deletes a match — any status, not just "scheduled". Explicitly clears
 * match_events and match_lineups first rather than relying on an assumed
 * cascade, so the delete is safe regardless of the FK's actual ON DELETE
 * behavior. A linked tournament_nodes.match_id auto-nulls (ON DELETE SET
 * NULL, phase-aa) and a linked playoff_series recomputes automatically (the
 * phase-bb trigger fires on the DELETE), so the match disappears cleanly from
 * fixtures, standings, brackets, and series wherever it was counted.
 */
export async function deleteMatchCompletely(matchId: string): Promise<MatchActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  const { supabase } = admin.ctx;

  const { data: match } = await supabase
    .from("matches")
    .select("id, season_id, home_team:teams!matches_home_team_id_fkey(short_name), away_team:teams!matches_away_team_id_fkey(short_name)")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return { ok: false, error: "Match not found." };

  const { error: eventsError } = await supabase.from("match_events").delete().eq("match_id", matchId);
  if (eventsError) return { ok: false, error: `Failed clearing events: ${eventsError.message}` };

  const { error: lineupsError } = await supabase.from("match_lineups").delete().eq("match_id", matchId);
  if (lineupsError) return { ok: false, error: `Failed clearing lineups: ${lineupsError.message}` };

  const { error: matchError } = await supabase.from("matches").delete().eq("id", matchId);
  if (matchError) return { ok: false, error: matchError.message };

  const home = (match.home_team as unknown as { short_name?: string } | null)?.short_name ?? "?";
  const away = (match.away_team as unknown as { short_name?: string } | null)?.short_name ?? "?";
  await auditLog(admin.ctx.userId, "match.delete", { type: "match", id: matchId, label: `${home} vs ${away}` }, { season_id: match.season_id });

  revalidatePath("/admin/matches", "layout");
  revalidatePath("/fixtures", "layout");
  revalidatePath("/standings", "layout");
  revalidatePath("/tournaments", "layout");
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Reopens a FINISHED match for correction (audit C6). Once can_score_match()
 * excludes 'finished' matches (phase-bn), there is no RLS-scoped path back
 * into a match once it's over — deliberately, so a mistaken tap can't
 * silently rewrite a settled result. This is the sanctioned, audited door:
 * System_Admin only, flips status back to 'live' with the clock stopped, and
 * every field (score, lineup, events) stays exactly as it was — the admin
 * uses the normal scorer console to fix whatever was wrong, then re-finishes
 * the match same as any other. Uses the service-role client because the
 * caller's own RLS-scoped client can't write to a finished match either.
 */
export async function reopenMatch(matchId: string, reason: string): Promise<MatchActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  if (!reason.trim()) return { ok: false, error: "A reason is required to reopen a finished match." };

  const { data: match } = await admin.ctx.supabase
    .from("matches")
    .select("id, status, home_team:teams!matches_home_team_id_fkey(short_name), away_team:teams!matches_away_team_id_fkey(short_name)")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return { ok: false, error: "Match not found." };
  if (match.status !== "finished") return { ok: false, error: "Only a finished match can be reopened." };

  const service = createAdminClient();
  const { error } = await service
    .from("matches")
    .update({ status: "live", clock_running: false, finished_at: null })
    .eq("id", matchId);
  if (error) return { ok: false, error: error.message };

  const home = (match.home_team as unknown as { short_name?: string } | null)?.short_name ?? "?";
  const away = (match.away_team as unknown as { short_name?: string } | null)?.short_name ?? "?";
  await auditLog(admin.ctx.userId, "match.reopen", { type: "match", id: matchId, label: `${home} vs ${away}` }, { reason });

  revalidateMatchSurfaces();
  revalidatePath(`/admin/matches/${matchId}`, "page");
  revalidatePath(`/match/${matchId}`, "page");
  return { ok: true };
}

/**
 * Awards a forfeit/walkover result (audit H4). Previously a cancelled match
 * just sat excluded from standings — there was no way to give the opponent
 * their points short of faking a normal finished match. This marks the
 * result as what it is (is_forfeit=true) so the UI can badge it honestly,
 * and only accepts a match that isn't already finished so a real result
 * can never be silently overwritten by a forfeit call.
 */
export async function recordForfeit(
  matchId: string,
  winningTeamId: "home" | "away",
  reason: string
): Promise<MatchActionResult> {
  const admin = await checkAdmin();
  if (!admin.ok) return { ok: false, error: admin.error };
  if (!reason.trim()) return { ok: false, error: "A reason is required to award a forfeit." };
  const { supabase, userId } = admin.ctx;

  const { data: match } = await supabase
    .from("matches")
    .select("id, status, sport:season_id(sport:sport_id(slug)), home_team:teams!matches_home_team_id_fkey(short_name), away_team:teams!matches_away_team_id_fkey(short_name)")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return { ok: false, error: "Match not found." };
  if (match.status === "finished") return { ok: false, error: "This match already has a result — reopen it instead of awarding a forfeit." };

  const sportSlug = (match as unknown as { sport?: { sport?: { slug?: string } } }).sport?.sport?.slug;
  const [winScore, loseScore] = sportSlug === "basketball" ? [2, 0] : [3, 0];
  const home_score = winningTeamId === "home" ? winScore : loseScore;
  const away_score = winningTeamId === "away" ? winScore : loseScore;

  const { error } = await supabase
    .from("matches")
    .update({ status: "finished", home_score, away_score, is_forfeit: true, forfeit_reason: reason, finished_at: new Date().toISOString() })
    .eq("id", matchId);
  if (error) return { ok: false, error: error.message };

  const home = (match.home_team as unknown as { short_name?: string } | null)?.short_name ?? "?";
  const away = (match.away_team as unknown as { short_name?: string } | null)?.short_name ?? "?";
  await auditLog(userId, "match.forfeit", { type: "match", id: matchId, label: `${home} vs ${away}` }, { winningTeamId, reason });

  revalidateMatchSurfaces();
  revalidatePath(`/admin/matches/${matchId}`, "page");
  revalidatePath(`/match/${matchId}`, "page");
  return { ok: true };
}
