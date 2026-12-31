import { expect, it } from "vitest";
import { missingForTab, readMatch } from "./readMatch";

it("distinguishes a missing match from a failed lookup", async () => {
  expect(await readMatch(Promise.resolve({ data: null, error: null }))).toEqual({ available: true, data: null });
  expect(await readMatch(Promise.resolve({ data: null, error: true }))).toEqual({ available: false, data: null });
});

it("preserves a successful empty response", async () => {
  expect(await readMatch(Promise.resolve({ data: [], error: null }))).toEqual({ available: true, data: [] });
});

it("does not pass through rejected requests or partial rows with an error", async () => {
  expect((await readMatch(Promise.reject(new Error("offline")))).available).toBe(false);
  expect((await readMatch(Promise.resolve({ data: [1], error: true }))).data).toBeNull();
});

it("keeps the feed available during roster or lineup failures", () => {
  expect(missingForTab("feed", ["roster", "lineups"])).toBe(false);
  expect(missingForTab("feed", ["events"])).toBe(true);
});

it("keeps submitted lineups available without events", () => {
  expect(missingForTab("lineups", ["events"])).toBe(false);
  expect(missingForTab("lineups", ["lineups"])).toBe(true);
});

it.each(["box", "center"])("withholds incomplete %s stats but tolerates missing photos", tab => {
  expect(missingForTab(tab, ["events"])).toBe(true);
  expect(missingForTab(tab, ["roster"])).toBe(true);
  expect(missingForTab(tab, ["photos"])).toBe(false);
});
