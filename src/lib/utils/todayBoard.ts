import { publicRecapUrl } from "@/lib/cloudinary/recapCard";
import type { createClient } from "@/lib/supabase/server";
import type { Match } from "@/lib/supabase/types";

const MATCH_SELECT = `
  *,
  home_team:teams!matches_home_team_id_fkey(*),
  away_team:teams!matches_away_team_id_fkey(*),
  season:seasons(*, sport:sports(*))
`;

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Live matches plus everything else kicking off (or finished) today — the
 *  same "now or today, never the full fixture list" set Home renders, shared
 *  so the admin promo panel can offer the same pool to pin a banner match from. */
export async function getTodayBoard(supabase: Supa) {
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);

  const [{ data: live }, { data: today }] = await Promise.all([
    supabase
      .from("matches")
      .select(MATCH_SELECT)
      .in("status", ["live", "halftime"])
      .order("scheduled_at", { ascending: true }),
    supabase
      .from("matches")
      .select(MATCH_SELECT)
      .gte("scheduled_at", startOfDay.toISOString())
      .lte("scheduled_at", endOfDay.toISOString())
      .in("status", ["scheduled", "finished", "postponed"])
      .order("scheduled_at", { ascending: true }),
  ]);

  const liveMatches = (live ?? []) as Match[];
  const liveIds = new Set(liveMatches.map((m) => m.id));
  const todayMatches = ((today ?? []) as Match[]).filter((m) => !liveIds.has(m.id));
  return { matches: [...liveMatches, ...todayMatches].map(m => m.recap_card_url ? { ...m, recap_card_url: publicRecapUrl(m.recap_card_url, m.id) } : m), liveCount: liveMatches.length, todayCount: todayMatches.length };
}
