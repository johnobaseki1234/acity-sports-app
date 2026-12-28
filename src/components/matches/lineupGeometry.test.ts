import { describe, expect, it } from "vitest";
import { normalizeRowSpacing, toFullPitch } from "./lineupGeometry";
import { FOOTBALL_FORMATION } from "@/lib/tournament/formations";

type Row = { x: number; y: number };

const mk = (ys: number[]): Row[] => ys.map((y) => ({ x: 50, y }));

/** Vertical pixels between adjacent rows once folded onto a shared pitch. */
function rowGapsPx(canvasYs: number[], side: "home" | "away", pitchHeightPx: number): number[] {
  const spaced = normalizeRowSpacing(mk(canvasYs));
  const ys = [...new Set(spaced.map((p) => toFullPitch(p.x, p.y, side).y))].sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < ys.length; i++) gaps.push(((ys[i] - ys[i - 1]) / 100) * pitchHeightPx);
  return gaps;
}

/** Circle + name + position label stacked in one marker, at phone size. */
const MARKER_HEIGHT_PX = 55;
/** The `min-h-[460px]` floor the pitch container enforces. Four rows per half
 *  means the tightest gap is 12% of the pitch, so this floor is what keeps
 *  that gap above one marker's height — lower it and markers overlap. */
const MIN_PITCH_PX = 460;

describe("row normalisation", () => {
  it("clusters players sharing a row and spreads rows evenly", () => {
    // A 4-2-3-1-ish shape: keeper, back four, midfield three, front three.
    const spaced = normalizeRowSpacing(mk([88, 70, 70, 70, 70, 45, 45, 45, 18, 18, 18]));
    const rows = [...new Set(spaced.map((p) => p.y))].sort((a, b) => a - b);
    expect(rows).toEqual([16, 40, 64, 88]);
  });

  it("tolerates rows a coach dragged slightly out of line", () => {
    const spaced = normalizeRowSpacing(mk([70, 72, 67]));
    expect(new Set(spaced.map((p) => p.y)).size).toBe(1);
  });

  it("centres a single row", () => {
    const spaced = normalizeRowSpacing(mk([88]));
    expect(spaced[0].y).toBe(52);
  });
});

describe("no marker collisions at phone width", () => {
  it("fits eight distinct starter slots including one goalkeeper on either half", () => {
    expect(FOOTBALL_FORMATION).toHaveLength(8);
    expect(new Set(FOOTBALL_FORMATION.map(s => s.id)).size).toBe(8);
    expect(FOOTBALL_FORMATION.filter(s => s.id === "gk")).toHaveLength(1);
    for (const side of ["home", "away"] as const) {
      const gaps = rowGapsPx(FOOTBALL_FORMATION.map(s => s.y), side, MIN_PITCH_PX);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(MARKER_HEIGHT_PX);
    }
  });

  const ELEVEN = [88, 70, 70, 70, 70, 45, 45, 45, 18, 18, 18];
  const NINE = [88, 70, 70, 70, 45, 45, 45, 18, 18];

  it("keeps an 11-a-side XI clear of overlap on both halves", () => {
    for (const side of ["home", "away"] as const) {
      for (const gap of rowGapsPx(ELEVEN, side, MIN_PITCH_PX)) {
        expect(gap).toBeGreaterThanOrEqual(MARKER_HEIGHT_PX);
      }
    }
  });

  it("keeps a 9-a-side XI clear of overlap", () => {
    for (const side of ["home", "away"] as const) {
      for (const gap of rowGapsPx(NINE, side, MIN_PITCH_PX)) {
        expect(gap).toBeGreaterThanOrEqual(MARKER_HEIGHT_PX);
      }
    }
  });

  it("never lets the two teams' nearest rows collide across the halfway line", () => {
    const home = normalizeRowSpacing(mk(ELEVEN));
    const away = normalizeRowSpacing(mk(ELEVEN));
    const homeTop = Math.min(...home.map((p) => toFullPitch(p.x, p.y, "home").y));
    const awayBottom = Math.max(...away.map((p) => toFullPitch(p.x, p.y, "away").y));
    expect(((homeTop - awayBottom) / 100) * MIN_PITCH_PX).toBeGreaterThanOrEqual(MARKER_HEIGHT_PX);
  });
});

describe("pitch folding", () => {
  it("puts the home keeper nearest the bottom goal and the away keeper the top", () => {
    expect(toFullPitch(50, 88, "home").y).toBeGreaterThan(50);
    expect(toFullPitch(50, 88, "away").y).toBeLessThan(50);
  });

  it("mirrors the away side horizontally", () => {
    expect(toFullPitch(20, 70, "away").x).toBe(80);
  });
});
