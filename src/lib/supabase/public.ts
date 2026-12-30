import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./env";

/**
 * Cookieless anonymous client for PUBLIC, cacheable reads.
 *
 * The session-bound server client (`./server`) calls `next/headers` cookies(),
 * which opts every page that uses it into fully dynamic rendering — so a page
 * `export const revalidate = 60` there is a silent no-op. This client never
 * touches cookies, so pages that read only public data (standings, fixtures)
 * can be statically rendered and time-revalidated, cutting Supabase round trips
 * on the highest-traffic routes by an order of magnitude (audit M4).
 *
 * Only use it for data that is identical for every visitor. Anything that
 * depends on the signed-in user must stay on the session-bound client.
 */
export function createPublicClient() {
  return createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
