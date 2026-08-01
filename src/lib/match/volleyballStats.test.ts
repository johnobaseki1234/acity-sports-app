import { describe, it, expect } from "vitest";
import { buildVolleyballStatGroups } from "./teamStats";
import type { MatchEvent, Player } from "@/lib/supabase/types";

const HOME = "home-team";
const AWAY = "away-team";

let seq = 0;
function ev(teamId: string, event_type: string, extra: Partial<MatchEvent> = {}): MatchEvent {
  seq += 1;
  return {
    id: `e${seq}`,
    match_id: "m1",
    event_type,
    team_id: teamId,
    player_id: `p${seq}`,
    assist_player_id: null,
    period: 1,
    match_minute: null,
    details: null,
    created_at: new Date(2026, 0, 1, 0, 0, seq).toISOString(),
    created_by: "",
    sequence: seq,
    ...extra,
  };
}

const roster: Player[] = [];

function groups(events: MatchEvent[], match?: { home_score: number; away_score: number }) {
  return buildVolleyballStatGroups({
    events,
    homeRoster: roster,
    awayRoster: roster,
    homeTeamId: HOME,
    awayTeamId: AWAY,
     
    match: match as any,
  });
}

function row(gs: ReturnType<typeof groups>, label: string) {
  for (const g of gs) {
    const r = g.rows.find((x) => x.label === label);
    if (r) return r;
  }
  throw new Error(`no row labelled ${label}`);
}

describe("buildVolleyballStatGroups", () => {
  it("counts each terminal action against the team that produced it", () => {
    const gs = groups([
      ev(HOME, "kill"),
      ev(HOME, "kill"),
      ev(AWAY, "kill"),
      ev(HOME, "ace"),
      ev(AWAY, "block"),
      ev(AWAY, "dig"),
      ev(HOME, "block_assist"),
    ]);

    expect(row(gs, "Kills").home).toBe(2);
    expect(row(gs, "Kills").away).toBe(1);
    expect(row(gs, "Aces").home).toBe(1);
    expect(row(gs, "Blocks").away).toBe(1);
    expect(row(gs, "Digs").away).toBe(1);
    expect(row(gs, "Block Assists").home).toBe(1);
  });

  it("scores rally-winning points as kills + aces + blocks", () => {
    const gs = groups([ev(HOME, "kill"), ev(HOME, "ace"), ev(HOME, "block"), ev(HOME, "dig")]);
    // The dig kept a rally alive; it never won one.
    expect(row(gs, "Points Won on Attack").home).toBe(3);
  });

  it("never counts a voided event", () => {
    const gs = groups([
      ev(HOME, "kill"),
      ev(HOME, "kill", { voided_at: new Date().toISOString() }),
    ]);
    expect(row(gs, "Kills").home).toBe(1);
  });

  it("computes terminal hitting % from kills and attack errors only", () => {
    // 6 kills, 2 attack errors -> (6-2)/8 = 50%
    const events = [
      ...Array.from({ length: 6 }, () => ev(HOME, "kill")),
      ...Array.from({ length: 2 }, () => ev(HOME, "attack_error")),
    ];
    const gs = groups(events);
    expect(row(gs, "Hitting % (terminal)").home).toBeCloseTo(50);
    expect(row(gs, "Hitting % (terminal)").homeDetail).toBe("6K / 2E");
  });

  it("allows a negative hitting percentage when errors exceed kills", () => {
    const gs = groups([ev(HOME, "kill"), ev(HOME, "attack_error"), ev(HOME, "attack_error")]);
    // (1-2)/3
    expect(row(gs, "Hitting % (terminal)").home).toBeCloseTo(-33.333, 2);
  });

  it("returns null rather than 0 for efficiency with no attempts", () => {
    const gs = groups([ev(HOME, "dig")]);
    expect(row(gs, "Hitting % (terminal)").home).toBeNull();
    expect(row(gs, "Serve % (terminal)").home).toBeNull();
  });

  it("computes serve % from aces against service errors", () => {
    const gs = groups([ev(HOME, "ace"), ev(HOME, "ace"), ev(HOME, "ace"), ev(HOME, "service_error")]);
    expect(row(gs, "Serve % (terminal)").home).toBeCloseTo(75);
  });

  it("pools handling, net, foot and double-contact faults into one error row", () => {
    const gs = groups([
      ev(HOME, "ball_handling_error"),
      ev(HOME, "net_fault"),
      ev(HOME, "foot_fault"),
      ev(HOME, "double_contact"),
    ]);
    expect(row(gs, "Handling / Net / Foot Faults").home).toBe(4);
    expect(row(gs, "Total Errors").home).toBe(4);
  });

  it("sums every error class into Total Errors", () => {
    const gs = groups([
      ev(HOME, "attack_error"),
      ev(HOME, "service_error"),
      ev(HOME, "reception_error"),
      ev(HOME, "net_fault"),
    ]);
    expect(row(gs, "Total Errors").home).toBe(4);
  });

  it("marks error rows as inverted so fewer reads as better", () => {
    const gs = groups([ev(HOME, "attack_error")]);
    expect(row(gs, "Attack Errors").invert).toBe(true);
    expect(row(gs, "Total Errors").invert).toBe(true);
  });

  it("takes sets won from the match row, not the ledger", () => {
    // The score trigger short-circuits for volleyball, so the match row is the
    // only authority for sets — a ledger sum would be meaningless here.
    const gs = groups([ev(HOME, "kill")], { home_score: 3, away_score: 1 });
    expect(row(gs, "Sets Won").home).toBe(3);
    expect(row(gs, "Sets Won").away).toBe(1);
  });

  it("declares untracked metrics as null with an explanation, never zero", () => {
    const gs = groups([ev(HOME, "kill")]);
    const attempts = row(gs, "Total Attempts");
    expect(attempts.home).toBeNull();
    expect(attempts.todo).toBeTruthy();

    const reception = row(gs, "Reception Grade");
    expect(reception.home).toBeNull();
    expect(reception.todo).toBeTruthy();
  });

  it("ignores events belonging to neither side", () => {
    const gs = groups([ev("some-other-team", "kill"), ev(HOME, "kill")]);
    expect(row(gs, "Kills").home).toBe(1);
    expect(row(gs, "Kills").away).toBe(0);
  });
});
