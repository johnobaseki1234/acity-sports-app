import { describe, expect, it } from "vitest";
import type { Match, MatchEvent, Sport } from "@/lib/supabase/types";
import { boxScoreMinutes, clockPatch, formatTime, periodLimit, playingTime } from "./playingTime";
import { gameCount, minutesPerGame } from "./appearances";
import { calculatePPG } from "@/lib/stats/basketball";

const match = {
  home_team_id: "home", away_team_id: "away", status: "live",
  clock_running: true, current_period: 1, period_start_time: new Date(0).toISOString(),
} as Match;
const home = ["a","b","c","d","e"];
const away = ["f","g","h","i","j"];

function event(sequence: number, event_type: string, details: Record<string, unknown>, player_id?: string, period = 1) {
  return { id: String(sequence), sequence, team_id: "home", event_type, details, player_id, period } as MatchEvent;
}
const tip = event(1, "quarter_start", { home_five: home, away_five: away, tip_ms: 0, limit_ms: 600000 });
const sub = event(2, "substitution", { played_ms: 120000, player_out_id: "a" }, "k");
const back = event(3, "substitution", { played_ms: 180000, player_out_id: "k" }, "a");

describe("basketball playing time", () => {
  it("distinguishes sub-minute appearances from zero, DNP and unknown time", () => {
    expect(boxScoreMinutes(undefined, true)).toBe("—");
    expect(boxScoreMinutes(0, false)).toBe("0");
    expect(boxScoreMinutes(0, true)).toBe("DNP");
    expect(boxScoreMinutes(1, false)).toBe("~1");
    expect(boxScoreMinutes(58000, true)).toBe("~1");
    expect(boxScoreMinutes(60000, false)).toBe("1");
    expect(boxScoreMinutes(119999, true)).toBe("1");
    expect(boxScoreMinutes(120000, false)).toBe("2");
  });

  it("credits all five, stops on the bench and resumes on return, including replay", () => {
    const time = playingTime(match, [back,sub,tip,sub], 240000)!;
    expect(formatTime(time.totals.get("a")!)).toBe("03:00");
    expect(time.totals.get("k")).toBe(60000);
    expect(time.totals.get("f")).toBe(240000);
    expect([...time.totals.values()].reduce((a,b) => a+b)).toBe(10*240000);
    expect(time.court.home).toContain("a");
    expect(playingTime(match, [tip,sub,{ ...back, voided_at: "void" }], 240000)?.court.home).toContain("k");
  });

  it("freezes through stoppages, quarter breaks and full time", () => {
    const paused = { ...match, ...clockPatch(playingTime(match,[tip],120000)!.clock, false,120000) };
    const stopped = playingTime(paused,[tip,sub],220000)!;
    expect(stopped.totals.get("k")).toBe(0);
    const resumed = { ...paused, ...clockPatch(stopped.clock,true,220000) };
    const one = playingTime(resumed,[tip,sub],240000)!;
    expect(one.totals.get("k")).toBe(20000);
    const closed = { ...resumed, ...clockPatch(one.clock,false,240000) };
    expect(playingTime({ ...closed,status: "halftime" },[tip,sub],900000)?.totals.get("k")).toBe(20000);
    const second = { ...match,current_period: 2, period_start_time: new Date(900000).toISOString() };
    const rows = [tip,sub,event(4,"quarter_end",{played_ms:140000}),event(5,"quarter_start",{tip_ms:900000,limit_ms:600000},undefined,2)];
    const time = playingTime(second,rows,920000)!;
    const final = playingTime({ ...second,...clockPatch(time.clock,false,920000),status:"finished" },rows,999999)!;
    expect(final.totals.get("k")).toBe(40000);
    expect(final.totals.get("a")).toBe(120000);
  });

  it("stops on ejection and caps quarters and overtime", () => {
    const time = playingTime(match,[tip,event(2,"technical_foul",{played_ms:1000},"a"),
      event(3,"technical_foul",{played_ms:2000},"a")],999999)!;
    expect(time.totals.get("a")).toBe(2000);
    expect(time.totals.get("b")).toBe(600000);
    expect(periodLimit({periods:{duration_minutes:12,count:4}} as Sport,5)).toBe(300000);
    expect(playingTime(match,[],10000)).toBeNull();
  });

  it("keeps 30 PPG for DNP and counts a scoreless appearance as a second game", () => {
    const game = {match, totals:playingTime(match,[tip,sub],120000)!.totals, eventPlayers:new Set(["k"])};
    expect(calculatePPG(30,gameCount("bench",1,[game]))).toBe(30);
    expect(calculatePPG(30,gameCount("k",2,[game]))).toBe(30);
    expect(calculatePPG(30,gameCount("b",1,[game]))).toBe(15);
    expect(minutesPerGame("b",[game])).toBe(2);
    expect(minutesPerGame("k",[game])).toBeNull();
    expect(gameCount("b",2,[{...game,eventPlayers:new Set(["b"])}])).toBe(2);
  });
});
