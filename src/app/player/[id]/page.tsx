import { createClient } from "../../../lib/supabase/server";
import { notFound } from "next/navigation";
import { Trophy, Award, Activity } from "lucide-react";
import { PlayerStatsTabs, type SportStatBlock, type StatLine } from "./PlayerStatsTabs";
import { humanizeEventType } from "../../../lib/utils/humanizeEventType";
import FollowButton from "../../../components/ui/FollowButton";
import { BackButton } from "../../../components/ui/BackButton";
import {
  computeBasketballAverages,
  rankAcross,
  rankLabel,
  type BasketballAverages,
} from "../../../lib/stats/leagueRanks";

interface PlayerPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fromMatch?: string }>;
}

type RawEvent = {
  id: string;
  event_type: string;
  match_minute: number | null;
  created_at: string;
  details: Record<string, unknown> | null;
  match?: {
    id: string;
    home_team?: { short_name: string | null } | null;
    away_team?: { short_name: string | null } | null;
  } | null;
};

function one<T>(value: T | T[] | null | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined;
}

/** Volleyball keeps its event-derived tallies; basketball/football lines come from the league stat views. */
function aggregateVolleyball(events: RawEvent[]): StatLine[] {
  let kills = 0, aces = 0, blocks = 0, points = 0;
  for (const e of events) {
    switch (e.event_type) {
      case "kill": kills++; points++; break;
      case "ace": aces++; points++; break;
      case "block": blocks++; points++; break; // combined tally
      case "point": points++; break;
    }
  }
  return [
    { label: "Points", value: points },
    { label: "Kills", value: kills },
    { label: "Aces", value: aces },
    { label: "Blocks", value: blocks },
  ];
}

/**
 * Basketball engine: strict per-game averages — never seasonal totals — with
 * the player's exact league-wide rank rendered under every qualifying value.
 */
function basketballStatLines(mine: BasketballAverages, pool: BasketballAverages[]): StatLine[] {
  const ranked = mine.games > 0;
  const sub = (values: (number | null)[], value: number | null) =>
    ranked ? rankLabel(rankAcross(values, value)) : undefined;

  return [
    { label: "PPG", value: mine.ppg, sub: sub(pool.map((a) => a.ppg), mine.ppg) },
    { label: "RPG", value: mine.rpg, sub: sub(pool.map((a) => a.rpg), mine.rpg) },
    { label: "APG", value: mine.apg, sub: sub(pool.map((a) => a.apg), mine.apg) },
    { label: "BPG", value: mine.bpg, sub: sub(pool.map((a) => a.bpg), mine.bpg) },
    { label: "SPG", value: mine.spg, sub: sub(pool.map((a) => a.spg), mine.spg) },
    {
      label: "FT%",
      value: mine.ftPct ?? "—",
      sub: mine.ftPct != null ? sub(pool.map((a) => a.ftPct), mine.ftPct) : "Min 5 attempts",
    },
    {
      label: "3PT%",
      value: mine.tpPct ?? "—",
      sub: mine.tpPct != null ? sub(pool.map((a) => a.tpPct), mine.tpPct) : "Min 5 attempts",
    },
  ];
}

/** Football engine: cumulative season totals only — Golden Boot / Golden Glove metrics. */
function footballStatLines(row: Record<string, unknown> | undefined): StatLine[] {
  const n = (key: string) => {
    const v = row?.[key];
    return typeof v === "number" ? v : 0;
  };
  return [
    { label: "Goals", value: n("goals") },
    { label: "Assists", value: n("assists") },
    { label: "Saves", value: n("saves") },
    { label: "Clean Sheets", value: n("clean_sheets") },
  ];
}

const EVENT_SELECT = `
  id, event_type, match_minute, created_at, details,
  match:matches(
    id,
    home_team:teams!matches_home_team_id_fkey(short_name),
    away_team:teams!matches_away_team_id_fkey(short_name)
  )
`;

type SupabaseLike = Awaited<ReturnType<typeof createClient>>;

async function getTeamSport(
  supabase: SupabaseLike,
  teamId: string
): Promise<{ slug: string; name: string; icon: string } | null> {
  const { data } = await supabase
    .from("season_teams")
    .select("season:seasons(sport:sports(slug, name, icon))")
    .eq("team_id", teamId)
    .limit(1)
    .maybeSingle();
  const season = one(data?.season as { sport: unknown }[]);
  const sport = one(season?.sport as { slug: string; name: string; icon: string }[]);
  return sport ?? null;
}

