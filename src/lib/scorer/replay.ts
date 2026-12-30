import type { SupabaseClient } from "@supabase/supabase-js";
import type { MatchEvent } from "@/lib/supabase/types";
import { getQueue, dequeue, markAttempted, type QueuedEvent } from "./offlineQueue";

type Payload = QueuedEvent["payload"];
type Write = (payload: Payload) => PromiseLike<{ data: unknown; error: unknown }>;
const running = new Map<string, Promise<void>>();

export async function withQueueLock(id: string, task: () => Promise<void>) {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request("fenrix-events-" + id, task);
  }
  const job = (running.get(id) ?? Promise.resolve()).catch(() => {}).then(task);
  running.set(id, job);
  try { await job; } finally { if (running.get(id) === job) running.delete(id); }
}

export function taggedPayload(ev: Pick<QueuedEvent, "tempId" | "payload">) {
  return { ...ev.payload, details: { ...ev.payload.details, client_event_id: ev.tempId } };
}

export async function replayQueue(
  db: SupabaseClient, id: string, write: Write,
  confirmed: (ev: QueuedEvent, row: MatchEvent) => void, retryId?: number
) {
  return withQueueLock(id, async () => {
    for (const ev of await getQueue(id)) {
      if (ev.id == null || ev.payload.match_id !== id) throw new Error("Invalid event");
      const existing = await db.from("match_events")
        .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
        .eq("match_id", id).eq("details->>client_event_id", ev.tempId).maybeSingle();
      if (existing.error) throw new Error("Ledger unavailable");
      let row = existing.data as MatchEvent | null;
      if (row && (row.event_type !== ev.payload.event_type || row.team_id !== ev.payload.team_id ||
          row.period !== ev.payload.period || row.player_id !== ev.payload.player_id)) throw new Error("Event mismatch");
      if (!row) {
        // A response may have been lost. Never automatically repeat an uncertain write.
        if (ev.attempted && ev.id !== retryId) throw new Error("Review required");
        const [state, closers] = await Promise.all([
          db.from("matches").select("current_period,status").eq("id", id).single(),
          db.from("match_events").select("id").eq("match_id", id).eq("period", ev.payload.period)
            .is("voided_at", null).in("event_type", ["quarter_end", "half_end", "match_end"]).limit(1),
        ]);
        if (state.error || closers.error || !closers.data || !state.data) throw new Error("Check failed");
        if (state.data.status !== "live" || state.data.current_period !== ev.payload.period || closers.data.length) {
          throw new Error("Period closed");
        }
        await markAttempted(ev);
        const saved = await write(taggedPayload(ev));
        if (saved.error || !saved.data) throw new Error("Unconfirmed write");
        row = saved.data as MatchEvent;
        if (!row.id) throw new Error("Missing acknowledgement");
      }
      await dequeue(ev.id);
      confirmed(ev, row);
    }
  });
}
