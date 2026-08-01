/**
 * League fixture generation — pure functions, no I/O.
 *
 * Double round-robin via the circle method: every team plays every other team
 * twice (once home, once away). For n teams that is n·(n−1) ordered fixtures
 * across 2·(n−1) matchweeks, each week a perfect matching (every team plays
 * exactly once). 6 teams → 30 fixtures, 10 matchweeks, 3 matches per week.
 *
 * Because a double round-robin contains BOTH orientations of every pairing,
 * each team is guaranteed exactly (n−1) home and (n−1) away fixtures — home/away
 * is always balanced regardless of the randomised draw.
 *
 * Used by football AND basketball league seasons — the schedule shape is the
 * same for both. Nothing here touches the basketball best-of-N playoff series
 * engine, which schedules its own games separately.
 */

export type Fixture = { round: number; homeId: string; awayId: string };

const BYE = "__BYE__";

function shuffle<T>(input: readonly T[]): T[] {
  const a = input.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Builds a full double round-robin. When `randomize` is true (default) the
 * team order, per-fixture home/away orientation, and matchweek order are all
 * shuffled, so the schedule isn't a predictable 1-plays-2 sequence — while
 * still guaranteeing every ordered pair occurs exactly once.
 */
export function generateDoubleRoundRobin(
  teamIds: readonly string[],
  opts: { randomize?: boolean } = {}
): Fixture[] {
  const randomize = opts.randomize ?? true;
  if (teamIds.length < 2) return [];

  const teams: string[] = randomize ? shuffle(teamIds) : teamIds.slice();
  // Odd team counts get a rotating BYE (that team rests that week).
  if (teams.length % 2 === 1) teams.push(BYE);

  const n = teams.length;
  const roundsCount = n - 1;
  const half = n / 2;

  const arr = teams.slice();
  const firstLeg: { homeId: string; awayId: string }[][] = [];

  for (let r = 0; r < roundsCount; r++) {
    const round: { homeId: string; awayId: string }[] = [];
    for (let i = 0; i < half; i++) {
      let home = arr[i];
      let away = arr[n - 1 - i];
      if (home === BYE || away === BYE) continue; // that team rests
      if (randomize && Math.random() < 0.5) [home, away] = [away, home];
      round.push({ homeId: home, awayId: away });
    }
    firstLeg.push(round);

    // Circle rotation: fix arr[0], rotate the rest clockwise.
    const rest = arr.slice(1);
    rest.unshift(rest.pop()!);
    for (let k = 1; k < n; k++) arr[k] = rest[k - 1];
  }

  // Second leg mirrors the first with home/away reversed → both orientations.
  const secondLeg = firstLeg.map((round) =>
    round.map((m) => ({ homeId: m.awayId, awayId: m.homeId }))
  );

  let allRounds = [...firstLeg, ...secondLeg];
  if (randomize) allRounds = shuffle(allRounds);

  const fixtures: Fixture[] = [];
  allRounds.forEach((round, idx) => {
    for (const m of round) fixtures.push({ round: idx + 1, homeId: m.homeId, awayId: m.awayId });
  });
  return fixtures;
}

/** Total matchweeks a double round-robin of n teams spans. */
export function matchweekCount(teamCount: number): number {
  if (teamCount < 2) return 0;
  const n = teamCount % 2 === 1 ? teamCount + 1 : teamCount;
  return 2 * (n - 1);
}

/** Total matches in a double round-robin (n teams, no byes counted). */
export function totalMatchCount(teamCount: number): number {
  return teamCount < 2 ? 0 : teamCount * (teamCount - 1);
}

/** Stable key for an ordered pairing, used to reconcile against existing rows. */
export function pairingKey(homeId: string, awayId: string): string {
  return `${homeId}|${awayId}`;
}
