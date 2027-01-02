import type { Match, MatchEvent, MatchLineup, Player } from "@/lib/supabase/types";
import { FOOTBALL_FORMATION } from "@/lib/tournament/formations";
import { sortBasketballPlayers } from "@/lib/basketball/position";

const court = [
  { id: "pg", x: 50, y: 78 }, { id: "sg", x: 20, y: 60 }, { id: "sf", x: 80, y: 60 },
  { id: "pf", x: 35, y: 35 }, { id: "c", x: 65, y: 25 },
];

export function courtPlayers(roster: Player[], ids: string[], ejected: Set<string>) {
  return sortBasketballPlayers(roster.filter(p => ids.includes(p.id) && !ejected.has(p.id)));
}

// Coach submissions supply the tactical slots. At kickoff the official's
// confirmed players are captured on the existing first-period event.
export function openingLineups(match: Match, sport: string, submitted: MatchLineup[], events: MatchEvent[], roster: Player[]) {
  if (sport !== "basketball" && sport !== "football") return submitted;
  const basket = sport === "basketball";
  const start = events.find(e => !e.voided_at && e.period === 1 &&
    e.event_type === (basket ? "quarter_start" : "half_start"));
  if (!start?.details) return submitted;
  const slots = basket ? court : FOOTBALL_FORMATION;
  return (["home", "away"] as const).flatMap(side => {
    const team = side === "home" ? match.home_team_id : match.away_team_id;
    const rows = submitted.filter(r => r.team_id === team);
    const ids = start.details?.[side + (basket ? "_five" : "_eight")];
    if (!Array.isArray(ids) || new Set(ids).size !== slots.length || ids.length !== slots.length) return rows;
    const players = roster.filter(p => p.team_id === team && ids.includes(p.id));
    if (players.length !== slots.length) return rows;
    const starters = rows.filter(r => r.is_starter);
    if (starters.length === slots.length && starters.every(r => basket
      ? ids.includes(r.player_id) : ids[slots.findIndex(s => s.id === r.slot_id)] === r.player_id)) return rows;
    const ordered = basket ? sortBasketballPlayers(players) : ids.map(id => players.find(p => p.id === id)!);
    return ordered.map((player, i): MatchLineup => ({
      id: start.id + "-" + player.id, match_id: match.id, team_id: team, player_id: player.id,
      is_starter: true, slot_id: slots[i].id, position_in_formation: slots[i].id.toUpperCase(),
      x: slots[i].x, y: slots[i].y, role: null, jersey_number: player.jersey_number, player,
      submitted_at: start.created_at, created_at: start.created_at,
    }));
  });
}
