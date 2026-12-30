import { expect, it } from "vitest";
import { basketballFouls, correctOwnGoals } from "./headerStats";

const match = { home_team_id: "H", away_team_id: "A", home_score: 1, away_score: 0, current_period: 4 };
const goal = { team_id: "H", event_type: "own_goal", period: 1 };

it("credits the opponent only once and ignores voids, unrelated scores and shootouts", () => {
  const corrected = correctOwnGoals(match, [goal]);
  expect(corrected).toMatchObject({ home_score: 0, away_score: 1 });
  expect(correctOwnGoals(corrected, [goal])).toBe(corrected);
  expect(correctOwnGoals(corrected, [{ ...goal, team_id: "A" }])).toEqual(match);
  expect(correctOwnGoals(match, [{ ...goal, voided_at: "void" }])).toBe(match);
  expect(correctOwnGoals(match, [{ ...goal, period: 5 }])).toBe(match);
  expect(correctOwnGoals(match, [goal, { ...goal, event_type: "goal" }])).toBe(match);
});

it("gives the opponent bonus after four, resets by quarter and carries Q4 into OT", () => {
  const foul = { ...goal, event_type: "foul", period: 4 };
  const rows = [foul, foul, foul, { ...foul, event_type: "technical_foul" }, { ...foul, voided_at: "void" }];
  expect(basketballFouls(match, rows)).toEqual({ home: 4, away: 0, homeBonus: false, awayBonus: true });
  expect(basketballFouls(match, rows.slice(0, 3)).awayBonus).toBe(false);
  expect(basketballFouls({ ...match, current_period: 5 }, [...rows, { ...foul, period: 5 }]).home).toBe(5);
  expect(basketballFouls(match, [{ ...foul, period: 3 }]).home).toBe(0);
});
