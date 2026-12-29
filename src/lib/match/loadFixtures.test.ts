import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadFixtures } from "./loadFixtures";

function fixturesClient(failAt?: number) {
  const requests: URLSearchParams[] = [];
  const client = createClient("https://fixtures.invalid", "test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async input => {
        const params = new URL(String(input)).searchParams;
        requests.push(params);
        const start = Number(params.get("offset"));
        if (start === failAt) return Response.json({ message: "Unavailable" }, { status: 400 });
        const size = Math.min(Number(params.get("limit")), 1001 - start);
        return Response.json(Array.from({ length: size }, (_, index) => ({
          id: String(start + index), scheduled_at: "2026-01-02T10:00:00Z",
        })));
      },
    },
  });
  return { client, requests };
}

describe("fixture calendar", () => {
  it("reads all pages with a stable tiebreaker and filters by active seasons", async () => {
    const { client, requests } = fixturesClient();
    const matches = await loadFixtures(client, ["league", "cup", "league"]);
    expect(matches).toHaveLength(1001);
    expect(matches.at(-1)?.id).toBe("1000");
    expect(requests.map(p => p.get("offset"))).toEqual(["0", "500", "1000"]);
    for (const p of requests) {
      expect(p.get("season_id")).toBe("in.(league,cup)");
      expect(p.get("order")).toBe("scheduled_at.asc.nullslast,id.asc");
    }
  });

  it("rejects a partial season when a later page fails", async () => {
    const { client, requests } = fixturesClient(500);
    await expect(loadFixtures(client, ["league"], false)).rejects.toThrow("Could not load all results");
    expect(requests[0].get("order")).toBe("scheduled_at.desc.nullslast,id.asc");
  });

  it("does not read historical matches when there are no active seasons", async () => {
    const { client, requests } = fixturesClient();
    expect(await loadFixtures(client, [])).toEqual([]);
    expect(requests).toHaveLength(0);
  });
});
