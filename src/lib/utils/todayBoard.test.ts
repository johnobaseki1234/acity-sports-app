import { afterEach, expect, it, vi } from "vitest";
import { getTodayBoard } from "./todayBoard";

const empty = { data: [] };
const failed = { data: null, error: true };
const game = { data: [{ id: "demo" }] };

function board(live: unknown, today: unknown) {
  const gte = vi.fn().mockReturnThis();
  const lt = vi.fn().mockReturnThis();
  const order = vi.fn().mockReturnValueOnce(live).mockReturnValueOnce(today);
  const client = { from: () => ({
    select() { return this; }, in() { return this; }, gte, lt, order,
  }) } as unknown as Parameters<typeof getTodayBoard>[0];
  return { result: getTodayBoard(client), gte, lt };
}

afterEach(() => { vi.useRealTimers(); });

it("keeps the full Ghana match day across a year boundary", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-01T07:59:59+08:00"));
  const { result, gte, lt } = board(empty, empty);
  expect(await result).toMatchObject({ unavailable: null, matches: [] });
  expect(gte).toHaveBeenCalledWith("scheduled_at", "2026-12-31T00:00:00.000Z");
  expect(lt).toHaveBeenCalledWith("scheduled_at", "2027-01-01T00:00:00.000Z");
});

it("keeps live games when the fixture request rejects", async () => {
  expect(await board(game, Promise.reject(new Error("offline"))).result)
    .toMatchObject({ unavailable: "today", liveCount: 1, matches: game.data });
});

it("keeps scheduled matches when live scores fail", async () => {
  expect(await board(failed, game).result)
    .toMatchObject({ unavailable: "live", todayCount: 1, matches: game.data });
});

it("distinguishes unavailable reads from an empty day", async () => {
  expect((await board(failed, failed).result).unavailable).toBe("both");
  expect((await board(empty, failed).result).unavailable).toBe("today");
  expect((await board(failed, empty).result).unavailable).toBe("live");
});

it("counts a fixture that went live between requests only once", async () => {
  expect(await board(game, game).result)
    .toEqual({ unavailable: null, liveCount: 1, todayCount: 0, matches: game.data });
});
