import { describe, expect, it } from "vitest";
import { computePlayerInvolvement, type InvolvementEvent } from "./involvement";

const LENGTH = 90;

const sub = (onId: string, offId: string, minute: number | null): InvolvementEvent => ({
  event_type: "substitution",
  player_id: onId,
  match_minute: minute,
  details: { player_out_id: offId },
});

const run = (playerId: string, isStarter: boolean, events: InvolvementEvent[]) =>
  computePlayerInvolvement({ playerId, isStarter, events, matchLengthMinutes: LENGTH });

describe("appearances", () => {
  it("credits a starter who logged no events at all", () => {
    const r = run("p1", true, []);
    expect(r.isAppearance).toBe(true);
    expect(r.minutesPlayed).toBe(90);
  });

  it("credits a substitute who came on", () => {
    const r = run("sub1", false, [sub("sub1", "p1", 70)]);
    expect(r.isAppearance).toBe(true);
    expect(r.wasSubbedOn).toBe(true);
    expect(r.minutesPlayed).toBe(20);
  });

  it("gives an unused substitute no appearance and no minutes", () => {
    const r = run("bench1", false, [sub("sub1", "p1", 70)]);
    expect(r.isAppearance).toBe(false);
    expect(r.minutesPlayed).toBe(0);
  });

  it("still counts a starter who was substituted off", () => {
    const r = run("p1", true, [sub("sub1", "p1", 60)]);
    expect(r.isAppearance).toBe(true);
    expect(r.wasSubbedOff).toBe(true);
    expect(r.minutesPlayed).toBe(60);
  });

  // Football substitutions are one-way: a withdrawn player cannot return, so a
  // later row naming them as coming on must not restart their clock.
  it("does not let a substituted-off player re-enter", () => {
    const r = run("p1", true, [sub("sub1", "p1", 60), sub("p1", "sub2", 70)]);
    expect(r.isAppearance).toBe(true);
    expect(r.wasSubbedOff).toBe(true);
    expect(r.minutesPlayed).toBe(60); // stops at the withdrawal, ignores re-entry
  });

  it("does not let a sent-off player re-enter", () => {
    const r = run("p1", true, [
      { event_type: "red_card", player_id: "p1", match_minute: 30 },
      sub("p1", "sub2", 55),
    ]);
    expect(r.wasSentOff).toBe(true);
    expect(r.minutesPlayed).toBe(30);
  });

  it("restores the original minutes when the substitution is voided (undo)", () => {
    const r = run("p1", true, [
      { ...sub("sub1", "p1", 60), voided_at: "2026-01-01T00:00:00Z" },
      sub("p1", "sub2", 70),
    ]);
    // With the withdrawal undone the player never left, so the re-entry row is
    // a no-op and they are credited the full match.
    expect(r.minutesPlayed).toBe(90);
  });

  it("ignores voided substitutions", () => {
    const r = run("p1", true, [{ ...sub("sub1", "p1", 60), voided_at: "2026-01-01T00:00:00Z" }]);
    expect(r.minutesPlayed).toBe(90);
    expect(r.wasSubbedOff).toBe(false);
  });
});

describe("no lineup submitted", () => {
  const noLineup = (playerId: string, events: InvolvementEvent[]) =>
    computePlayerInvolvement({
      playerId,
      isStarter: false,
      events,
      matchLengthMinutes: LENGTH,
      lineupKnown: false,
    });

  it("credits a player the ledger recorded, flagged as estimated", () => {
    const r = noLineup("p1", [{ event_type: "goal", player_id: "p1", match_minute: 20 }]);
    expect(r.isAppearance).toBe(true);
    expect(r.minutesPlayed).toBe(90);
    expect(r.minutesEstimated).toBe(true);
  });

  it("credits a player who only provided an assist", () => {
    const r = noLineup("p2", [
      { event_type: "goal", player_id: "p1", assist_player_id: "p2", match_minute: 20 },
    ]);
    expect(r.isAppearance).toBe(true);
    expect(r.minutesPlayed).toBe(90);
  });

  it("gives nothing to a player the ledger never mentions", () => {
    const r = noLineup("p9", [{ event_type: "goal", player_id: "p1", match_minute: 20 }]);
    expect(r.isAppearance).toBe(false);
    expect(r.minutesEstimated).toBe(false);
  });

  it("still shortens minutes for someone substituted off", () => {
    const r = noLineup("p1", [sub("sub1", "p1", 55)]);
    expect(r.isAppearance).toBe(true);
    expect(r.minutesPlayed).toBe(55);
  });

  it("does not flag estimates when a lineup exists", () => {
    expect(run("p1", true, []).minutesEstimated).toBe(false);
  });
});

describe("minutes", () => {
  it("truncates minutes at a red card", () => {
    const r = run("p1", true, [
      { event_type: "red_card", player_id: "p1", match_minute: 30 },
    ]);
    expect(r.wasSentOff).toBe(true);
    expect(r.minutesPlayed).toBe(30);
  });

  it("falls back to the match midpoint when a sub carries no minute", () => {
    const r = run("sub1", false, [sub("sub1", "p1", null)]);
    expect(r.minutesPlayed).toBe(45);
  });

  it("never exceeds the match length", () => {
    const r = run("p1", true, [
      { event_type: "red_card", player_id: "p1", match_minute: 200 },
    ]);
    expect(r.minutesPlayed).toBe(90);
  });

  it("does not credit minutes to a red-carded player who never played", () => {
    const r = run("bench1", false, [
      { event_type: "red_card", player_id: "bench1", match_minute: 30 },
    ]);
    expect(r.isAppearance).toBe(false);
    expect(r.minutesPlayed).toBe(0);
  });
});
