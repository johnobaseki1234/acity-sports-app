import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushToUsers } from "@/lib/notifications/push";
import { formatPushKeyMoment } from "@/lib/notifications/formatter";
import { authorizeMatchWriter, isUuid } from "@/lib/auth/matchAccess";

/**
 * Anything below U+0020 (newlines, NUL, the C0 block) and U+007F is stripped
 * out of free text that reaches a push body. A push notification renders on a
 * lock screen, so a newline lets attacker-controlled text impersonate a second
 * line of Fenrix's own copy.
 */
const SPACE = 0x20;
const DEL = 0x7f;

function sanitizeName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let out = "";
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    out += code < SPACE || code === DEL ? " " : ch;
  }
  return out.replace(/\s+/g, " ").trim().slice(0, 60) || undefined;
}

/** Notifies fans following either team (and the scoring player, for goals)
 * of an in-game key moment: a football goal or a basketball quarter ending.
 * Called fire-and-forget from ScorerConsole right after the event/score is
 * committed — failures here should never block scoring.
 *
 * Gated: `playerName` lands verbatim in a push body delivered under Fenrix's
 * name, so this route is restricted to the device scoring the match, and the
 * name is still sanitized and length-clamped even then. */
export async function POST(request: Request) {
  const { matchId, eventType, playerId, playerName, quarterNumber, scorerToken } = await request.json();
  const access = await authorizeMatchWriter(matchId, scorerToken);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  if (typeof eventType !== "string" || eventType.length === 0 || eventType.length > 64) {
    return NextResponse.json({ error: "eventType required" }, { status: 400 });
  }
  // playerId feeds a raw PostgREST `.or()` filter string below — only ever
  // interpolate it once it's confirmed to be a UUID, never the raw input.
  const safePlayerId = isUuid(playerId) ? playerId : null;
  const safePlayerName = sanitizeName(playerName);
  const safeQuarter = Number.isFinite(Number(quarterNumber)) ? Number(quarterNumber) : undefined;

  const supabase = createAdminClient();
  const { data: match } = await supabase
    .from("matches")
    .select(`
      id, home_team_id, away_team_id, home_score, away_score,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(sport:sports(slug))
    `)
    .eq("id", matchId)
    .single();

  if (!match) return NextResponse.json({ error: "match not found" }, { status: 404 });

  const homeTeam = match.home_team as unknown as { name: string };
  const awayTeam = match.away_team as unknown as { name: string };
  const sportSlug = (match.season as unknown as { sport?: { slug: string } })?.sport?.slug ?? "football";

  const push = formatPushKeyMoment(sportSlug, eventType, {
    leagueName: "",
    homeTeamName: homeTeam?.name ?? "Home",
    awayTeamName: awayTeam?.name ?? "Away",
    homeScore: match.home_score ?? 0,
    awayScore: match.away_score ?? 0,
    playerName: safePlayerName,
    quarterNumber: safeQuarter,
  });
  if (!push) return NextResponse.json({ notified: 0 });

  const { data: follows } = await supabase
    .from("user_follows")
    .select("user_id")
    .or(
      [
        `and(entity_type.eq.team,entity_id.in.(${[match.home_team_id, match.away_team_id].join(",")}))`,
        safePlayerId ? `and(entity_type.eq.player,entity_id.eq.${safePlayerId})` : undefined,
      ]
        .filter(Boolean)
        .join(",")
    );

  const userIds = [...new Set((follows ?? []).map((f) => f.user_id))];

  await sendPushToUsers(userIds, { ...push, url: `/match/${matchId}` });

  return NextResponse.json({ notified: userIds.length });
}
