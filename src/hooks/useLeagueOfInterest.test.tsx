import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLeagueOfInterest } from "./useLeagueOfInterest";

const fake = vi.hoisted(() => ({
  read: vi.fn(), upsert: vi.fn(), write: vi.fn(), filter: vi.fn(),
  auth: vi.fn(), unsubscribe: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { onAuthStateChange: fake.auth },
    from: () => ({
      select() { return this; },
      eq(field: string, id: string) { fake.filter(field, id); return this; },
      abortSignal() { return this; },
      maybeSingle: fake.read,
      upsert(payload: unknown, options: unknown) { fake.upsert(payload, options); return this; },
      single: fake.write,
    }),
  }),
}));

const picks = (...ids: string[]) => ({ data: { followed_leagues: ids } });
let change: (event: string, session: { user: { id: string } } | null) => void;
beforeEach(() => {
  vi.resetAllMocks();
  fake.auth.mockImplementation(callback => {
    change = callback;
    callback("INITIAL_SESSION", { user: { id: "demo-a" } });
    return { data: { subscription: { unsubscribe: fake.unsubscribe } } };
  });
  fake.read.mockResolvedValue(picks("football", "basketball"));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("shares one restore and keeps guest choices separate on logout", async () => {
  localStorage.setItem("fenrix_league_ids", '["guest"]');
  const { result } = renderHook(() => [useLeagueOfInterest(), useLeagueOfInterest()]);
  await waitFor(() => expect(result.current[0].ready).toBe(true));
  expect(result.current[1].leagueIds).toEqual(["football", "basketball"]);
  expect(fake.read).toHaveBeenCalledTimes(1);
  expect(fake.filter).toHaveBeenCalledWith("user_id", "demo-a");
  await act(async () => change("SIGNED_OUT", null));
  expect(result.current[0].leagueIds).toEqual(["guest"]);
  await act(async () => { await result.current[0].saveSelection(["new"]); });
  expect(localStorage.getItem("fenrix_league_ids")).toBe('["new"]');
  expect(fake.upsert).not.toHaveBeenCalled();
});

it("persists ordered picks only on explicit save and restores an intentional empty list", async () => {
  fake.read.mockResolvedValueOnce({ data: null });
  const { result } = renderHook(useLeagueOfInterest);
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.completed).toBe(false);
  expect(fake.upsert).not.toHaveBeenCalled();
  fake.write.mockResolvedValue(picks("b", "a"));
  await act(async () => { expect(await result.current.saveSelection(["b", "a", "b"])).toBe(true); });
  expect(fake.upsert).toHaveBeenCalledWith({
    user_id: "demo-a", followed_leagues: ["b", "a"], updated_at: expect.any(String),
  }, { onConflict: "user_id" });
  expect(localStorage.getItem("fenrix_league_ids")).toBeNull();
  fake.read.mockResolvedValue(picks());
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(result.current.leagueIds).toEqual([]);
  expect(result.current.completed).toBe(true);
});

it("ignores a late response from the previous account", async () => {
  let release!: (data: unknown) => void;
  fake.read.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
  const { result } = renderHook(useLeagueOfInterest);
  await waitFor(() => expect(fake.read).toHaveBeenCalledOnce());
  fake.read.mockResolvedValue(picks("other"));
  await act(async () => change("SIGNED_IN", { user: { id: "demo-b" } }));
  await act(async () => { release(picks("stale")); });
  expect(result.current.leagueIds).toEqual(["other"]);
});

it("prevents blind writes after a failed restore and detects unconfirmed saves", async () => {
  fake.read.mockResolvedValueOnce({ error: true });
  const { result } = renderHook(useLeagueOfInterest);
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(await result.current.saveSelection([])).toBe(false);
  expect(fake.upsert).not.toHaveBeenCalled();
  await act(async () => result.current.refresh());
  fake.write.mockResolvedValue({ error: true });
  await act(async () => { expect(await result.current.saveSelection([])).toBe(false); });
  expect(result.current.leagueIds).toEqual(["football", "basketball"]);
  expect(result.current.saving).toBe(false);
});
