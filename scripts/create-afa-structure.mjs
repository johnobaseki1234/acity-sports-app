/**
 * Creates Ashesi's AFA competition structure (phase BH).
 *
 * Idempotent — safe to re-run; anything already present is skipped. The two
 * child competitions require the new `competition_kind` values added by
 * supabase/phase-bh-afa-group-stage-and-two-legged-ties.sql, so run that in the
 * Supabase SQL Editor first (DDL can't be applied from this workstation).
 *
 *   node scripts/create-afa-structure.mjs
 */
import { rest } from "./rest.mjs";

const FOOTBALL = "0e51d8ad-8597-447e-8b96-1f591220f1a2";
const ASHESI = "1759951f-85ed-4182-997d-9d34bba10223";
const START = "2026-09-01";
const END = "2027-06-30";
const PTS = { points_win: 3, points_draw: 1, points_loss: 0 };

const existing = await rest("GET", `seasons?select=id,name,competition_kind&school_id=eq.${ASHESI}`);

async function ensure(row) {
  const hit = existing.find((s) => s.name === row.name);
  if (hit) {
    console.log(`  = already exists: ${row.name} (${hit.id})`);
    return hit.id;
  }
  const [created] = await rest("POST", "seasons", [row], { Prefer: "return=representation" });
  console.log(`  + created: ${row.name} (${created.id})`);
  return created.id;
}

// Main League — the parent. competition_kind stays null exactly like ACPL
// Season 1; the cup and Champions League hang off it via parent_season_id.
const leagueId = await ensure({
  name: "AFA Season 1",
  sport_id: FOOTBALL,
  school_id: ASHESI,
  start_date: START,
  end_date: END,
  is_active: true,
  is_tournament: false,
  standings_config: PTS,
  regular_season_matchweeks: 10,
  squad_size: 8,
  playoff_format: "best_of_3",
});

for (const child of [
  { name: "FA Cup · AFA Season 1", competition_kind: "fa_cup", regular_season_matchweeks: 3 },
  { name: "Champions League · AFA Season 1", competition_kind: "champions_league", regular_season_matchweeks: null },
]) {
  try {
    await ensure({
      name: child.name,
      sport_id: FOOTBALL,
      school_id: ASHESI,
      start_date: START,
      end_date: END,
      is_active: true,
      is_tournament: true,
      parent_season_id: leagueId,
      competition_kind: child.competition_kind,
      standings_config: PTS,
      regular_season_matchweeks: child.regular_season_matchweeks,
      squad_size: 8,
      playoff_format: "best_of_3",
    });
  } catch (e) {
    const msg = String(e.message);
    if (msg.includes("competition_kind") || msg.includes("23514")) {
      console.log(`  ! BLOCKED: ${child.name} — competition_kind '${child.competition_kind}' rejected.`);
      console.log("    → run supabase/phase-bh-afa-group-stage-and-two-legged-ties.sql first.");
    } else {
      console.log(`  ! FAILED: ${child.name} — ${msg.slice(0, 200)}`);
    }
  }
}

// ── Teams ───────────────────────────────────────────────────
// Placeholder names supplied by the user, to be renamed later in the admin UI
// (Admin → Teams → edit). `slug` and `short_name` must be unique system-wide:
// "Elites"/ELI and WAR are already taken by Academic City teams, so the AFA
// entries get distinct ones. Renaming a team later does NOT rewrite its slug,
// so the slug is deliberately neutral rather than matching the placeholder.
const TEAMS = [
  { name: "Elites", short_name: "ELT", slug: "elites-afa" }, // ELI + "elites" taken by ACPL
  { name: "Wardogs", short_name: "WDG", slug: "wardogs" },   // WAR taken by Warriors
  { name: "Bigs", short_name: "BIG", slug: "bigs" },
  { name: "Smalls", short_name: "SML", slug: "smalls" },
  { name: "Madrids", short_name: "MAD", slug: "madrids" },
  { name: "Manchesters", short_name: "MAN", slug: "manchesters" },
];

console.log("\nTeams:");
const allTeams = await rest("GET", "teams?select=id,name,slug");
const teamIds = [];
for (const t of TEAMS) {
  const hit = allTeams.find((x) => x.slug === t.slug);
  if (hit) {
    console.log(`  = already exists: ${t.name} (${hit.id})`);
    teamIds.push(hit.id);
    continue;
  }
  const [created] = await rest("POST", "teams", [{ ...t, is_active: true }], {
    Prefer: "return=representation",
  });
  console.log(`  + created: ${t.name} [${t.short_name}] (${created.id})`);
  teamIds.push(created.id);
}

// ── Enrol into the league ───────────────────────────────────
// Teams carry no school_id — a team belongs to a school only by being
// registered into that school's season. This is what makes them Ashesi teams.
console.log("\nEnrolling into AFA Season 1:");
const enrolled = await rest("GET", `season_teams?select=team_id&season_id=eq.${leagueId}`);
const already = new Set(enrolled.map((r) => r.team_id));
const toEnrol = teamIds.filter((id) => !already.has(id)).map((id) => ({ season_id: leagueId, team_id: id }));
if (toEnrol.length > 0) {
  await rest("POST", "season_teams", toEnrol);
  console.log(`  + enrolled ${toEnrol.length} team(s)`);
} else {
  console.log("  = all already enrolled");
}

const final = await rest(
  "GET",
  `seasons?select=id,name,competition_kind,parent_season_id,is_tournament&school_id=eq.${ASHESI}`
);
console.log("\nAshesi seasons now:");
for (const s of final) {
  console.log(`  ${s.name}  kind=${s.competition_kind ?? "null(league)"}  id=${s.id}`);
}
const roster = await rest(
  "GET",
  `season_teams?select=team:teams(name,short_name,slug)&season_id=eq.${leagueId}`
);
console.log(`\nAFA Season 1 roster (${roster.length}):`);
for (const r of roster) console.log(`  ${r.team.name} [${r.team.short_name}] /team/${r.team.slug}`);
