/**
 * Group-stage fixture generation + qualification — pure functions, no I/O.
 *
 * Built for Ashesi's AFA FA Cup: 6 teams split into 2 groups of 3, SINGLE
 * round-robin inside each group (every team plays the other two once → 2 games
 * per team, 6 group games total). The top 2 of each group cross over into
 * semifinals: A1 v B2 and B1 v A2, then a single-match final.
 *
 * Distinct from `roundRobin.ts`, which is the DOUBLE round-robin used by full
 * league seasons. Nothing here touches the basketball series engine.
 */

export type GroupFixture = {
  /** Group label this fixture belongs to, e.g. "A". */
  group: string;
  /** Matchday within the group stage (1-based). */
  round: number;
  homeId: string;
  awayId: string;
};

function shuffle<T>(input: readonly T[]): T[] {
  const a = input.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Splits teams into `groupCount` groups of as-equal size as possible, dealt
 * round-robin so a randomised draw spreads teams evenly rather than putting
 * the first three into group A.
 */
export function drawGroups(
  teamIds: readonly string[],
  groupCount = 2,
  opts: { randomize?: boolean } = {}
): Record<string, string[]> {
  const randomize = opts.randomize ?? true;
  const pool = randomize ? shuffle(teamIds) : teamIds.slice();
  const groups: Record<string, string[]> = {};
  for (let i = 0; i < groupCount; i++) groups[String.fromCharCode(65 + i)] = [];
  pool.forEach((id, i) => {
    groups[String.fromCharCode(65 + (i % groupCount))].push(id);
  });
  return groups;
}

/**
 * Single round-robin inside one group via the circle method — each team plays
 * every other exactly once. For an odd group size one team rests each round.
 */
export function generateSingleRoundRobin(
  teamIds: readonly string[],
  opts: { randomize?: boolean } = {}
): { round: number; homeId: string; awayId: string }[] {
  const randomize = opts.randomize ?? true;
  if (teamIds.length < 2) return [];

  const BYE = "__BYE__";
  const teams: string[] = randomize ? shuffle(teamIds) : teamIds.slice();
  if (teams.length % 2 === 1) teams.push(BYE);

  const n = teams.length;
  const half = n / 2;
  const arr = teams.slice();
  const out: { round: number; homeId: string; awayId: string }[] = [];

  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < half; i++) {
      let home = arr[i];
      let away = arr[n - 1 - i];
      if (home === BYE || away === BYE) continue;
      if (randomize && Math.random() < 0.5) [home, away] = [away, home];
      out.push({ round: r + 1, homeId: home, awayId: away });
    }
    const rest = arr.slice(1);
    rest.unshift(rest.pop()!);
    for (let k = 1; k < n; k++) arr[k] = rest[k - 1];
  }
  return out;
}

/** Full group-stage fixture list across every group, rounds aligned. */
export function generateGroupStage(
  groups: Record<string, string[]>,
  opts: { randomize?: boolean } = {}
): GroupFixture[] {
  const fixtures: GroupFixture[] = [];
  for (const [group, ids] of Object.entries(groups)) {
    for (const f of generateSingleRoundRobin(ids, opts)) {
      fixtures.push({ group, round: f.round, homeId: f.homeId, awayId: f.awayId });
    }
  }
  return fixtures.sort((a, b) => a.round - b.round || a.group.localeCompare(b.group));
}

/**
 * Cross-over semifinal pairings from finished group tables: winner of each
 * group faces the runner-up of the next, so the two group winners can only
 * meet in the final.
 *
 * `standings` maps a group label to its teams in finishing order (the caller
 * supplies this from the existing computeStandings(), filtered per group — the
 * AFA uses exactly the same tiebreakers as ACPL).
 */
export function crossOverSemifinals(
  standings: Record<string, string[]>,
  qualifiersPerGroup = 2
): { seedLabel: string; teamId: string }[] {
  const labels = Object.keys(standings).sort();
  if (labels.length < 2) return [];

  const pairs: { seedLabel: string; teamId: string }[] = [];
  labels.forEach((label, i) => {
    const other = labels[(i + 1) % labels.length];
    const winner = standings[label]?.[0];
    const runnerUp = standings[other]?.[qualifiersPerGroup - 1];
    if (winner) pairs.push({ seedLabel: `${label}1`, teamId: winner });
    if (runnerUp) pairs.push({ seedLabel: `${other}${qualifiersPerGroup}`, teamId: runnerUp });
  });
  return pairs;
}

/** Total group-stage matches for a set of groups (single round-robin each). */
export function groupStageMatchCount(groups: Record<string, string[]>): number {
  return Object.values(groups).reduce((sum, ids) => sum + (ids.length * (ids.length - 1)) / 2, 0);
}
