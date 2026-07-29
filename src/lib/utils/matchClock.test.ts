import { describe, expect, it } from "vitest";
import { currentFootballMinute } from "./matchClock";

describe("currentFootballMinute", () => {
  const NOW = new Date("2026-07-29T15:00:00.000Z").getTime();

  it("returns null when the period has no start time (not kicked off)", () => {
    expect(currentFootballMinute({ periodStartedAt: null, currentPeriod: 1, now: NOW })).toBeNull();
  });

  it("reads minute 1 in the first 59 seconds", () => {
    const startedAt = new Date(NOW).toISOString();
    expect(currentFootballMinute({ periodStartedAt: startedAt, currentPeriod: 1, now: NOW })).toBe(1);
    expect(
      currentFootballMinute({ periodStartedAt: startedAt, currentPeriod: 1, now: NOW + 59_000 })
    ).toBe(1);
  });

  it("rolls over to the next minute at the top of the minute", () => {
    const startedAt = new Date(NOW).toISOString();
    expect(
      currentFootballMinute({ periodStartedAt: startedAt, currentPeriod: 1, now: NOW + 60_000 })
    ).toBe(2);
  });

  it("carries the second half forward from 45", () => {
    const startedAt = new Date(NOW).toISOString();
    expect(currentFootballMinute({ periodStartedAt: startedAt, currentPeriod: 2, now: NOW })).toBe(46);
    expect(
      currentFootballMinute({ periodStartedAt: startedAt, currentPeriod: 2, now: NOW + 60_000 })
    ).toBe(47);
  });

  it("respects a non-standard period length", () => {
    const startedAt = new Date(NOW).toISOString();
    expect(
      currentFootballMinute({ periodStartedAt: startedAt, currentPeriod: 2, periodLengthMinutes: 20, now: NOW })
    ).toBe(21);
  });
});
