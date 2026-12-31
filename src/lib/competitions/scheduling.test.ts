import { expect, it, vi } from "vitest";
import { checkAdmin } from "@/lib/auth/adminGuard";
import { generateLeagueFixtures, drawGroupStage } from "@/app/admin/competitions/actions";
import { startNextSeason } from "@/app/admin/seasons/actions";
import { planBracket } from "@/lib/tournaments/bracket";

vi.mock("@/lib/auth/adminGuard", () => ({ checkAdmin: vi.fn(), auditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/competitions/seeding", () => ({ rankedTeamIds: vi.fn() }));

const input = { seasonId: "demo", startDate: "2027-01-02" };

function rehearsal(status?: string, incomplete = false, sport = "football") {
  const teams = Array.from({ length: 7 }, (_, i) => ({
    team: { id: String(i), name: "Team " + i, is_active: true },
    team_id: String(i),
  }));
  const matches = status ? [{ id: "game", status, stage: "league" }] : [];
  const insert = vi.fn();
  const update = vi.fn();
  const upsert = vi.fn();
  const remove = vi.fn();
  const supabase = {
    from(table: string) {
      const data = table === "matches" ? matches : teams;
      return {
        data, count: data.length + Number(incomplete && table === "matches"),
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        single() { return { data: { id: "demo", sport: { slug: sport } } }; },
        insert(rows: unknown) { insert(rows); return this; },
        update(rows: unknown) { update(rows); return this; },
        upsert(rows: unknown) { upsert(rows); return this; },
        delete() { remove(); return this; },
      };
    },
  };
  vi.mocked(checkAdmin).mockResolvedValue({ ok: true, ctx: { userId: "demo", supabase } } as unknown as Awaited<ReturnType<typeof checkAdmin>>);
  return { insert, update, upsert, remove };
}

it.each(["live", "halftime", "postponed", "cancelled"])("protects %s league fixtures", async status => {
  const writes = rehearsal(status);
  expect((await generateLeagueFixtures(input)).ok).toBe(false);
  for (const write of Object.values(writes)) expect(write).not.toHaveBeenCalled();
});

it("stops both draws before changes when fixtures are incomplete", async () => {
  const writes = rehearsal(undefined, true);
  expect((await generateLeagueFixtures(input)).ok).toBe(false);
  expect((await drawGroupStage(input)).ok).toBe(false);
  for (const write of Object.values(writes)) expect(write).not.toHaveBeenCalled();
});

it.each(["football", "basketball"])("schedules both legs at 16:00 Ghana time for %s", async sport => {
  const { insert } = rehearsal(undefined, false, sport);
  expect((await generateLeagueFixtures(input)).ok).toBe(true);
  const games = insert.mock.calls[0][0] as { scheduled_at: string; home_team_id: string; away_team_id: string }[];
  expect(games).toHaveLength(42);
  expect(new Set(games.map(g => g.home_team_id + "-" + g.away_team_id)).size).toBe(42);
  expect(games.every(g => g.scheduled_at.endsWith("T16:00:00.000Z"))).toBe(true);
});

it("draws seven teams into two groups with nine games", async () => {
  const { insert } = rehearsal();
  expect((await drawGroupStage(input)).ok).toBe(true);
  expect(insert.mock.calls[0][0]).toHaveLength(9);
});

it.each([4, 8, 16] as const)("advances a bye and rejects duplicate seeds in a %i-team bracket", size => {
  const ids = Array.from({ length: size - 1 }, (_, i) => String(i));
  const nodes = planBracket(size, ids);
  expect(nodes.filter(node => node.isBye)).toHaveLength(1);
  expect(nodes.some(node => node.round === 2 && node.teamAId === ids[0])).toBe(true);
  expect(() => planBracket(size, [...ids, ids[0]])).toThrow();
});

it("rejects reversed dates and carries registrations into an eight-a-side season", async () => {
  const { insert, upsert } = rehearsal();
  expect((await startNextSeason({ ...input, name: "Next", endDate: "2026-12-31" })).ok).toBe(false);
  expect(insert).not.toHaveBeenCalled();
  expect((await startNextSeason({ ...input, name: "Next", endDate: "2027-06-01" })).ok).toBe(true);
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ squad_size: 8 }));
  expect(upsert.mock.calls[0][0]).toHaveLength(7);
});
