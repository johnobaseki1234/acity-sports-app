import { createClient } from "@/lib/supabase/server";

/**
 * Authorization for the service-role API routes.
 *
 * Every route under /api/ instantiates `createAdminClient()`, whose key
 * bypasses RLS entirely. Those routes are called fire-and-forget from the
 * scorer console in the browser, so the request itself is reachable by anyone
 * — which previously meant anyone could seed a bracket or push notification
 * copy to every fan following a team.
 *
 * The caller is one of exactly two things, and this module proves which:
 *
 *   1. An authenticated System_Admin / School_Scorer. Their Supabase session
 *      cookie rides along with the fetch, so `can_score_match()` — the same
 *      SECURITY DEFINER function the RLS policies key off — answers this
 *      without any new trust surface.
 *   2. An anonymous /score/[token] device. It has no session at all, so it
 *      passes its match-scoped scorer token, which `scorer_token_resolve()`
 *      maps back to exactly one match id.
 *
 * Both paths reuse authorization logic that already exists in the database.
 * Nothing here invents a new credential, and neither path is allowed to name
 * a match it does not already have write access to.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export type AccessDenied = { ok: false; status: number; error: string };
export type AccessGranted = { ok: true; via: "session" | "token" };
export type AccessResult = AccessGranted | AccessDenied;

/**
 * Confirms the caller may write to `matchId`.
 *
 * Deliberately uses the request-scoped (cookie) client, never the admin
 * client — the whole point is to evaluate the caller's own privileges.
 */
export async function authorizeMatchWriter(
  matchId: unknown,
  scorerToken?: unknown,
  options?: { officialOnly?: boolean }
): Promise<AccessResult> {
  if (!isUuid(matchId)) {
    return { ok: false, status: 400, error: "A valid matchId is required" };
  }

  const supabase = await createClient();

  // Token device: the token is the only credential it has.
  if (scorerToken !== undefined && scorerToken !== null && scorerToken !== "") {
    if (!isUuid(scorerToken)) {
      return { ok: false, status: 403, error: "Invalid scorer link" };
    }
    const { data } = await supabase
      .rpc("scorer_token_resolve", { p_token: scorerToken })
      .maybeSingle();
    const resolved = data as { match_id?: string; role?: string } | null;
    if (!resolved || resolved.match_id !== matchId || (options?.officialOnly && resolved.role !== "official")) {
      return { ok: false, status: 403, error: "This scorer link is not valid for that match" };
    }
    return { ok: true, via: "token" };
  }

  // Authenticated device: reuse the RLS predicate rather than re-deriving it.
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401, error: "Not signed in" };

  const { data: canScore, error } = await supabase.rpc("can_score_match", { p_match_id: matchId });
  if (error || canScore !== true) {
    return { ok: false, status: 403, error: "You cannot score that match" };
  }
  return { ok: true, via: "session" };
}

/** True when the caller holds the System_Admin role. */
export async function isSystemAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await supabase.rpc("is_admin");
  return data === true;
}
