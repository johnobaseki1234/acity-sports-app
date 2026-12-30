import { expect, it } from "vitest";
import { fixtureInput, fixtureInstant } from "./fixtureTime";

it("keeps an unchanged kickoff across a date boundary including seconds", () => {
  const original = "2026-05-01T01:05:32+02:00";
  expect(fixtureInput(original)).toBe("2026-04-30T23:05");
  expect(fixtureInstant("2026-04-30T23:05", original)).toBe(original);
  expect(fixtureInstant("2026-05-01T00:05", original)).toBe("2026-05-01T00:05:00.000Z");
});

it("schedules Ghana midnight in GMT even on a US daylight saving day", () => {
  expect(fixtureInstant("2026-03-08T00:00")).toBe("2026-03-08T00:00:00.000Z");
});
