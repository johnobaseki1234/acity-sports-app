import { gameCount, timedGames } from "@/lib/basketball/appearances";
import { createClient } from "@/lib/supabase/client";
import { calculatePPG, calculateRPG, calculateAPG, calculateFGPercent } from "@/lib/stats/basketball";

export type CareerAverages = {
  gamesPlayed: number;
  /** Panel heading — per-game for basketball, season totals for football. */
  title: string;
  lines: { label: string; value: number }[];
};

export type CareerTotals = {
  goals?: number | null;
  assists?: number | null;
  saves?: number | null;
  two_pointers_made?: number | null;
  three_pointers_made?: number | null;
  free_throws_made?: number | null;
  rebounds?: number | null;
  steals?: number | null;
  blocks?: number | null;
  shots_missed?: number | null;
  tackles?: number | null;
};

/** Pure calculation — usable from both server and client contexts. */
export function computeCareerAverages(
  totals: CareerTotals | undefined,
  games: number,
  sportSlug: string
): CareerAverages | null {
  if (!totals || games === 0) return null;

  if (sportSlug === "basketball") {
    const totalPoints =
      (totals.two_pointers_made ?? 0) * 2 +
      (totals.three_pointers_made ?? 0) * 3 +
      (totals.free_throws_made ?? 0);
    return {
      gamesPlayed: games,
      title: "Season Averages",
      lines: [
        { label: "PPG", value: calculatePPG(totalPoints, games) },
        { label: "RPG", value: calculateRPG(totals.rebounds ?? 0, games) },
        { label: "APG", value: calculateAPG(totals.assists ?? 0, games) },
        { label: "BPG", value: calculateRPG(totals.blocks ?? 0, games) },
        { label: "SPG", value: calculateRPG(totals.steals ?? 0, games) },
      ],
    };
  }

  // Football is a low-event sport — per-game averages (a basketball
  // convention) read oddly here, so we surface raw season totals instead.
  return {
    gamesPlayed: games,
    title: "Season Totals",
    lines: [
      { label: "Goals", value: totals.goals ?? 0 },
      { label: "Assists", value: totals.assists ?? 0 },
      { label: "Saves", value: totals.saves ?? 0 },
    ],
  };
}

/**
 * Season career averages for a player, derived from the `player_stats` view
 * (season totals) divided by `player_game_counts` (distinct finished
 * matches from match_events). Returns null if the player has no games yet.
 */
export async function fetchCareerAverages(
  playerId: string,
  sportSlug: string
): Promise<CareerAverages | null> {
  const supabase = createClient();

  const [{ data: totals }, { data: count, error: countError }] = await Promise.all([
    supabase.from("player_stats").select("*").eq("player_id", playerId).maybeSingle(),
    supabase.from("player_game_counts").select("games_played").eq("player_id", playerId).maybeSingle(),
  ]);

  if (countError) return null;
  let games = count?.games_played ?? 0;
  if (sportSlug === "basketball" && totals?.team_id) {
    try {
      games = gameCount(playerId, games, await timedGames(supabase, [totals.team_id]));
    } catch {
      return null;
    }
  }
  return computeCareerAverages(totals ?? undefined, games, sportSlug);
}

export { calculateFGPercent };
