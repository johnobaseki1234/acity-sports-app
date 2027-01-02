import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Match, Player } from "@/lib/supabase/types";
import { useStartingLineups } from "./useStartingLineups";

it.each([true, false])("keeps scorer picks through retry and ignores late failures (basketball=%s)", async basketball => {
  const match = { id: "demo", season_id: "demo", status: "scheduled", home_team_id: "h", away_team_id: "a" } as Match;
  const players = (team: string) => Array.from({ length: basketball ? 5 : 8 }, (_,i) =>
    ({ team_id: team, id: team + i } as Player));
  const home = players("h"), away = players("a");
  let offline = true;
  let delay = false;
  let release: () => void = () => {};
  const db = {
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel() {},
    from() {
      return {
        select() { return this; }, eq() { return this; }, not() { return this; },
        order() { return { data: [] }; },
        is() {
          const result = offline ? { data: null, error: true } : { data: [] };
          if (delay) return new Promise(resolve => { release = () => resolve(result); });
          return result;
        },
      };
    },
  } as unknown as SupabaseClient;
  const { result } = renderHook(() => useStartingLineups(db, match, basketball, home, away));
  await waitFor(() => expect(result.current.failed).toBe(true));
  const picks = { home: home.map(p => p.id), away: away.map(p => p.id) };
  act(() => result.current.setPicks(picks));
  expect(result.current.ready).toBe(false);
  delay = true;
  let late!: ReturnType<typeof result.current.reload>;
  act(() => { late = result.current.reload(); });
  delay = offline = false;
  await act(async () => { await result.current.reload(); });
  await act(async () => { release(); await late; });
  expect(result.current.starters).toEqual(picks);
  expect(result.current.failed).toBe(false);
  expect(result.current.ready).toBe(true);
});
