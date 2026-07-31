import { describe, expect, it } from "vitest";
import type { MatchEvent, Player } from "@/lib/supabase/types";
import { buildKeyIncidents, wentToExtraTime } from "./keyIncidents";

const HOME = "team-home";
const AWAY = "team-away";

const roster = [
  { id: "p1", name: "Darius Kane", team_id: HOME, jersey_number: 9 },
  { id: "p2", name: "Bob Mensah", team_id: HOME, jersey_number: 8 },
  { id: "p3", name: "CJ", team_id: AWAY, jersey_number: 4 },
] as unknown as Player[];

let seq = 0;
const ev = (over: Partial<MatchEvent>): MatchEvent =>
  ({
    id: `e${String(seq++).padStart(3, "0")}`,
    match_id: "m1",
    sequence: seq,
    event_type: "goal",
    team_id: HOME,
    player_id: "p1",
    player: roster[0],
    assist_player_id: null,
    period: 1,
    match_minute: 12,
    voided_at: null,
    details: null,
    created_at: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
    ...over,
  }) as unknown as MatchEvent;

const build = (events: MatchEvent[]) =>
  buildKeyIncidents({ events, roster, homeTeamId: HOME, awayTeamId: AWAY });

describe("key incident selection", () => {
  it("keeps only match-changing moments", () => {
    const incidents = build([
      ev({ event_type: "goal" }),
      ev({ event_type: "shot_on_target" }),
      ev({ event_type: "tackle" }),
      ev({ event_type: "corner", player_id: null, player: undefined }),
      ev({ event_type: "clearance" }),
      ev({ event_type: "yellow_card" }),
    ]);
    expect(incidents.map((i) => i.kind)).toEqual(["goal", "yellow_card"]);
  });

  it("returns nothing for a goalless, incident-free match", () => {
    expect(build([ev({ event_type: "shot_missed" }), ev({ event_type: "save" })])).toEqual([]);
  });

  it("ignores voided rows so an undone goal leaves the ticker", () => {
    expect(build([ev({ event_type: "goal", voided_at: "2026-07-31T00:00:00Z" })])).toEqual([]);
  });

  it("drops key events with no player — an unattributed card tells a fan nothing", () => {
    expect(build([ev({ event_type: "red_card", player_id: null, player: undefined })])).toEqual([]);
  });

  it("orders incidents chronologically", () => {
    const incidents = build([
      ev({ event_type: "red_card", match_minute: 78, period: 2 }),
      ev({ event_type: "goal", match_minute: 12, period: 1 }),
      ev({ event_type: "yellow_card", match_minute: 60, period: 2 }),
    ]);
    expect(incidents.map((i) => i.minute)).toEqual(["12'", "60'", "78'"]);
  });
});

describe("incident detail", () => {
  it("resolves the assist provider from the roster, not the event join", () => {
    // match_events joins `player` but never `assist_player` — only the id is
    // present, so the name has to come from the roster.
    const [goal] = build([ev({ event_type: "goal", assist_player_id: "p2" })]);
    expect(goal.secondaryName).toBe("Bob Mensah");
    expect(goal.secondaryLabel).toBe("assist");
  });

  it("leaves the assist blank when the id is unknown", () => {
    const [goal] = build([ev({ event_type: "goal", assist_player_id: "ghost" })]);
    expect(goal.secondaryName).toBeUndefined();
  });

  it("reads the substituted player out of the event details", () => {
    const [sub] = build([
      ev({ event_type: "substitution", details: { player_out_id: "p2", player_out_name: "Bob Mensah" } }),
    ]);
    expect(sub.secondaryName).toBe("Bob Mensah");
    expect(sub.secondaryLabel).toBe("off");
  });

  it("credits an own goal to the side that benefits", () => {
    // Logged against HOME (their player put it in their own net) but the
    // scoreboard — and therefore the ticker — credits AWAY.
    const [og] = build([ev({ event_type: "own_goal", team_id: HOME })]);
    expect(og.kind).toBe("own_goal");
    expect(og.side).toBe("away");
  });

  it("keeps a normal goal on its own side", () => {
    expect(build([ev({ event_type: "goal", team_id: AWAY, player: roster[2] })])[0].side).toBe("away");
  });

  it("normalises the legacy penalty_missed spelling", () => {
    expect(build([ev({ event_type: "penalty_missed" })])[0].kind).toBe("penalty_miss");
  });
});

describe("minute formatting", () => {
  it("renders stoppage time as 45+2 in the first half", () => {
    expect(build([ev({ event_type: "goal", period: 1, match_minute: 47 })])[0].minute).toBe("45+2'");
  });

  it("renders stoppage time as 90+4 in the second half", () => {
    expect(build([ev({ event_type: "goal", period: 2, match_minute: 94 })])[0].minute).toBe("90+4'");
  });

  it("leaves a normal minute alone", () => {
    expect(build([ev({ event_type: "goal", period: 2, match_minute: 67 })])[0].minute).toBe("67'");
  });

  it("renders an empty minute rather than a misleading 0", () => {
    expect(build([ev({ event_type: "goal", match_minute: null })])[0].minute).toBe("");
  });
});

describe("phases", () => {
  it("excludes shootout kicks — they get their own graphic", () => {
    const incidents = build([
      ev({ event_type: "goal", period: 1 }),
      ev({ event_type: "penalty_scored", period: 5 }),
      ev({ event_type: "penalty_miss", period: 5 }),
    ]);
    expect(incidents).toHaveLength(1);
    expect(incidents[0].kind).toBe("goal");
  });

  it("keeps extra-time incidents in the ticker", () => {
    expect(build([ev({ event_type: "goal", period: 3, match_minute: 98 })])).toHaveLength(1);
  });

  it("detects extra time, ignoring the shootout period", () => {
    expect(wentToExtraTime([ev({ event_type: "goal", period: 2 })])).toBe(false);
    expect(wentToExtraTime([ev({ event_type: "goal", period: 3 })])).toBe(true);
    expect(wentToExtraTime([ev({ event_type: "penalty_scored", period: 5 })])).toBe(false);
  });
});
