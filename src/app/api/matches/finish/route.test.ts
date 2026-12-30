import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { expectedResult, canFinish } from "@/lib/scorer/finish";
import type { Match } from "@/lib/supabase/types";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), db: vi.fn(), recap: vi.fn(), card: vi.fn(), advance: vi.fn(),
}));
vi.mock("@/lib/auth/matchAccess", () => ({ authorizeMatchWriter: mocks.auth }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.db }));
vi.mock("@/lib/notifications/sendFinalRecap", () => ({ sendFinalRecap: mocks.recap }));
vi.mock("@/lib/notifications/cacheRecapCard", () => ({ cacheRecapCard: mocks.card }));
vi.mock("@/lib/competitions/seeding", () => ({ runProgression: mocks.advance }));

const match = { id: "m", season_id: "s", home_team_id: "a", away_team_id: "b",
  current_period: 2, home_score: 2, away_score: 1, status: "live",
  season: { sport: { slug: "football", periods: { count: 2 } } } } as unknown as Match;
const request = (expected = expectedResult(match)) => new Request("https://test.invalid", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ matchId: "m", expected }),
});
const marker = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ ok: true });
  for (const fn of [mocks.recap, mocks.card, mocks.advance]) fn.mockResolvedValue({ ok: true });
  marker.mockResolvedValue({ error: null });
  let live = true;
  const q = {
    select: () => q, eq: () => q, is: () => q, update: () => q,
    insert: marker, single: async () => ({ data: match }),
    maybeSingle: async () => {
      if (!live) return { data: null };
      live = false;
      return { data: { id: "m" } };
    },
  };
  mocks.db.mockReturnValue({ from: () => q });
});

describe("finish confirmation", () => {
  it("requires official access before privileged work", async () => {
    mocks.auth.mockResolvedValue({ ok: false, status: 403 });
    expect((await POST(request())).status).toBe(403);
    expect(mocks.auth).toHaveBeenCalledWith("m", undefined, { officialOnly: true });
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("rejects stale scores", async () => {
    expect((await POST(request({ ...expectedResult(match), home: 5 }))).status).toBe(409);
    expect(marker).not.toHaveBeenCalled();
  });
  it("only dispatches once when two devices finish", async () => {
    const responses = await Promise.all([POST(request()), POST(request())]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    for (const fn of [marker, mocks.recap, mocks.card, mocks.advance]) expect(fn).toHaveBeenCalledTimes(1);
  });
  it("reports missing follow-up without losing the confirmed result", async () => {
    mocks.card.mockRejectedValue(new Error("offline"));
    expect(await (await POST(request())).json()).toMatchObject({ finished: true, pending: ["recap card"] });
  });
  it("requires overtime for a tied basketball game and allows a decided overtime", () => {
    const tied = { ...match, current_period: 4, away_score: 2 };
    const overtime = { ...match, current_period: 5 };
    expect(canFinish(tied, "basketball", 4, expectedResult(tied))).toBe(false);
    expect(canFinish(overtime, "basketball", 4, expectedResult(overtime))).toBe(true);
    expect(canFinish(match, "basketball", 4, expectedResult(match))).toBe(false);
  });
});
