import { createRoot } from "react-dom/client";
import { Handover } from "@/components/scorer/Handover";
import { useScorerEngine } from "@/lib/scorer/useScorerEngine";
import { enqueue, getQueue } from "@/lib/scorer/offlineQueue";

const params = new URLSearchParams(location.search);
const id = params.get("game");
const basketball = id === "2";
const role = params.get("role") || "full";
const match = {
  id, status: params.get("break") ? "halftime" : "live", current_period: 1,
  home_team_id: "home", away_team_id: "away", home_score: 0, away_score: 0,
  home_team: { id: "home", name: "Hawks" }, away_team: { id: "away", name: "Lions" },
};
const sport = {
  slug: basketball ? "basketball" : "football", event_types: [], scoring_rules: {},
  periods: basketball ? { count: 4, name: "Quarter" } : { count: 2, name: "Half" },
};
const points = basketball ? 3 : 1;
const rows = [];
const saved = { ...match };
const demo = window.demo = { saved, rows, pending: () => getQueue(id) };

// Only the server is simulated. The queue, replay, state transitions and dialog
// run in the browser with the same modules as the match-day consoles.
window.db = {
  channel: () => ({ on() { return this; }, subscribe() {} }),
  removeChannel() {},
  from(table) {
    const filters = {};
    return {
      select(fields) { this.fields = fields; return this; },
      eq(key, value) { filters[key] = value; return this; },
      is() { return this; }, in() { return this; },
      not: async () => ({ data: [] }),
      order: async () => ({ data: [...rows] }),
      limit: async () => ({ data: demo.closed ? [{ id: "end" }] : [] }),
      maybeSingle: async () => ({
        data: rows.find(r => r.details.client_event_id === filters["details->>client_event_id"]) ?? null,
      }),
      insert(payload) { this.payload = payload; return this; },
      async single() {
        if (table === "matches") {
          if (demo.interrupt && this.fields.includes("status")) {
            demo.interrupt = false;
            await enqueue({
              tempId: crypto.randomUUID(), matchId: id, createdAt: new Date().toISOString(),
              payload: { match_id: id, team_id: "home", event_type: "foul", period: 1, player_id: null },
              scoreEffect: null,
            });
          }
          return demo.unavailable ? { error: true } : { data: { ...saved } };
        }
        if (!this.payload || table !== "match_events") throw new Error("Unexpected request");
        const row = { ...this.payload, id: crypto.randomUUID(), created_at: new Date().toISOString() };
        rows.push(row);
        if (row.event_type !== "foul") saved.home_score += points;
        if (demo.lost) { demo.lost = false; throw new Error("Reply lost"); }
        return { data: row };
      },
    };
  },
};

const homePlayers = [{ id: "starter", team_id: "home", name: "Demo" }];
const awayPlayers = [];
function Console() {
  const engine = useScorerEngine({ match, sport, role, homePlayers, awayPlayers });
  demo.engine = engine;
  return <>
    <button onClick={() => engine.logEvent({
      type: basketball ? "points_3" : "goal", score_value: points, affects_score: true,
    }, "home", { id: "starter" })}>Score</button>
    <Handover engine={engine} />
  </>;
}
createRoot(document.getElementById("root")).render(<Console />);
