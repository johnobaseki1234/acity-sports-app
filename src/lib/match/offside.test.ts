/**
 * Offside is a FEED-ONLY event (phase-bj).
 *
 * These tests pin that contract from both directions: the play-by-play must
 * narrate it, and every downstream number — score, box score, shots, tackles,
 * interceptions, saves, minutes, appearance, match rating — must be identical
 * whether or not the offside was recorded. The "same ledger, plus one offside"
 * comparisons are the point: they fail the moment anything starts counting it.
 */

import { describe, expect, it } from "vitest";
import type { Match, MatchEvent, MatchLineup, Player, Sport } from "@/lib/supabase/types";
import { buildPlayByPlay, formatPlayByPlayLine, isFeedVisible } from "./playByPlay";
import { computeSingleGameStats, EMPTY_GAME_STATS } from "@/lib/utils/singleGameStats";
import { computePlayerInvolvement } from "@/lib/football/involvement";
import { buildFootballPlayerLine } from "@/lib/football/matchRating";

const HOME = "team-home";
const AWAY = "team-away";

/** Mirrors the live football config after phase-bj: offside is configured as a
 *  player event, and is absent from scoring_rules. */
const football = {
  slug: "football",
  periods: { count: 2, name: "half", duration_minutes: 45 },
  scoring_rules: { goal: 1, own_goal: 1, penalty_scored: 1 },
  event_types: [
    { type: "goal", label: "Goal", affects_score: true, requires_player: true, color: "green" },
    { type: "yellow_card", label: "Yellow Card", affects_score: false, requires_player: true, color: "yellow" },
    { type: "substitution", label: "Substitution", affects_score: false, requires_player: true, color: "blue" },
    { type: "save", label: "Save", affects_score: false, requires_player: true, color: "blue" },
    { type: "tackle", label: "Tackle", affects_score: false, requires_player: true, color: "blue" },
    { type: "shot_on_target", label: "Shot On Target", affects_score: false, requires_player: true, color: "blue" },
    { type: "offside", label: "Offside", affects_score: false, requires_player: true, color: "gray" },
  ],
} as unknown as Sport;

const match = {
  id: "m1",
  home_team_id: HOME,
  away_team_id: AWAY,
  home_score: 0,
  away_score: 0,
  status: "live",
} as unknown as Match;

const addo = { id: "p1", name: "David Addo", team_id: HOME } as unknown as Player;

let seq = 0;
const ev = (over: Partial<MatchEvent>): MatchEvent =>
  ({
    id: `e${String(seq++).padStart(3, "0")}`,
    match_id: "m1",
    sequence: seq,
    event_type: "goal",
    team_id: HOME,
    player_id: addo.id,
    assist_player_id: null,
    match_minute: null,
    voided_at: null,
    details: null,
    created_at: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
    ...over,
  }) as unknown as MatchEvent;

const offside = (over: Partial<MatchEvent> = {}) =>
  ev({ event_type: "offside", match_minute: 67, player: addo, ...over } as Partial<MatchEvent>);

