import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Defence in depth for admin server actions.
 *
 * Every action under `src/app/admin/**` previously issued its queries and
 * trusted RLS to reject an unauthorized caller. RLS *is* the real gate, and it
 * holds today — but that is one loosened policy, or one convenience
 * `createAdminClient()` call, away from silently opening a destructive action
 * to anyone with a session. `resetTeam`, which voids a team's entire match
 * history in one call, is exactly the kind of action that must not depend on a
 * single layer.
 *
 * `requireAdmin()` re-checks the caller's role in the application layer, using
 * the same `user_roles` table the RLS helpers key off, so the guard and the
 * policies agree. It also fixes the class of bug the reset tool shipped with:
 * comparing against the string `"admin"`, which the role CHECK constraint can
 * never produce (the values are System_Admin / School_Scorer / Student_User).
 */

export type AdminContext = {
  userId: string;
  /** The caller's own (RLS-scoped) client — writes still pass through RLS. */
  supabase: Awaited<ReturnType<typeof createClient>>;
};

export class NotAdminError extends Error {
  constructor(message = "System admins only.") {
    super(message);
    this.name = "NotAdminError";
  }
}

/**
 * Resolves the signed-in System_Admin, or throws. Call this FIRST in every
 * admin server action, before any query.
 */
export async function requireAdmin(): Promise<AdminContext> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new NotAdminError("You must be signed in.");

  const { data: role } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (role?.role !== "System_Admin") throw new NotAdminError();
  return { userId: user.id, supabase };
}

/**
 * Soft variant for actions whose public contract is `{ error?: string }` or
 * `{ ok: false; error }` rather than a thrown exception. Returns the context
 * on success, or an error string on failure — never throws.
 */
export async function checkAdmin(): Promise<
  { ok: true; ctx: AdminContext } | { ok: false; error: string }
> {
  try {
    return { ok: true, ctx: await requireAdmin() };
  } catch (e) {
    return { ok: false, error: e instanceof NotAdminError ? e.message : "Not authorized." };
  }
}

/**
 * Appends an entry to the admin audit log (phase-bn). Fire-and-forget: a
 * logging failure must never fail the action the admin actually performed, and
 * the log is written service-role so an RLS tweak can't silently drop entries.
 *
 * The table is append-only by policy (no update/delete grant), so this is a
 * genuine trail, not a mutable field.
 */
export async function auditLog(
  userId: string,
  action: string,
  entity: { type: string; id?: string | null; label?: string | null },
  details?: Record<string, unknown>
): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin.from("admin_audit_log").insert({
      actor_id: userId,
      action,
      entity_type: entity.type,
      entity_id: entity.id ?? null,
      entity_label: entity.label ?? null,
      details: details ?? null,
    });
  } catch {
    // Intentionally swallowed — never block the primary action on the trail.
  }
}
