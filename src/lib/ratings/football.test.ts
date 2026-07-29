import { describe, expect, it } from "vitest";
import { computeFootballRating, ratingTone, type FootballRatingInput } from "./football";
import type { PositionFamily } from "@/lib/football/position";

const base: FootballRatingInput = {
  family: "MF",
  minutesPlayed: 90,
  matchLengthMinutes: 90,
  isAppearance: true,
  goals: 0,
  assists: 0,
  shots: 0,
  shotsOnTarget: 0,
  tackles: 0,
  interceptions: 0,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
  ownGoals: 0,
  cleanSheet: false,
  goalsConceded: 0,
};

const rate = (over: Partial<FootballRatingInput>) =>
  computeFootballRating({ ...base, ...over }).rating!;

describe("baseline", () => {
  it("gives an uneventful full match exactly the baseline", () => {
    expect(rate({})).toBe(6);
  });

  it("returns null for a player who never appeared", () => {
    const r = computeFootballRating({ ...base, isAppearance: false, minutesPlayed: 0 });
    expect(r.rating).toBeNull();
    expect(r.contributions).toEqual([]);
  });

  it("stays within 0 and 10 for an absurd stat line", () => {
    const r = rate({ goals: 9, assists: 9, saves: 20, tackles: 30, interceptions: 30 });
    expect(r).toBeLessThanOrEqual(10);
    expect(r).toBeGreaterThanOrEqual(0);
  });
});

describe("position awareness", () => {
  it("rewards a goal more for a defender than for a forward", () => {
    expect(rate({ family: "DF", goals: 1 })).toBeGreaterThan(rate({ family: "FW", goals: 1 }));
  });

  it("rewards tackles more for a defender than for a forward", () => {
    expect(rate({ family: "DF", tackles: 4 })).toBeGreaterThan(rate({ family: "FW", tackles: 4 }));
  });

  it("only credits saves to goalkeepers", () => {
    expect(rate({ family: "GK", saves: 5 })).toBeGreaterThan(6);
    expect(rate({ family: "MF", saves: 5 })).toBe(6);
  });

  it("scores an unknown position on the midfield curve", () => {
    expect(rate({ family: null, goals: 1 })).toBe(rate({ family: "MF", goals: 1 }));
  });
});

describe("clean sheets and concessions", () => {
  it("rewards a goalkeeper clean sheet", () => {
    expect(rate({ family: "GK", cleanSheet: true })).toBeGreaterThan(6);
  });

  it("withholds the defender clean-sheet bonus below 60 minutes", () => {
    const short = rate({ family: "DF", cleanSheet: true, minutesPlayed: 30 });
    const full = rate({ family: "DF", cleanSheet: true, minutesPlayed: 90 });
    expect(full).toBeGreaterThan(short);
    expect(short).toBe(6);
  });

  it("penalises a goalkeeper for goals conceded", () => {
    expect(rate({ family: "GK", goalsConceded: 3 })).toBeLessThan(6);
  });
});

describe("negative events", () => {
  it("docks a yellow card", () => {
    expect(rate({ yellowCards: 1 })).toBeLessThan(6);
  });

  it("caps a sent-off player at 4.0 however well they played", () => {
    expect(rate({ goals: 3, assists: 2, redCards: 1 })).toBeLessThanOrEqual(4);
  });

  it("docks an own goal", () => {
    expect(rate({ ownGoals: 1 })).toBeLessThan(6);
  });
});

describe("minutes confidence", () => {
  it("does not let a 5-minute cameo goal outscore a full-match goal", () => {
    const cameo = rate({ goals: 1, minutesPlayed: 5 });
    const full = rate({ goals: 1, minutesPlayed: 90 });
    expect(cameo).toBeLessThan(full);
  });

  it("keeps a brief cameo near the baseline", () => {
    expect(rate({ goals: 1, minutesPlayed: 5 })).toBeLessThan(7);
  });

  it("still punishes an early red card despite few minutes", () => {
    expect(rate({ redCards: 1, minutesPlayed: 2 })).toBeLessThan(6);
  });
});

describe("shots", () => {
  it("does not pay twice for a shot that became a goal", () => {
    const onlyGoal = rate({ goals: 1, shots: 1, shotsOnTarget: 1 });
    const goalPlusExtraShot = rate({ goals: 1, shots: 3, shotsOnTarget: 2 });
    expect(goalPlusExtraShot).toBeGreaterThan(onlyGoal);
  });
});

describe("transparency", () => {
  it("labels every contribution that moved the number", () => {
    const r = computeFootballRating({ ...base, goals: 1, assists: 1, yellowCards: 1 });
    const labels = r.contributions.map((c) => c.label);
    expect(labels).toContain("Goal");
    expect(labels).toContain("Assist");
    expect(labels).toContain("Yellow card");
    expect(r.contributions.every((c) => c.delta !== 0)).toBe(true);
  });
});

describe("ratingTone", () => {
  it("maps scores to display tones", () => {
    const cases: [number, string][] = [
      [9, "elite"],
      [7.4, "good"],
      [6, "average"],
      [3, "poor"],
    ];
    for (const [value, tone] of cases) expect(ratingTone(value)).toBe(tone);
  });
});

describe("families", () => {
  it("produces a rating for every position family", () => {
    const families: PositionFamily[] = ["GK", "DF", "MF", "FW"];
    for (const family of families) expect(rate({ family })).toBe(6);
  });
});
