// ============================================================
// Volleyball rotation engine — pure, UI-agnostic.
// ============================================================
// FIVB rotation is clockwise. Court positions are numbered 1..6:
//
//     Front row:   P4  P3  P2
//     Back row:    P5  P6  P1   ← P1 serves
//
// A team rotates ONE position clockwise only when it wins the serve back
// (a "side-out"): the player in P2 moves to P1 and becomes the server, P1→P6,
// and so on. The team that is already serving does NOT rotate when it wins a
// rally — the same server continues.
//
// Rotation state is DERIVED (never stored mutably): from the set's starting
// lineup plus the ordered stream of rotation-affecting events (points and
// substitutions). This keeps it consistent with the event-sourced ledger and
// makes undo/redo automatic — remove an event, re-derive.
// ============================================================

export type Side = "home" | "away";

/** Positions indexed 0..5 == court P1..P6. index 0 (P1) is the serving spot. */
export type TeamRotation = {
  positions: (string | null)[]; // length 6, player ids
  libero: string | null;
};

export type StartingLineup = {
  home: TeamRotation;
  away: TeamRotation;
  /** Which side serves first this set. */
  firstServer: Side;
};

export type RotationEvent =
  | { kind: "point"; pointTo: Side }
  | { kind: "sub"; side: Side; playerOut: string; playerIn: string };

export type RotationState = {
  home: TeamRotation;
  away: TeamRotation;
  servingSide: Side;
  /** Player id currently in the serving team's P1 slot. */
  serverId: string | null;
};

/** Standard court layout for rendering — position numbers by row. */
export const COURT_ROWS: { front: number[]; back: number[] } = {
  front: [4, 3, 2],
  back: [5, 6, 1],
};

const other = (s: Side): Side => (s === "home" ? "away" : "home");

/** Clockwise rotate: newP1 = oldP2, … newP6 = oldP1 (left-rotate the array). */
function rotateClockwise(positions: (string | null)[]): (string | null)[] {
  if (positions.length === 0) return positions;
  return [...positions.slice(1), positions[0]];
}

function applySub(rot: TeamRotation, playerOut: string, playerIn: string): TeamRotation {
  const idx = rot.positions.indexOf(playerOut);
  if (idx === -1) return rot; // player not on court — ignore (already subbed / libero)
  const positions = [...rot.positions];
  positions[idx] = playerIn;
  return { ...rot, positions };
}

const cloneRotation = (r: TeamRotation): TeamRotation => ({ positions: [...r.positions], libero: r.libero });

/**
 * Fold the starting lineup + ordered events into the live rotation state.
 * `events` must be in chronological (oldest-first) order.
 */
export function deriveRotationState(lineup: StartingLineup, events: RotationEvent[]): RotationState {
  let home = cloneRotation(lineup.home);
  let away = cloneRotation(lineup.away);
  let servingSide: Side = lineup.firstServer;

  for (const ev of events) {
    if (ev.kind === "sub") {
      if (ev.side === "home") home = applySub(home, ev.playerOut, ev.playerIn);
      else away = applySub(away, ev.playerOut, ev.playerIn);
      continue;
    }
    // point
    if (ev.pointTo === servingSide) {
      // Serving team won — no rotation, same server continues.
      continue;
    }
    // Side-out: receiving team wins, rotates, and takes serve.
    if (ev.pointTo === "home") home = { ...home, positions: rotateClockwise(home.positions) };
    else away = { ...away, positions: rotateClockwise(away.positions) };
    servingSide = ev.pointTo;
  }

  const servingRot = servingSide === "home" ? home : away;
  return { home, away, servingSide, serverId: servingRot.positions[0] ?? null };
}

/** True when every court slot for both teams is filled — required before serving. */
export function isLineupComplete(lineup: StartingLineup): boolean {
  const full = (r: TeamRotation) => r.positions.length === 6 && r.positions.every((p) => !!p);
  return full(lineup.home) && full(lineup.away);
}

/** Map a team's rotation to { positionNumber -> playerId } for the court grid. */
export function positionsByNumber(rot: TeamRotation): Record<number, string | null> {
  const map: Record<number, string | null> = {};
  for (let i = 0; i < 6; i++) map[i + 1] = rot.positions[i] ?? null;
  return map;
}

export { other as otherSide };
