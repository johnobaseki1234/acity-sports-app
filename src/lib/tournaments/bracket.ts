/**
 * Single-elimination bracket generation — pure functions, no I/O.
 *
 * Terminology: round 1 is the widest round (quarter-finals in an 8-bracket);
 * the final is round log2(size). Node (round r, position p) sends its winner
 * to (r+1, floor(p/2)); even positions fill the parent's A slot, odd fill B.
 */

export const BRACKET_SIZES = [4, 8, 16] as const;
export type BracketSize = (typeof BRACKET_SIZES)[number];

export type PlannedNode = {
  round: number;
  position: number;
  /** Index into the planned-node list of the next-round node (null for the final). */
  parentIndex: number | null;
  teamAId: string | null;
  teamBId: string | null;
  seedA: number | null;
  seedB: number | null;
  /** Round-1 node with only one team — that team advances without playing. */
  isBye: boolean;
};

/**
 * Canonical seed order down the printed bracket, so seed 1 and seed 2 can
 * only meet in the final: size 8 → [1, 8, 4, 5, 2, 7, 3, 6].
 * Built by repeatedly interleaving each seed s with (2n+1-s).
 */
export function bracketSlotOrder(size: BracketSize): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    const next: number[] = [];
    for (const s of order) {
      next.push(s, n + 1 - s);
    }
    order = next;
  }
  return order;
}

export function roundsForSize(size: BracketSize): number {
  return Math.log2(size);
}

/** Human label for a round, counted back from the final. */
export function roundLabel(round: number, totalRounds: number): string {
  const fromFinal = totalRounds - round;
  if (fromFinal === 0) return "Final";
  if (fromFinal === 1) return "Semi-finals";
  if (fromFinal === 2) return "Quarter-finals";
  return `Round of ${2 ** (fromFinal + 1)}`;
}

/**
 * Minimum teams a bracket size can host: more than the next size down,
 * otherwise the admin should just pick the smaller bracket.
 */
export function minTeamsForSize(size: BracketSize): number {
  return size / 2 + 1;
}

/**
 * Plans every node of the bracket. `seededTeamIds[i]` is the team at seed
 * i+1; when fewer teams than `size` are given, the missing bottom seeds
 * become byes and their opponents pre-advance into round 2.
 *
 * Returns nodes ordered final-first (round descending), so callers inserting
 * into the DB can create each parent before the children that reference it.
 */
export function planBracket(size: BracketSize, seededTeamIds: string[]): PlannedNode[] {
  const teamCount = seededTeamIds.length;
  if (teamCount > size) throw new Error(`Too many teams (${teamCount}) for a ${size}-bracket.`);
  if (teamCount < minTeamsForSize(size)) {
    throw new Error(
      `A ${size}-team bracket needs at least ${minTeamsForSize(size)} teams — use a smaller bracket for ${teamCount}.`
    );
  }
  if (new Set(seededTeamIds).size !== teamCount) throw new Error("Each team can only hold one seed.");

  const totalRounds = roundsForSize(size);
  const teamAtSeed = (seed: number): string | null => seededTeamIds[seed - 1] ?? null;
  const slotOrder = bracketSlotOrder(size);

  // Build rounds descending so parents exist before children reference them.
  const nodes: PlannedNode[] = [];
  const indexOf = new Map<string, number>(); // "round:position" -> index in nodes
  for (let round = totalRounds; round >= 1; round--) {
    const nodesInRound = size / 2 ** round;
    for (let position = 0; position < nodesInRound; position++) {
      const parentIndex =
        round === totalRounds ? null : indexOf.get(`${round + 1}:${Math.floor(position / 2)}`)!;
      const node: PlannedNode = {
        round,
        position,
        parentIndex,
        teamAId: null,
        teamBId: null,
        seedA: null,
        seedB: null,
        isBye: false,
      };
      if (round === 1) {
        const seedA = slotOrder[position * 2];
        const seedB = slotOrder[position * 2 + 1];
        node.teamAId = teamAtSeed(seedA);
        node.teamBId = teamAtSeed(seedB);
        node.seedA = node.teamAId ? seedA : null;
        node.seedB = node.teamBId ? seedB : null;
        node.isBye = !node.teamAId !== !node.teamBId; // exactly one side present
      }
      indexOf.set(`${round}:${position}`, nodes.length);
      nodes.push(node);
    }
  }

  // Pre-advance bye winners into their round-2 slots.
  for (const node of nodes) {
    if (!node.isBye || node.parentIndex === null) continue;
    const winnerId = node.teamAId ?? node.teamBId;
    const winnerSeed = node.teamAId ? node.seedA : node.seedB;
    const parent = nodes[node.parentIndex];
    if (node.position % 2 === 0) {
      parent.teamAId = winnerId;
      parent.seedA = winnerSeed;
    } else {
      parent.teamBId = winnerId;
      parent.seedB = winnerSeed;
    }
  }

  return nodes;
}
