import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { checkSquad, loadReadiness } from "./readiness";
import { GroupStagePanel } from "@/components/admin/GroupStagePanel";
import { SeasonReadiness } from "@/components/admin/SeasonReadiness";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/app/admin/competitions/actions", () => ({ drawGroupStage: vi.fn() }));
afterEach(cleanup);

const member = { team_id: "0", position: "CM", secondary_position: null, is_active: true };
const pool = Array.from({ length: 10 }, (_, i) => ({
  team: { id: String(i), name: "Team " + i, short_name: "T" + i, is_active: i < 6 },
  group_label: null,
}));
function demo(rows = pool, count = rows.length, fail = false) {
  return { from: () => ({
    select() { return this; },
    eq() { return Object.assign(this, { data: rows, count }); },
    in() { return this; },
    order() { return this; },
    range(start: number) {
      return { data: Array(start ? 1 : 500).fill(member), count: 501, error: fail };
    },
  }) } as unknown as Parameters<typeof loadReadiness>[0];
}

it("counts a secondary keeper within eight and flags missing primary positions", () => {
  expect(checkSquad("football", [...Array(7).fill(member), { ...member, position: " ", secondary_position: "gk" }]))
    .toEqual({ count: 8, issues: ["1 missing primary position"] });
});

it("excludes retired players, alumni, hidden players and free agents", () => {
  const team = [...Array(4).fill(member), { ...member, status: "retired" }, { ...member, status: "alumni" },
    { ...member, is_free_agent: true }, { ...member, is_active: false }];
  expect(checkSquad("basketball", team)).toEqual({ count: 4, issues: ["Needs 1 more"] });
  expect(checkSquad("basketball", [...team, member]).issues).toEqual([]);
  expect(checkSquad("football", team).issues).toContain("No keeper listed");
});

it("uses active registrations before the first draw and reads all roster pages", async () => {
  const report = await loadReadiness(demo(), "demo", "football");
  expect(report?.teams).toHaveLength(6);
  expect(report?.squads?.[0].count).toBe(501);
  render(<GroupStagePanel seasonId="demo" poolSize={report!.teams.length} groups={[]} locked={false} />);
  expect(screen.getByText("6 games total")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "3" } });
  expect(screen.getByText("3 games total")).toBeInTheDocument();
});

it("includes an odd team in the round-robin preview", () => {
  render(<GroupStagePanel seasonId="demo" poolSize={7} groups={[]} locked={false} />);
  expect(screen.getByText("4 / 3")).toBeInTheDocument();
  expect(screen.getByText("9 games total")).toBeInTheDocument();
});

it("does not present incomplete or duplicate registrations as a valid pool", async () => {
  expect(await loadReadiness(demo(pool, 11), "demo", "football")).toBeNull();
  expect(await loadReadiness(demo([pool[0], pool[0]]), "demo", "football")).toBeNull();
});

it("distinguishes unavailable player data from an empty squad", async () => {
  const report = await loadReadiness(demo(pool, 10, true), "demo", "basketball");
  render(<SeasonReadiness report={report} football={false} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Player counts unavailable");
  expect(screen.queryByText("0 active")).toBeNull();
});
