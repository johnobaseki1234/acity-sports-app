// One-time demo seeding: fills in realistic results for currently-scheduled
// matches across ACBL (basketball), ACPL's Agha Cup, and AFA's Champions
// League qualifiers — so the live app has real standings, box scores, player
// stats and a resolving bracket to browse before the real season starts.
//
// Writes match_events + match_lineups (never home_score/away_score directly —
// the DB trigger is the sole score authority, exactly like the real scorer
// console) via the Supabase REST API using the service-role key. Run once:
//   node scripts/seed-demo-results.mjs
//
// Undo: /admin/reset lets an admin wipe any one season's results back to
// zero (matches, events, lineups, brackets) without touching teams/players/
// rosters — the natural way to clear this out before real matches begin.

import { readFileSync } from "node:fs";

function loadEnv() {
  const env = { ...process.env };
  try {
    const raw = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {}
  return env;
}
const env = loadEnv();
const BASE = (env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!BASE || !KEY) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env.local");

async function api(method, path, body) {
  const res = await fetch(`${BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      Prefer: method === "POST" ? "return=representation" : "return=minimal",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  }
  return res.status === 204 ? null : res.json();
}
const get = (path) => api("GET", path);
const post = (path, body) => api("POST", path, body);
const patch = (path, body) => api("PATCH", path, body);

function rand(n) { return Math.floor(Math.random() * n); }
function pick(arr) { return arr[rand(arr.length)]; }
function shuffle(arr) { return [...arr].sort(() => Math.random() - 0.5); }
function iso(offsetMin = 0) { return new Date(Date.now() + offsetMin * 60000).toISOString(); }

async function rosterFor(teamId) {
  const rows = await get(
    `players?team_id=eq.${teamId}&is_active=eq.true&select=id,position,jersey_number`
  );
  return rows;
}

async function submitLineup(matchId, teamId, roster, starterCount) {
  const existing = await get(
    `match_lineups?match_id=eq.${matchId}&team_id=eq.${teamId}&is_starter=eq.true&select=player_id`
  );
  if (existing.length > 0) {
    const ids = new Set(existing.map((r) => r.player_id));
    return roster.filter((p) => ids.has(p.id));
  }
  const starters = shuffle(roster).slice(0, Math.min(starterCount, roster.length));
  const rows = starters.map((p, i) => ({
    match_id: matchId,
    team_id: teamId,
    player_id: p.id,
    is_starter: true,
    jersey_number: p.jersey_number ?? i + 1,
    position_in_formation: p.position || null,
    submitted_at: iso(),
  }));
  await post("match_lineups", rows);
  return starters;
}

async function logEvent(matchId, teamId, eventType, playerId, period, assistPlayerId) {
  await post("match_events", [
    {
      match_id: matchId,
      team_id: teamId,
      event_type: eventType,
      player_id: playerId ?? null,
      assist_player_id: assistPlayerId ?? null,
      period,
      created_at: iso(),
    },
  ]);
}

async function finishMatch(matchId, currentPeriod) {
  await patch(`matches?id=eq.${matchId}`, {
    status: "finished",
    current_period: currentPeriod,
    clock_running: false,
    started_at: iso(-60),
    finished_at: iso(),
  });
}

// ─── Basketball ────────────────────────────────────────────────────────────

async function seedBasketballMatch(match) {
  const [homeRoster, awayRoster] = await Promise.all([
    rosterFor(match.home_team_id),
    rosterFor(match.away_team_id),
  ]);
  if (homeRoster.length < 5 || awayRoster.length < 5) {
    console.log(`  skip ${match.id} — roster too small`);
    return;
  }
  const homeStarters = await submitLineup(match.id, match.home_team_id, homeRoster, 5);
  const awayStarters = await submitLineup(match.id, match.away_team_id, awayRoster, 5);

  for (let q = 1; q <= 4; q++) {
    await logEvent(match.id, match.home_team_id, "quarter_start", null, q);
    for (const [teamId, starters, roster] of [
      [match.home_team_id, homeStarters, homeRoster],
      [match.away_team_id, awayStarters, awayRoster],
    ]) {
      const possessions = 6 + rand(4); // scoring plays this quarter
      for (let i = 0; i < possessions; i++) {
        const shooter = pick(starters.length ? starters : roster);
        const roll = Math.random();
        if (roll < 0.45) await logEvent(match.id, teamId, "points_2", shooter.id, q);
        else if (roll < 0.62) await logEvent(match.id, teamId, "points_3", shooter.id, q);
        else if (roll < 0.75) await logEvent(match.id, teamId, "free_throw_made", shooter.id, q);
        else if (roll < 0.82) await logEvent(match.id, teamId, "free_throw_missed", shooter.id, q);
        else if (roll < 0.90) await logEvent(match.id, teamId, "rebound", pick(roster).id, q);
        else if (roll < 0.94) await logEvent(match.id, teamId, "turnover", pick(roster).id, q);
        else if (roll < 0.97) await logEvent(match.id, teamId, "steal", pick(roster).id, q);
        else await logEvent(match.id, teamId, "foul", pick(roster).id, q);
      }
    }
    await logEvent(match.id, match.home_team_id, "quarter_end", null, q);
  }
  await logEvent(match.id, match.home_team_id, "match_end", null, 4);
  await finishMatch(match.id, 4);
  console.log(`  finished basketball ${match.id}`);
}

// ─── Football ──────────────────────────────────────────────────────────────

async function seedFootballMatch(match) {
  const [homeRoster, awayRoster] = await Promise.all([
    rosterFor(match.home_team_id),
    rosterFor(match.away_team_id),
  ]);
  if (homeRoster.length < 7 || awayRoster.length < 7) {
    console.log(`  skip ${match.id} — roster too small`);
    return;
  }
  const outfield = (roster) => roster.filter((p) => p.position !== "GK");
  const gk = (roster) => roster.find((p) => p.position === "GK");

  const starterCount = 8; // squad_size on both ACPL and AFA
  const homeStarters = await submitLineup(match.id, match.home_team_id, homeRoster, starterCount);
  const awayStarters = await submitLineup(match.id, match.away_team_id, awayRoster, starterCount);

  for (const half of [1, 2]) {
    await logEvent(match.id, match.home_team_id, "half_start", null, half);
    for (const [teamId, starters, roster] of [
      [match.home_team_id, homeStarters, homeRoster],
      [match.away_team_id, awayStarters, awayRoster],
    ]) {
      const pool = outfield(starters.length ? starters : roster);
      const events = 3 + rand(4);
      for (let i = 0; i < events; i++) {
        const p = pick(pool.length ? pool : roster);
        const roll = Math.random();
        if (roll < 0.18) {
          const assist = Math.random() < 0.5 ? pick(pool.length ? pool : roster) : null;
          await logEvent(match.id, teamId, "goal", p.id, half, assist && assist.id !== p.id ? assist.id : undefined);
        } else if (roll < 0.4) await logEvent(match.id, teamId, "shot_on_target", p.id, half);
        else if (roll < 0.6) await logEvent(match.id, teamId, "shot_missed", p.id, half);
        else if (roll < 0.72) await logEvent(match.id, teamId, "tackle", p.id, half);
        else if (roll < 0.8) await logEvent(match.id, teamId, "interception", p.id, half);
        else if (roll < 0.88) await logEvent(match.id, teamId, "corner", null, half);
        else if (roll < 0.94) await logEvent(match.id, teamId, "yellow_card", p.id, half);
        else {
          const keeper = gk(roster);
          if (keeper) await logEvent(match.id, teamId, "save", keeper.id, half);
        }
      }
    }
    await logEvent(match.id, match.home_team_id, "half_end", null, half);
  }
  await logEvent(match.id, match.home_team_id, "match_end", null, 2);
  await finishMatch(match.id, 2);
  console.log(`  finished football ${match.id}`);
}

// ─── Runner ─────────────────────────────────────────────────────────────────

async function seedSeason(seasonId, label, sportSlug, opts = {}) {
  const matches = await get(
    `matches?season_id=eq.${seasonId}&select=id,status,stage,home_team_id,away_team_id&order=scheduled_at.asc`
  );
  const eligible = matches.filter((m) => m.status === "scheduled" || m.status === "live");
  const leaveUpcoming = opts.leaveUpcoming ?? 0;
  const toFinish = leaveUpcoming > 0 ? eligible.slice(0, -leaveUpcoming) : eligible;

  console.log(`\n${label}: ${toFinish.length}/${eligible.length} match(es) to finish`);
  for (const m of toFinish) {
    if (sportSlug === "basketball") await seedBasketballMatch(m);
    else await seedFootballMatch(m);
  }
}

async function main() {
  await seedSeason("431889e3-0292-4e32-9085-25d6a37faee1", "ACBL Season 9", "basketball", { leaveUpcoming: 3 });
  await seedSeason("4463a995-0600-46cd-a9c6-2ffb6421ac13", "ACPL Season 1 (Agha Cup)", "football");
  await seedSeason("7f5d5465-751f-4eba-a639-d3023dac4a88", "AFA Season 1 (Champions League qualifiers)", "football");

  // Agha Cup final: the phase-aa DB trigger auto-writes the winner into the
  // Final node's team slots the moment each semifinal finishes. Schedule and
  // play it too so the bracket shows a champion end-to-end.
  console.log("\nChecking Agha Cup final...");
  const nodes = await get(
    `tournament_nodes?season_id=eq.4463a995-0600-46cd-a9c6-2ffb6421ac13&stage=eq.cup&select=id,round_number,team_a_id,team_b_id,match_id&order=round_number.desc`
  );
  const final = nodes.find((n) => n.round_number === 2);
  if (final && final.team_a_id && final.team_b_id && !final.match_id) {
    const [match] = await post("matches", [
      {
        season_id: "4463a995-0600-46cd-a9c6-2ffb6421ac13",
        stage: "cup",
        home_team_id: final.team_a_id,
        away_team_id: final.team_b_id,
        scheduled_at: iso(-120),
        venue: "Main Pitch",
        status: "scheduled",
        match_type: "league",
        matchday: 2,
      },
    ]);
    await patch(`tournament_nodes?id=eq.${final.id}`, { match_id: match.id });
    await seedFootballMatch({ id: match.id, home_team_id: final.team_a_id, away_team_id: final.team_b_id });
    console.log("  Agha Cup final played — champion crowned.");
  } else {
    console.log("  Final not ready yet (semis unresolved) or already scheduled — skipped.");
  }

  console.log("\nDone. AFA's Champions League semifinals (two-legged) and Super Cup still need the normal");
  console.log("admin flow (Advance competitions / Draw) once their feeder rounds are ready — not scripted here.");
  console.log("ACWPL Season 1 has no fixtures generated yet, and ABA Season 1 only has its original 1 match —");
  console.log("neither was touched, since that would mean inventing a schedule rather than filling one in.");
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exit(1);
});
