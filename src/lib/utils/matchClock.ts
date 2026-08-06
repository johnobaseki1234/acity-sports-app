/**
 * Derives the current football match minute from the live clock — pure, no I/O.
 *
 * The scorer console used to ask for the minute twice: this computed clock in
 * the scoreboard, and a manual "Minute" number field the scorer had to type
 * into for every single event. The second one was the redundant clock — a
 * volunteer keeping up with a fast game had to look away to read a stopwatch
 * they were already looking at a few inches higher, then type it. Football
 * events now stamp themselves from this clock instead.
 *
 * Convention: the CURRENT, in-progress minute (0:00–0:59 elapsed → 1',
 * 44:00–44:59 → 45'), matching how every football broadcast labels a minute.
 */
export function currentFootballMinute(input: {
  /** ISO timestamp the current period started ticking from. */
  periodStartedAt: string | null | undefined;
  /** 1 for the first half, 2 for the second, etc. */
  currentPeriod: number | null | undefined;
  /** Minutes per regulation period (45 for standard football). */
  periodLengthMinutes?: number;
  /** Injected so this stays pure and testable — defaults to Date.now(). */
  now?: number;
}): number | null {
  const { periodStartedAt, currentPeriod, periodLengthMinutes = 45, now = Date.now() } = input;
  if (!periodStartedAt) return null;

  const elapsedMs = Math.max(0, now - new Date(periodStartedAt).getTime());
  const baseMinutes = Math.max(0, (currentPeriod ?? 1) - 1) * periodLengthMinutes;
  return baseMinutes + Math.floor(elapsedMs / 60000) + 1;
}

/** Fallback length of one regulation football period, in minutes. */
export const DEFAULT_FOOTBALL_PERIOD_MINUTES = 45;

/**
 * Minutes in one regulation period for THIS match. Officials can set it per
 * match (a 30-minute-half women's game, a 40-minute schools game); it is stored
 * in the `matches.period_length_minutes` column. Anything missing or invalid
 * falls back to the 45-minute standard.
 */
export function footballPeriodLengthMinutes(
  match: { period_length_minutes?: number | null } | null | undefined
): number {
  const n = match?.period_length_minutes;
  return typeof n === "number" && Number.isFinite(n) && n > 0
    ? n
    : DEFAULT_FOOTBALL_PERIOD_MINUTES;
}