describe("offside in the play-by-play feed", () => {
  it("is narrated, unlike the hidden shot/tackle telemetry", () => {
    expect(isFeedVisible("offside")).toBe(true);
    expect(isFeedVisible("tackle")).toBe(false);
    expect(isFeedVisible("shot_on_target")).toBe(false);
  });

  it("reads \"67' Offside — David Addo\"", () => {
    expect(formatPlayByPlayLine(offside(), football)).toBe("67' Offside — David Addo");
  });

  it("appears as its own row in the feed", () => {
    const rows = buildPlayByPlay([offside()], football, match);
    expect(rows).toHaveLength(1);
    expect(rows[0].event.event_type).toBe("offside");
    expect(rows[0].event.player_id).toBe(addo.id);
    expect(rows[0].event.team_id).toBe(HOME);
    expect(rows[0].event.match_minute).toBe(67);
  });

  it("adds exactly one row to a feed and shifts no running score", () => {
    const goal = ev({ event_type: "goal", match_minute: 20 });
    const card = ev({ event_type: "yellow_card", match_minute: 80, team_id: AWAY });

    const without = buildPlayByPlay([goal, card], football, match);
    const withOffside = buildPlayByPlay([goal, offside(), card], football, match);

    expect(withOffside).toHaveLength(without.length + 1);
    // Running score against every pre-existing row is byte-identical.
    expect(withOffside.filter((r) => r.event.event_type !== "offside").map((r) => r.runningScore))
      .toEqual(without.map((r) => r.runningScore));
    // The offside row itself carries the score as it stood — it never moved it.
    const row = withOffside.find((r) => r.event.event_type === "offside")!;
    expect(row.runningScore).toEqual({ home: 1, away: 0 });
  });

  it("disappears from the feed when voided (Undo / soft-void)", () => {
    const rows = buildPlayByPlay([offside({ voided_at: new Date().toISOString() })], football, match);
    expect(rows).toHaveLength(0);
  });
});

describe("offside does not touch match statistics", () => {
  it("produces a completely empty stat line on its own", () => {
    expect(computeSingleGameStats(addo.id, [offside()], football)).toEqual(EMPTY_GAME_STATS);
  });

  it("leaves an existing stat line byte-identical", () => {
    const ledger = [
      ev({ event_type: "goal", match_minute: 20 }),
      ev({ event_type: "shot_on_target", match_minute: 34 }),
      ev({ event_type: "tackle", match_minute: 41 }),
      ev({ event_type: "save", match_minute: 55 }),
    ];
    const before = computeSingleGameStats(addo.id, ledger, football);
    const after = computeSingleGameStats(addo.id, [...ledger, offside()], football);

    expect(after).toEqual(before);
    // Named explicitly: these are the totals the requirement calls out.
    expect(after.score).toBe(1);
    expect(after.shots).toBe(2);
    expect(after.shotsOnTarget).toBe(2);
    expect(after.tackles).toBe(1);
    expect(after.interceptions).toBe(0);
    expect(after.saves).toBe(1);
    expect(after.fouls).toBe(0);
  });

  it("is never counted as a foul or a card", () => {
    const s = computeSingleGameStats(addo.id, [offside(), offside(), offside()], football);
    expect(s.fouls).toBe(0);
    expect(s.yellowCards).toBe(0);
    expect(s.redCards).toBe(0);
  });
});

describe("offside does not affect minutes or match rating", () => {
  const lineups = [
    { player_id: addo.id, team_id: HOME, is_starter: true, submitted_at: "2026-07-29T10:00:00Z", slot_id: "ST" },
  ] as unknown as MatchLineup[];

  it("changes neither minutes played nor the appearance flag", () => {
    const base = [ev({ event_type: "goal", match_minute: 20 })];
    const involvement = (events: MatchEvent[]) =>
      computePlayerInvolvement({
        playerId: addo.id,
        isStarter: true,
        events,
        matchLengthMinutes: 90,
        lineupKnown: true,
      });

    expect(involvement([...base, offside()])).toEqual(involvement(base));
    expect(involvement([...base, offside()]).minutesPlayed).toBe(90);
    expect(involvement([...base, offside()]).isAppearance).toBe(true);
  });

  it("changes neither the rating nor its contribution breakdown", () => {
    const base = [
      ev({ event_type: "goal", match_minute: 20 }),
      ev({ event_type: "tackle", match_minute: 41 }),
    ];
    const line = (events: MatchEvent[]) =>
      buildFootballPlayerLine({ player: addo, events, lineups, sport: football, match });

    const before = line(base);
    const after = line([...base, offside(), offside()]);

    expect(after.rating.rating).toBe(before.rating.rating);
    expect(after.rating.contributions).toEqual(before.rating.contributions);
    expect(after.stats).toEqual(before.stats);
    // Sanity: the fixture actually produces a rating, so an unchanged value
    // isn't just null === null.
    expect(before.rating.rating).not.toBeNull();
  });
});
