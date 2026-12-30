import { describe, it, expect, vi, beforeEach } from "vitest";
import { replayQueue } from "./replay";
import type { QueuedEvent } from "./offlineQueue";
import type { SupabaseClient } from "@supabase/supabase-js";

const queue: QueuedEvent[] = [];
vi.mock("./offlineQueue", () => ({
  getQueue: async () => [...queue],
  markAttempted: async (ev: QueuedEvent) => { ev.attempted = true; },
  dequeue: async () => { queue.shift(); },
}));
const event = {
  match_id: "game", team_id: "home", event_type: "foul", player_id: null,
  assist_player_id: null, period: 2, details: null, match_minute: null,
};
beforeEach(() => {
  queue.length = 0;
  queue.push({ id: 1, tempId: "test", matchId: "game", payload: event, scoreEffect: null, createdAt: "" });
});
function db(existing: unknown = null, closed = false, failed = false) {
  const query = {
    select: () => query, eq: () => query, is: () => query, in: () => query,
    maybeSingle: async () => ({ data: existing }),
    single: async () => ({ data: { status: "live", current_period: 2 } }),
    limit: async () => ({ data: closed ? [{}] : [], error: failed }),
  };
  return { from: () => query } as unknown as SupabaseClient;
}
describe("scorer replay", () => {
  it("serializes simultaneous drains and preserves the local identity", async () => {
    const write = vi.fn(async () => ({ data: { id: "ok" }, error: null }));
    await Promise.all([1, 2].map(() => replayQueue(db(), "game", write, vi.fn())));
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith({ ...event, details: { client_event_id: "test" } });
    expect(queue).toHaveLength(0);
  });
  it("preserves closed-period scores and failed checks", async () => {
    const write = vi.fn();
    for (const client of [db(null, true), db(null, false, true)]) {
      await expect(replayQueue(client, "game", write, vi.fn())).rejects.toThrow();
    }
    expect(write).not.toHaveBeenCalled();
    expect(queue).toHaveLength(1);
  });
  it("reconciles a lost acknowledgement without a second submission", async () => {
    const write = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(replayQueue(db(), "game", write, vi.fn())).rejects.toThrow();
    await expect(replayQueue(db(), "game", write, vi.fn())).rejects.toThrow();
    await replayQueue(db({ ...event, id: "ok" }), "game", write, vi.fn());
    expect(write).toHaveBeenCalledTimes(1);
    expect(queue).toHaveLength(0);
  });
});
