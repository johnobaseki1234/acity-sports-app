import { describe, it, expect } from "vitest";
import {
  computeShootoutState,
  shootoutScoreline,
  REGULATION_KICKS,
  type ShootoutKick,
  type ShootoutSide,
} from "./shootout";

/** Builds an alternating kick stream from a "hh"/"aa" style outcome string. */
function kicks(spec: Array<[ShootoutSide, boolean]>): ShootoutKick[] {
  return spec.map(([side, scored]) => ({ side, scored }));
}

/** Strictly alternating stream from two per-side outcome arrays. */
function alternating(
  homeOutcomes: boolean[],
  awayOutcomes: boolean[],
  firstKicker: ShootoutSide = "home"
): ShootoutKick[] {
  const out: ShootoutKick[] = [];
  const first = firstKicker;
  const second: ShootoutSide = firstKicker === "home" ? "away" : "home";
  const firstOutcomes = firstKicker === "home" ? homeOutcomes : awayOutcomes;
  const secondOutcomes = firstKicker === "home" ? awayOutcomes : homeOutcomes;
  const rounds = Math.max(firstOutcomes.length, secondOutcomes.length);
  for (let i = 0; i < rounds; i++) {
    if (i < firstOutcomes.length) out.push({ side: first, scored: firstOutcomes[i] });
    if (i < secondOutcomes.length) out.push({ side: second, scored: secondOutcomes[i] });
  }
  return out;
}

describe("computeShootoutState", () => {
  it("starts empty with the first kicker on the spot", () => {
    const s = computeShootoutState([]);
    expect(s.homeScore).toBe(0);
    expect(s.awayScore).toBe(0);
    expect(s.nextKicker).toBe("home");
    expect(s.isComplete).toBe(false);
    expect(s.winner).toBeNull();
    expect(s.inSuddenDeath).toBe(false);
  });

  it("honours a coin toss that gives away the first kick", () => {
    expect(computeShootoutState([], "away").nextKicker).toBe("away");
  });

  it("alternates sides as kicks are taken", () => {
    const s1 = computeShootoutState(kicks([["home", true]]));
    expect(s1.nextKicker).toBe("away");
    const s2 = computeShootoutState(kicks([["home", true], ["away", true]]));
    expect(s2.nextKicker).toBe("home");
  });

  it("counts only converted kicks toward the score", () => {
    const s = computeShootoutState(kicks([
      ["home", true], ["away", false], ["home", false], ["away", true],
    ]));
    expect(s.homeScore).toBe(1);
    expect(s.awayScore).toBe(1);
    expect(s.homeKicks).toBe(2);
    expect(s.awayKicks).toBe(2);
    expect(s.isComplete).toBe(false);
  });

  it("goes the full five each and declares the higher score", () => {
    // home 4/5, away 3/5
    const s = computeShootoutState(
      alternating([true, true, true, true, false], [true, false, true, true, false])
    );
    expect(s.homeScore).toBe(4);
    expect(s.awayScore).toBe(3);
    expect(s.isComplete).toBe(true);
    expect(s.winner).toBe("home");
    expect(s.nextKicker).toBeNull();
  });

  it("ends early once the lead is mathematically unreachable", () => {
    // home scores 3, away misses 3 — with 2 kicks left away can reach at most
    // 2, so it's over after away's third miss. A real shootout stops here.
    const s = computeShootoutState(
      alternating([true, true, true], [false, false, false])
    );
    expect(s.isComplete).toBe(true);
    expect(s.winner).toBe("home");
    expect(s.homeKicks).toBe(3);
    expect(s.awayKicks).toBe(3);
    expect(s.inSuddenDeath).toBe(false);
  });

  it("does not end early while the trailing side can still catch up", () => {
    // home 2/2, away 1/2 — away still has 3 kicks to home's 3, so it's live.
    const s = computeShootoutState(alternating([true, true], [true, false]));
    expect(s.isComplete).toBe(false);
    expect(s.winner).toBeNull();
  });

  it("enters sudden death when level after five each", () => {
    const s = computeShootoutState(
      alternating([true, true, true, false, false], [true, true, true, false, false])
    );
    expect(s.homeScore).toBe(3);
    expect(s.awayScore).toBe(3);
    expect(s.isComplete).toBe(false);
    expect(s.inSuddenDeath).toBe(true);
    expect(s.nextKicker).toBe("home");
  });

  it("does not decide mid-pair in sudden death", () => {
    // 6th home kick scored, away yet to reply — must not end the shootout.
    const spec = alternating(
      [true, true, true, true, true],
      [true, true, true, true, true]
    );
    spec.push({ side: "home", scored: true });
    const s = computeShootoutState(spec);
    expect(s.isComplete).toBe(false);
    expect(s.winner).toBeNull();
    expect(s.nextKicker).toBe("away");
  });

  it("resolves sudden death when one side scores and the other misses", () => {
    const spec = alternating(
      [true, true, true, true, true],
      [true, true, true, true, true]
    );
    spec.push({ side: "home", scored: true });
    spec.push({ side: "away", scored: false });
    const s = computeShootoutState(spec);
    expect(s.isComplete).toBe(true);
    expect(s.winner).toBe("home");
    expect(s.inSuddenDeath).toBe(true);
    expect(s.homeScore).toBe(6);
    expect(s.awayScore).toBe(5);
  });

  it("continues sudden death while pairs stay level", () => {
    const spec = alternating(
      [true, true, true, true, true],
      [true, true, true, true, true]
    );
    spec.push({ side: "home", scored: true });
    spec.push({ side: "away", scored: true });
    const s = computeShootoutState(spec);
    expect(s.isComplete).toBe(false);
    expect(s.inSuddenDeath).toBe(true);
    expect(s.nextKicker).toBe("home");
  });

  it("awards sudden death to the away side too", () => {
    const spec = alternating(
      [false, true, true, true, true],
      [false, true, true, true, true]
    );
    spec.push({ side: "home", scored: false });
    spec.push({ side: "away", scored: true });
    const s = computeShootoutState(spec);
    expect(s.isComplete).toBe(true);
    expect(s.winner).toBe("away");
  });

  it("keeps alternation correct in sudden death when away kicked first", () => {
    const spec = alternating(
      [true, true, true, true, true],
      [true, true, true, true, true],
      "away"
    );
    const s = computeShootoutState(spec, "away");
    expect(s.inSuddenDeath).toBe(true);
    expect(s.nextKicker).toBe("away");
  });

  it("handles a shootout where every kick is missed", () => {
    const s = computeShootoutState(
      alternating([false, false, false, false, false], [false, false, false, false, false])
    );
    expect(s.homeScore).toBe(0);
    expect(s.awayScore).toBe(0);
    expect(s.isComplete).toBe(false);
    expect(s.inSuddenDeath).toBe(true);
  });

  it("exposes five as the regulation kick count", () => {
    expect(REGULATION_KICKS).toBe(5);
  });
});

describe("shootoutScoreline", () => {
  it("renders home-away", () => {
    expect(shootoutScoreline({ homeScore: 4, awayScore: 2 })).toBe("4-2");
  });
});
