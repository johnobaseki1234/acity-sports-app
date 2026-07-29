/**
 * Pure pitch geometry for the match lineup view.
 *
 * Kept free of React so the spacing rules — the part most likely to break the
 * layout on a phone — can be tested directly.
 */

/**
 * Builder slots are saved on a per-team vertical canvas (y=88 own goal at the
 * bottom, y=15 attacking at the top). The public display folds both teams
 * onto one full pitch: home defends the bottom goal, away the top.
 */
export function toFullPitch(x: number, y: number, side: "home" | "away"): { x: number; y: number } {
  if (side === "home") return { x, y: 50 + y / 2 };
  return { x: 100 - x, y: 50 - y / 2 };
}

/** Rows closer together than this (canvas units) are treated as one line. */
const ROW_TOLERANCE = 6;
const ROW_TOP = 16;
const ROW_BOTTOM = 88;

/**
 * Evenly redistributes a team's rows down its own half.
 *
 * The builder saves whatever y a coach dragged to, which routinely leaves the
 * keeper and the back line only ~9% of the pitch apart. Folded onto a shared
 * pitch and rendered at phone width, those rows collide. Clustering the rows
 * and spacing them evenly guarantees a collision-free layout at any height —
 * for 11-a-side, 9-a-side or any other format — while leaving each player's
 * horizontal position, the part that actually conveys the formation, alone.
 *
 * Mutates and returns the given array.
 */
export function normalizeRowSpacing<T extends { y: number }>(placed: T[]): T[] {
  if (placed.length === 0) return placed;

  const sorted = [...placed].sort((a, b) => a.y - b.y);
  const clusters: { y: number; items: T[] }[] = [];
  for (const p of sorted) {
    const current = clusters[clusters.length - 1];
    if (current && Math.abs(p.y - current.y) <= ROW_TOLERANCE) current.items.push(p);
    else clusters.push({ y: p.y, items: [p] });
  }

  const n = clusters.length;
  clusters.forEach((cluster, i) => {
    const y =
      n === 1 ? (ROW_TOP + ROW_BOTTOM) / 2 : ROW_TOP + ((ROW_BOTTOM - ROW_TOP) * i) / (n - 1);
    for (const item of cluster.items) item.y = y;
  });

  return placed;
}
