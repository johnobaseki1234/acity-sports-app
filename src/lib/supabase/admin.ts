import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";

// Same corrupted-paste guard as env.ts's anon/URL values: a stray BOM or other
// non-ASCII character pasted into an env var dashboard breaks the fetch
// Headers ByteString conversion with a cryptic "character... greater than 255"
// error. Production's SUPABASE_SERVICE_ROLE_KEY carried exactly this — a
// leading U+FEFF — which silently broke every service-role query (including
// the match-ended notification route) until this was added.
const clean = (v: string | undefined): string => (v ?? "").replace(/[^\x20-\x7E]/g, "").trim();

/** Service-role client — bypasses RLS. Server-only; never import from a
 * client component. Used by the notification API routes to read follows and
 * push subscriptions across all visitors, and by the competition-progression
 * sync route so a School_Scorer's match-finish can write admin-only tables. */
export function createAdminClient() {
  const key = clean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false } });
}
