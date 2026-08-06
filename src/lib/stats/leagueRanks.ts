/**
 * League-wide game-average lines + competition ranking for the player profile.
 *
 * Basketball profiles show strict per-game averages (never seasonal totals),
 * each annotated with the player's exact rank across the whole league.
 * Percentages require a 5-attempt minimum before they qualify for ranking —
 * mirrors the League Leaders eligibility rule.
 */

type StatRow = Record<string, unknown>;

function num(row: StatRow, key: string): number {
  const v = row[key];
  return typeof v === "number" ? v : 0;
}

function avg(total: number, games: number): number {
  if (!games) return 0;
  return Number((total / games).toFixed(1));
}

function pct(made: number, attempts: number): number {
  if (!attempts) return 0;
  return Number(((made / attempts) * 100).toFixed(1));
}

export type BasketballAverages = {
  playerId: string;
  games: number;
  ppg: number;
  rpg: number;
  apg: number;
  bpg: number;
  spg: number;
  topg: number;
  pfpg: number;
  /** null until the 5-attempt qualifying floor is met */
  ftPct: number | null;
  tpPct: number | null;
  /** Always null: `player_stats.minutes_played` is a hardcoded 0 for every
   *  sport (see supabase/phase-bn/phase-bv — no game clock is captured for
   *  basketball), so there is no real value to average. TODO: once the
   *  scorer console tracks a per-player game clock, replace with a real avg. */
  mpg: number | null;
};

export function computeBasketballAverages(
  row: StatRow,
  games: number
): BasketballAverages {
  const totalPoints =
    num(row, "two_pointers_made") * 2 +
    num(row, "three_pointers_made") * 3 +
    num(row, "free_throws_made");

  return {
    playerId: String(row.player_id ?? ""),
    games,
    ppg: avg(totalPoints, games),
    rpg: avg(num(row, "rebounds"), games),
    apg: avg(num(row, "assists"), games),
    bpg: avg(num(row, "blocks"), games),
    spg: avg(num(row, "steals"), games),
    topg: avg(num(row, "turnovers"), games),
    pfpg: avg(num(row, "personal_fouls"), games),
    ftPct: num(row, "free_throws_attempted") >= 5 ? pct(num(row, "free_throws_made"), num(row, "free_throws_attempted")) : null,
    tpPct: num(row, "three_pointers_attempted") >= 5 ? pct(num(row, "three_pointers_made"), num(row, "three_pointers_attempted")) : null,
    mpg: null,
  };
}

/** Standard competition ranking: 1 + count of strictly better entries. */
export function rankAcross(values: (number | null)[], mine: number | null): number | null {
  if (mine == null) return null;
  let better = 0;
  for (const v of values) {
    if (v != null && v > mine) better++;
  }
  return better + 1;
}

export function rankLabel(rank: number | null): string | undefined {
  return rank == null ? undefined : `#${rank} in League`;
}
