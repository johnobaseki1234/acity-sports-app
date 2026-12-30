import { describe, it, expect } from "vitest";
import type { Match, MatchEvent, Sport } from "@/lib/supabase/types";
import { buildPlayByPlay } from "./playByPlay";
import { foulDescription } from "./teamFouls";

const sport = { slug: "football", event_types: [] } as unknown as Sport;
const match = { home_team_id: "home", away_team_id: "away" } as Match;
const shot: MatchEvent = {
  id: "1", match_id: "demo", period: 1, team_id: "home", event_type: "shot_on_target",
  details: { shot_pair_id: "a" }, player_id: null, assist_player_id: null, match_minute: 21,
  created_by: "demo", created_at: "2026-01-01T12:21:00Z",
};
const save = { ...shot, team_id: "away", event_type: "save", id: "2" };
const feed = (...rows: MatchEvent[]) => buildPlayByPlay(rows, sport, match);

describe("Match day", () => {
  it("links the same attempt once regardless of arrival order", () => {
    const rows = feed(save, shot);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ event: save, shot, runningScore: { home: 0, away: 0 } });
  });

  it("does not infer links by time, team or period alone", () => {
    for (const other of [{ ...save, details: null }, { ...save, period: 2 }, { ...save, team_id: "home" }]) {
      expect(feed(shot, other).every(row => !row.shot)).toBe(true);
    }
  });

  it("retains the surviving action on undo and re-pairs after restore", () => {
    expect(feed(shot, { ...save, voided_at: "void" }).map(r => r.event.id)).toEqual(["1"]);
    expect(feed({ ...shot, voided_at: "void" }, save)[0].shot).toBeUndefined();
    expect(feed(shot, { ...save, voided_at: null })[0].shot).toEqual(shot);
  });

  it("only displays supported foul fields", () => {
    const details = { foul_reason: "Push", foul_area: "Middle third", extra: "hidden" };
    expect(foulDescription({ event_type: "foul", details })).toBe("Push · Middle third");
    expect(foulDescription({ event_type: "foul", details: null })).toBe("");
    expect(foulDescription({ event_type: "foul", details: { foul_reason: "unknown" } })).toBe("");
  });
});