export default async function PlayerProfilePage({ params, searchParams }: PlayerPageProps) {
  const { id } = await params;
  const { fromMatch } = await searchParams;
  const supabase = await createClient();

  const { data: player, error: playerError } = await supabase
    .from("players")
    .select("*, team:teams(*)")
    .eq("id", id)
    .single();

  if (playerError || !player) {
    notFound();
  }

  let records = [player];
  if (player.athlete_key) {
    const { data: linked } = await supabase
      .from("players")
      .select("*, team:teams(*)")
      .eq("athlete_key", player.athlete_key);
    if (linked && linked.length > 0) records = linked;
  }

  // League stat views — the same source the League Leaders boards read from,
  // so profile numbers and leaderboards can never disagree.
  const [{ data: statRows }, { data: countRows }] = await Promise.all([
    supabase.from("player_stats").select("*"),
    supabase.from("player_game_counts").select("player_id, games_played"),
  ]);
  const allStats = (statRows ?? []) as Record<string, unknown>[];
  const gameCounts = new Map<string, number>(
    (countRows ?? []).map((c) => [c.player_id as string, (c.games_played as number) ?? 0])
  );

  // League-wide basketball average pool — the ranking universe.
  const basketballPool = allStats
    .filter((r) => r.sport_slug === "basketball")
    .map((r) => computeBasketballAverages(r, gameCounts.get(String(r.player_id)) ?? 0))
    .filter((a) => a.games > 0);

  const blocks: SportStatBlock[] = [];
  for (const rec of records) {
    const sport = await getTeamSport(supabase, rec.team_id);
    if (!sport) continue;

    const { data: events } = await supabase
      .from("match_events")
      .select(EVENT_SELECT)
      .eq("player_id", rec.id)
      .order("created_at", { ascending: false });

    const rawEvents = (events ?? []) as unknown as RawEvent[];
    const viewRow = allStats.find((r) => String(r.player_id) === rec.id);

    let stats: StatLine[];
    if (sport.slug === "basketball") {
      const mine =
        basketballPool.find((a) => a.playerId === rec.id) ??
        computeBasketballAverages(viewRow ?? { player_id: rec.id }, gameCounts.get(rec.id) ?? 0);
      stats = basketballStatLines(mine, basketballPool);
    } else if (sport.slug === "football") {
      stats = footballStatLines(viewRow);
    } else {
      stats = aggregateVolleyball(rawEvents);
    }

    blocks.push({
      sportSlug: sport.slug,
      sportName: sport.name,
      sportIcon: sport.icon,
      teamName: rec.team?.name ?? "",
      playerId: rec.id,
      stats,
      // Season-long zone telemetry for the shot map (all this player's shots).
      zoneEvents: rawEvents.map((e) => ({
        player_id: rec.id,
        event_type: e.event_type,
        details: e.details,
      })),
      // Recent form strictly capped at the last 10 ledger entries.
      events: rawEvents.slice(0, 10).map((e) => ({
        id: e.id,
        label: humanizeEventType(e.event_type),
        minute: e.match_minute,
        matchup: `${e.match?.home_team?.short_name ?? "?"} vs ${e.match?.away_team?.short_name ?? "?"}`,
      })),
    });
  }

  return (
    <div className="min-h-screen bg-fenrix-charcoal text-zinc-100 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">

        {/* History-pop back control — deep links fall back to box score / team page */}
        <BackButton
          fallbackHref={fromMatch ? `/match/${fromMatch}?tab=box` : player.team ? `/team/${player.team.slug}` : "/"}
          label={fromMatch ? "Back to Box Score" : player.team ? `Back to ${player.team.name}` : "Back"}
        />

        {/* Premium Profile Info Header Panel */}
        <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 relative overflow-hidden shadow-2xl">
          <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b from-fenrix-volt to-fenrix-crimson" />

          <div className="flex items-center gap-5">
            {player.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={player.photo_url}
                alt={player.name}
                className="w-20 h-20 sm:w-24 sm:h-24 object-cover rounded-2xl border-2 border-white/10 bg-zinc-800"
              />
            ) : (
              <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl bg-gradient-to-br from-zinc-800 to-zinc-900 border border-white/10 flex items-center justify-center font-black text-2xl text-white tracking-tighter">
                #{player.jersey_number ?? "00"}
              </div>
            )}

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-black tracking-tight text-white uppercase">
                  {player.name}
                </h1>
                {blocks.length > 1 && (
                  <span className="text-[9px] font-black uppercase tracking-wider bg-fenrix-volt/10 text-fenrix-volt px-2 py-0.5 rounded-md flex items-center gap-1">
                    <Trophy className="h-2.5 w-2.5" /> Multi-Sport
                  </span>
                )}
              </div>
              <p className="text-sm text-zinc-400 mt-1 font-medium">
                {player.team?.name || "Independent"} · <span className="text-fenrix-volt font-semibold">{player.position || "Athlete"}</span>
                {player.secondary_position ? ` / ${player.secondary_position}` : ""}
              </p>
              <FollowButton entityType="player" entityId={player.id} followLabel="Follow Player" />
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-3 bg-black/30 border border-white/10 px-4 py-3 rounded-xl">
            <Award className="h-5 w-5 text-fenrix-volt" />
            <div>
              <span className="block text-[9px] font-black text-zinc-500 uppercase tracking-wider">Status</span>
              <span className="text-xs font-bold text-zinc-200">
                {player.status === "alumni" || player.status === "retired" || !player.is_active
                  ? "Alumni — Team Record"
                  : "Active Roster"}
              </span>
            </div>
          </div>
        </div>

        {/* Dynamic Presentation Component Tabs Area */}
        <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 sm:p-6">
          <div className="flex items-center gap-2 mb-4 border-b border-white/10 pb-3">
            <Activity className="h-4 w-4 text-fenrix-volt" />
            <h3 className="text-xs font-black uppercase tracking-wider text-zinc-500">
              Aggregated Metrics & Historical Events Log
            </h3>
          </div>
          <PlayerStatsTabs blocks={blocks} />
        </div>

      </div>
    </div>
  );
}