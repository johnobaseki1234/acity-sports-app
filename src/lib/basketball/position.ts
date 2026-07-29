/**
 * Basketball position classification and ordering — pure, no I/O.
 *
 * Every basketball player list in Fenrix reads in the same order a coach calls
 * a lineup: PG → SG → SF → PF → C, then everyone else ("Bench"). A scorer
 * glancing at the console mid-possession finds the same player in the same
 * relative place whether they are looking at the on-court rail, the player
 * picker, or the substitution sheet.
 *
 * `players.position` is free text typed by an admin, so the lookup covers
 * shorthand, long forms, and the coarse G/F/C groups a roster might use.
 */

export type BasketballPosition = "PG" | "SG" | "SF" | "PF" | "C";

/** Canonical order. Index in this array IS the sort rank. */
export const BASKETBALL_POSITION_ORDER: BasketballPosition[] = ["PG", "SG", "SF", "PF", "C"];

/** Rank given to a player whose position is missing or unrecognised — they
 *  sort after every classified player, under the "Bench" heading. */
export const BENCH_RANK = BASKETBALL_POSITION_ORDER.length;

/** Coarse groups map to the earlier of their two slots: a roster that only
 *  says "G" sorts with the guards rather than falling to the bench. */
const POSITION_LOOKUP: Record<string, BasketballPosition> = {
  PG: "PG", "POINT GUARD": "PG", POINTGUARD: "PG", "1": "PG",
  SG: "SG", "SHOOTING GUARD": "SG", SHOOTINGGUARD: "SG", "2": "SG",
  G: "PG", GUARD: "PG", CG: "PG", "COMBO GUARD": "PG",
  SF: "SF", "SMALL FORWARD": "SF", SMALLFORWARD: "SF", "3": "SF", WING: "SF",
  PF: "PF", "POWER FORWARD": "PF", POWERFORWARD: "PF", "4": "PF",
  F: "SF", FORWARD: "SF", GF: "SF", "G/F": "SF", "F/G": "SF",
  C: "C", CENTER: "C", CENTRE: "C", "5": "C",
  FC: "PF", "F/C": "PF", "C/F": "PF", BIG: "PF",
};

export function basketballPosition(pos?: string | null): BasketballPosition | null {
  if (!pos) return null;
  return POSITION_LOOKUP[pos.trim().toUpperCase()] ?? null;
}

/** 0–4 for a recognised position, BENCH_RANK otherwise. */
export function basketballPositionRank(pos?: string | null): number {
  const resolved = basketballPosition(pos);
  return resolved ? BASKETBALL_POSITION_ORDER.indexOf(resolved) : BENCH_RANK;
}

/** Minimal shape the sorter needs — works for roster rows and lineup rows alike. */
export type SortablePlayer = {
  id: string;
  position?: string | null;
  jersey_number?: number | string | null;
};

function jerseyValue(n: number | string | null | undefined): number {
  const parsed = typeof n === "number" ? n : parseInt(String(n ?? ""), 10);
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
}

/**
 * Sort into PG → SG → SF → PF → C → Bench, jersey number breaking ties.
 *
 * `courtIds` promotes a set of players (the on-court five, or a submitted
 * starting five) above everyone else; within each block the position order
 * still applies. Pass nothing and the whole list is ordered by position alone.
 *
 * Pure: returns a new array, never mutates the input.
 */
export function sortBasketballPlayers<T extends SortablePlayer>(
  players: readonly T[],
  courtIds?: readonly string[] | ReadonlySet<string>
): T[] {
  const onCourt =
    courtIds === undefined
      ? null
      : courtIds instanceof Set
        ? courtIds
        : new Set(courtIds as readonly string[]);

  return [...players].sort((a, b) => {
    if (onCourt) {
      const aOn = onCourt.has(a.id) ? 0 : 1;
      const bOn = onCourt.has(b.id) ? 0 : 1;
      if (aOn !== bOn) return aOn - bOn;
    }
    const rankDiff = basketballPositionRank(a.position) - basketballPositionRank(b.position);
    if (rankDiff !== 0) return rankDiff;
    return jerseyValue(a.jersey_number) - jerseyValue(b.jersey_number);
  });
}

/** Apply the basketball order only for basketball; every other sport keeps the
 *  caller's existing order (football lists are jersey-ordered by the query). */
export function sortRosterForSport<T extends SortablePlayer>(
  players: readonly T[],
  sportSlug: string,
  courtIds?: readonly string[] | ReadonlySet<string>
): T[] {
  return sportSlug === "basketball" ? sortBasketballPlayers(players, courtIds) : [...players];
}
