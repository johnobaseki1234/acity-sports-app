import { describe, expect, it } from "vitest";
import {
  basketballPosition,
  basketballPositionRank,
  BENCH_RANK,
  sortBasketballPlayers,
  sortRosterForSport,
  type SortablePlayer,
} from "./position";

const p = (id: string, position: string | null, jersey?: number): SortablePlayer => ({
  id,
  position,
  jersey_number: jersey ?? 0,
});

describe("position classification", () => {
  it("recognises the five canonical slots", () => {
    expect(basketballPosition("PG")).toBe("PG");
    expect(basketballPosition("SG")).toBe("SG");
    expect(basketballPosition("SF")).toBe("SF");
    expect(basketballPosition("PF")).toBe("PF");
    expect(basketballPosition("C")).toBe("C");
  });

  it("is case- and whitespace-insensitive", () => {
    expect(basketballPosition("  pg  ")).toBe("PG");
    expect(basketballPosition("Point Guard")).toBe("PG");
  });

  it("maps coarse groups to their earlier slot", () => {
    expect(basketballPosition("G")).toBe("PG");
    expect(basketballPosition("F")).toBe("SF");
    expect(basketballPosition("FC")).toBe("PF");
  });

  it("ranks anything unrecognised or missing as bench", () => {
    expect(basketballPositionRank(null)).toBe(BENCH_RANK);
    expect(basketballPositionRank("")).toBe(BENCH_RANK);
    expect(basketballPositionRank("Striker")).toBe(BENCH_RANK);
  });
});

describe("sortBasketballPlayers", () => {
  it("orders PG → SG → SF → PF → C → Bench", () => {
    const roster = [
      p("c", "C"),
      p("bench", null),
      p("sg", "SG"),
      p("pg", "PG"),
      p("pf", "PF"),
      p("sf", "SF"),
    ];
    expect(sortBasketballPlayers(roster).map((x) => x.id)).toEqual([
      "pg",
      "sg",
      "sf",
      "pf",
      "c",
      "bench",
    ]);
  });

  it("breaks ties on jersey number", () => {
    const roster = [p("a", "PG", 12), p("b", "PG", 4), p("c", "PG", 7)];
    expect(sortBasketballPlayers(roster).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });

  it("sorts players with no jersey number last within their position", () => {
    const roster = [p("none", "PG", undefined), p("four", "PG", 4)];
    roster[0].jersey_number = null;
    expect(sortBasketballPlayers(roster).map((x) => x.id)).toEqual(["four", "none"]);
  });

  it("promotes the on-court five above the bench, keeping position order in both blocks", () => {
    const roster = [
      p("benchPG", "PG", 20),
      p("courtC", "C", 5),
      p("benchC", "C", 21),
      p("courtPG", "PG", 1),
      p("courtSF", "SF", 3),
    ];
    const onCourt = ["courtPG", "courtSF", "courtC"];
    expect(sortBasketballPlayers(roster, onCourt).map((x) => x.id)).toEqual([
      "courtPG",
      "courtSF",
      "courtC",
      "benchPG",
      "benchC",
    ]);
  });

  it("accepts a Set as well as an array of on-court ids", () => {
    const roster = [p("a", "C", 5), p("b", "PG", 1)];
    expect(sortBasketballPlayers(roster, new Set(["a"])).map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("never mutates the input array", () => {
    const roster = [p("c", "C"), p("pg", "PG")];
    const snapshot = roster.map((x) => x.id);
    sortBasketballPlayers(roster);
    expect(roster.map((x) => x.id)).toEqual(snapshot);
  });
});

describe("sortRosterForSport", () => {
  it("reorders basketball rosters", () => {
    const roster = [p("c", "C"), p("pg", "PG")];
    expect(sortRosterForSport(roster, "basketball").map((x) => x.id)).toEqual(["pg", "c"]);
  });

  it("leaves football rosters in the caller's order", () => {
    const roster = [p("gk", "GK"), p("st", "ST")];
    expect(sortRosterForSport(roster, "football").map((x) => x.id)).toEqual(["gk", "st"]);
  });
});
