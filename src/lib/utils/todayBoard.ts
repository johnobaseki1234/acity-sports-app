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
  // Accra uses UTC year-round. Use an exclusive end to include sub-millisecond kickoffs.
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const tomorrow = new Date(startOfDay);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

  const [live, today] = await Promise.allSettled([
    supabase
      .from("matches")
      .select(MATCH_SELECT)
      .in("status", ["live", "halftime"])
      .order("scheduled_at", { ascending: true }),
    supabase
      .from("matches")
      .select(MATCH_SELECT)
      .gte("scheduled_at", startOfDay.toISOString())
      .lt("scheduled_at", tomorrow.toISOString())
      .in("status", ["scheduled", "finished", "postponed"])
      .order("scheduled_at", { ascending: true }),
  ]);

  const liveRows = live.status === "fulfilled" && !live.value.error ? live.value.data : null;
  const todayRows = today.status === "fulfilled" && !today.value.error ? today.value.data : null;
  const liveMatches = (liveRows ?? []) as Match[];
  const liveIds = new Set(liveMatches.map((m) => m.id));
  const todayMatches = ((todayRows ?? []) as Match[]).filter((m) => !liveIds.has(m.id));
  const unavailable: "both" | "live" | "today" | null =
    !liveRows && !todayRows ? "both" : !liveRows ? "live" : !todayRows ? "today" : null;
  return {
    matches: [...liveMatches, ...todayMatches].map(m =>
      m.recap_card_url ? { ...m, recap_card_url: publicRecapUrl(m.recap_card_url, m.id) } : m),
    liveCount: liveMatches.length,
    todayCount: todayMatches.length,
    unavailable,
  };
}
