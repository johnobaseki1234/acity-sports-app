import { gameCount, timedGames } from "@/lib/basketball/appearances";
import { MatchRetry } from "@/components/matches/MatchRetry";
import type { Metadata } from "next";
import { createPublicClient } from "../../../lib/supabase/public";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Award, Users, ClipboardList } from "lucide-react";
import FollowButton from "../../../components/ui/FollowButton";
import { RemoteImage } from "../../../components/ui/RemoteImage";
import { CaptainBadge } from "../../../components/ui/CaptainBadge";
import { computeCareerAverages, type CareerTotals } from "../../../lib/stats/careerAverages";
import { positionFamily, type PositionFamily as FootballPositionFamily } from "../../../lib/football/position";
import { formatMatchScoreline, resultForTeam, resolveMatchResult } from "../../../lib/utils/matchResult";
import type { Match, Player, StaffRole, TeamStaff } from "../../../lib/supabase/types";

interface TeamPageProps {
  params: Promise<{ slug: string }>;
}

type CareerStats = CareerTotals & {
  player_id: string;
  sport_slug?: string | null;
  clean_sheets?: number | null;
  shots_on_target?: number | null;
  goals_against?: number | null;
  yellow_cards?: number | null;
  red_cards?: number | null;
  own_goals?: number | null;
  shots_missed?: number | null;
  tackles?: number | null;
};

// Public team page (roster, staff, season stats) — cache and revalidate at
// most once a minute rather than a cold read set per hit (audit M4).
export const revalidate = 60;

export async function generateMetadata({ params }: TeamPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { data: team } = await createPublicClient()
    .from("teams")
    .select("name")
    .eq("slug", slug)
    .maybeSingle();
  if (!team) return { title: "Team" };
  return {
    title: team.name,
    description: `${team.name} roster, staff and season stats on Fenrix.`,
  };
}

export default async function TeamProfilePage({ params }: TeamPageProps) {
  const { slug } = await params;
  const supabase = createPublicClient();

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (teamError) return <MatchRetry message="Could not load this team. Please try again." />;
  if (!team) {
    notFound();
  }

  const [{ data: players, error: playersError }, { data: matches, error: matchesError }, { data: staffRows, error: staffError }] = await Promise.all([
    supabase
      .from("players")
      .select("*")
      .eq("team_id", team.id)
      .eq("is_active", true) // hidden players drop off the public roster (stats stay in the ledger)
      .order("jersey_number", { ascending: true }),
    supabase
      .from("matches")
      .select(`
        *,
        home_team:teams!matches_home_team_id_fkey(*),
        away_team:teams!matches_away_team_id_fkey(*)
      `)
      .or(`home_team_id.eq.${team.id},away_team_id.eq.${team.id}`)
      .order("scheduled_at", { ascending: true }),
    supabase.from("team_staff").select("*").eq("team_id", team.id).eq("is_active", true),
  ]);
  const staff = (staffRows ?? []) as TeamStaff[];

  let statsUnavailable = false;
  const allPlayers = (players ?? []) as Player[];
  // A missing status (pre-migration rows) is treated as active.
  const activeRoster = allPlayers.filter((p) => (p.status ?? "active") === "active");
  const retired = allPlayers.filter((p) => p.status === "retired");
  const alumni = allPlayers.filter((p) => p.status === "alumni");

  // Career per-game averages for the scouting matrix.
  const statsByPlayer = new Map<string, CareerStats>();
  const gamesByPlayer = new Map<string, number>();
  if (allPlayers.length > 0) {
    const playerIds = allPlayers.map((p) => p.id);
    const [{ data: careerStats, error: statsError }, { data: gameCounts, error: countsError }] = await Promise.all([
      supabase.from("player_stats").select("*").in("player_id", playerIds),
      supabase.from("player_game_counts").select("player_id, games_played").in("player_id", playerIds),
    ]);
    statsUnavailable = Boolean(statsError || countsError);
    for (const row of (careerStats ?? []) as CareerStats[]) {
      statsByPlayer.set(row.player_id, row);
    }
    for (const row of gameCounts ?? []) {
      gamesByPlayer.set(row.player_id, row.games_played);
    }
  }

  // The team's sport drives which roster columns render — detect it from the
  // team's league enrolment (reliable even with zero games played), falling
  // back to the sport tagged on any player's stats row.
  const { data: sportRows, error: sportError } = await supabase
    .from("season_teams")
    .select("season:seasons(sport:sports(slug))")
    .eq("team_id", team.id);
  const teamSportSlug: string | null =
    (sportRows ?? [])
      .map((r) => (r.season as unknown as { sport?: { slug?: string } } | null)?.sport?.slug)
      .find(Boolean) ??
    [...statsByPlayer.values()].map((s) => s.sport_slug).find(Boolean) ??
    null;

  if (teamSportSlug === "basketball" && !statsUnavailable) {
    try {
      const games = await timedGames(supabase, [team.id]);
      for (const { id } of allPlayers) gamesByPlayer.set(id, gameCount(id, gamesByPlayer.get(id) ?? 0, games));
    } catch {
      statsUnavailable = true;
    }
  }

  const unavailable = [
    playersError && "roster",
    matchesError && "fixtures and results",
    staffError && "staff",
    statsUnavailable && "player stats",
    sportError && !teamSportSlug && "sport",
  ].filter(Boolean);

  const rosterWithAverages = activeRoster
    .map((player) => {
      const stats = statsByPlayer.get(player.id);
      const games = gamesByPlayer.get(player.id) ?? 0;
      const averages = computeCareerAverages(stats, games, stats?.sport_slug ?? "basketball");
      return { player, averages };
    })
    .sort((a, b) => (b.averages?.lines[0]?.value ?? -1) - (a.averages?.lines[0]?.value ?? -1));

  const allMatches = (matches ?? []) as Match[];
  const results = allMatches
    .filter((m) => m.status === "finished")
    .sort((a, b) => new Date(b.scheduled_at).getTime() - new Date(a.scheduled_at).getTime());
  const fixtures = allMatches
    .filter((m) => m.status !== "finished")
    .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime());

  let wins = 0;
  let draws = 0;
  let losses = 0;

  results.forEach((match) => {
    const result = resultForTeam(match, team.id);
    if (result === "W") {
      wins++;
    } else if (result === "L") {
      losses++;
    } else {
      draws++;
    }
  });

  return (
    <div className="max-w-6xl mx-auto py-4 space-y-8">
      {/* Team masthead */}
      <div
        className="rounded-2xl p-6 sm:p-8 text-white border border-white/10 relative overflow-hidden"
        style={{
          background: `linear-gradient(135deg, ${team.primary_color || "#0D0E10"}cc, #0D0E10 70%)`,
        }}
      >
        <div className="relative flex flex-col sm:flex-row items-center gap-6">
          {team.logo_url ? (
            <div className="w-24 h-24 shrink-0 overflow-hidden rounded-xl bg-white/10 p-2">
              <div className="relative h-full w-full">
                <RemoteImage src={team.logo_url} alt={team.name} className="object-contain" sizes="96px" />
              </div>
            </div>
          ) : (
            <div className="w-24 h-24 bg-white/10 border border-white/15 rounded-xl flex items-center justify-center text-3xl font-black">
              {team.short_name}
            </div>
          )}
          <div className="text-center sm:text-left flex-1">
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight">{team.name}</h1>
            {!matchesError && <p className="text-white/70 font-semibold mt-1 tabular-nums">
              {/* Basketball has no draws — showing "0D" on every team is noise, not information. */}
              Record: <span className="text-fenrix-volt">{wins}W</span>{" "}
              {teamSportSlug !== "basketball" && <>· {draws}D </>}
              ·{" "}
              <span className="text-fenrix-crimson">{losses}L</span>
            </p>}
            <FollowButton entityType="team" entityId={team.id} />
          </div>
        </div>
      </div>

      {unavailable.length > 0 && <MatchRetry message={`Could not load: ${unavailable.join(", ")}.`} />}

      {/* Coaching staff — shown before the roster; staff are not players. */}
      {staff.length > 0 && <CoachingStaff staff={staff} />}

      {/* Football team totals — never basketball metrics. */}
      {!playersError && !statsUnavailable && teamSportSlug === "football" && (
        <FootballTeamStats
          rows={activeRoster.map((p) => statsByPlayer.get(p.id)).filter(Boolean) as CareerStats[]}
        />
      )}

      {/* Scouting Matrix — dense roster table, sorted by per-game impact */}
      {!playersError && <section>
        <div className="flex items-center gap-2 mb-4">
          <Users className="h-5 w-5 text-fenrix-volt" strokeWidth={2.25} />
          <h2 className="text-xl font-black tracking-tight text-white">Roster</h2>
          <span className="rounded-full bg-fenrix-volt/15 text-fenrix-volt text-xs font-black px-2 py-0.5 tabular-nums">
            {activeRoster.length}
          </span>
        </div>

        {activeRoster.length === 0 ? (
          <p className="text-zinc-500 text-sm">No active players on this team yet.</p>
        ) : statsUnavailable ? (
          <ul className="space-y-2">{activeRoster.map((player) => (
            <li key={player.id}><Link className="font-semibold text-white hover:underline" href={`/player/${player.id}`}>{player.name}</Link></li>
          ))}</ul>
        ) : teamSportSlug === "football" ? (
          <FootballRoster
            roster={activeRoster}
            statsByPlayer={statsByPlayer}
            gamesByPlayer={gamesByPlayer}
            teamColor={team.primary_color}
          />
        ) : teamSportSlug === "basketball" ? (
          <BasketballRoster
            rows={rosterWithAverages}
            statsByPlayer={statsByPlayer}
            teamColor={team.primary_color}
          />
        ) : (
          <ScoutingMatrix rows={rosterWithAverages} teamColor={team.primary_color} />
        )}
      </section>}

      {!matchesError && <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-5">
          <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300 mb-4 pb-2 border-b border-white/10">
            Upcoming Fixtures
          </h2>
          {fixtures.length === 0 ? (
            <p className="text-zinc-500 text-sm">No upcoming matches scheduled.</p>
          ) : (
            <div className="space-y-2">
              {fixtures.map((match) => (
                <Link key={match.id} href={`/match/${match.id}`} className="px-3 py-2.5 rounded-xl border border-white/5 bg-white/[0.03] flex justify-between items-center gap-4 hover:border-fenrix-volt/40 transition">
                  <span className="text-sm font-semibold text-zinc-200 truncate">
                    {match.home_team?.name} vs {match.away_team?.name}
                  </span>
                  <span className="text-right text-xs text-zinc-500 shrink-0 tabular-nums">
                    {new Date(match.scheduled_at).toLocaleDateString()}<br />
                    <span className="font-bold capitalize text-fenrix-volt">{match.status}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-5">
          <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300 mb-4 pb-2 border-b border-white/10">
            Recent Results
          </h2>
          {results.length === 0 ? (
            <p className="text-zinc-500 text-sm">No match results available yet.</p>
          ) : (
            <div className="space-y-2">
              {results.map((match) => (
                <TeamResultRow key={match.id} match={match} teamId={team.id} />
              ))}
            </div>
          )}
        </div>
      </div>}

      {/* Historic archive — preserved without cluttering the active roster */}
      {(alumni.length > 0 || retired.length > 0) && (
        <div>
          <div className="flex items-center gap-2.5 mb-5">
            <Award className="h-6 w-6 text-fenrix-volt" strokeWidth={2} />
            <h2 className="text-xl font-black tracking-tight text-white">Hall of Fame &amp; Archive</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <ArchiveGroup
              title="Alumni"
              subtitle="Graduated student athletes"
              accent="from-amber-500 to-yellow-600"
              players={alumni}
            />
            <ArchiveGroup
              title="Retired Players"
              subtitle="Career stats preserved"
              accent="from-zinc-600 to-zinc-800"
              players={retired}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function TeamResultRow({ match, teamId }: { match: Match; teamId: string }) {
  const outcome = resultForTeam(match, teamId);
  const result = resolveMatchResult(match);
  const homeWon = result.winnerId === match.home_team_id;
  const awayWon = result.winnerId === match.away_team_id;
  const chip =
    result.decidedBy === "penalties"
      ? outcome === "W"
        ? "W (PEN)"
        : "L (PEN)"
      : outcome;

  return (
    <Link href={`/match/${match.id}`} className="px-3 py-2.5 rounded-xl border border-white/5 bg-white/[0.03] flex justify-between items-center gap-4 hover:border-fenrix-volt/40 transition">
      <span className="min-w-0 text-sm text-zinc-300 tabular-nums">
        <strong className={homeWon ? "text-fenrix-volt" : awayWon ? "text-zinc-500" : "text-white"}>
          {match.home_team?.short_name}
        </strong>
        {" "}<span className="font-black">{formatMatchScoreline(match)}</span>{" "}
        <strong className={awayWon ? "text-fenrix-volt" : homeWon ? "text-zinc-500" : "text-white"}>
          {match.away_team?.short_name}
        </strong>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block text-[10px] font-black uppercase tracking-wider ${outcome === "W" ? "text-fenrix-volt" : outcome === "L" ? "text-fenrix-crimson" : "text-zinc-500"}`}>
          {chip}
        </span>
        <span className="block text-xs text-zinc-500 tabular-nums">{new Date(match.scheduled_at).toLocaleDateString()}</span>
      </span>
    </Link>
  );
}

/** High-density scouting matrix: avatar, position, true per-game rate averages — sorted by impact. */
function ScoutingMatrix({
  rows,
  teamColor,
}: {
  rows: { player: Player; averages: ReturnType<typeof computeCareerAverages> }[];
  teamColor?: string | null;
}) {
  // Column set follows whichever sport the top-ranked player belongs to;
  // mixed-sport rosters are rare, and every row still shows its own values.
  const columns = rows[0]?.averages?.lines.map((l) => l.label) ?? ["PPG", "RPG", "APG"];

  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-zinc-900/70">
      <table className="w-full min-w-[480px] text-sm">
        <thead className="bg-white/[0.03] border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-500">
          <tr>
            <th className="pl-4 pr-2 py-2.5 text-left font-black">Player</th>
            <th className="px-2 py-2.5 text-center font-black hidden sm:table-cell">GP</th>
            {columns.map((label) => (
              <th key={label} className="px-2 py-2.5 text-center font-black">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ player, averages }, index) => (
            <tr
              key={player.id}
              className={`border-b border-white/5 last:border-0 hover:bg-white/[0.04] transition-colors ${
                index === 0 ? "bg-fenrix-volt/[0.05]" : ""
              }`}
            >
              <td className="pl-4 pr-2 py-2">
                <Link href={`/player/${player.id}`} className="group/pl flex items-center gap-3 min-w-0">
                  {player.photo_url ? (
                    <div className="relative h-8 w-8 shrink-0 rounded-lg overflow-hidden border border-white/10">
                      <RemoteImage src={player.photo_url} alt={player.name} className="object-cover" sizes="32px" />
                    </div>
                  ) : (
                    <span
                      className="grid place-items-center h-8 w-8 shrink-0 rounded-lg font-black text-xs tabular-nums text-white"
                      style={{ background: teamColor ?? "#27272a" }}
                    >
                      {player.jersey_number}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-white truncate group-hover/pl:text-fenrix-volt transition-colors">
                      {player.name}
                      <CaptainBadge role={player.squad_role} />
                    </p>
                    {player.position && (
                      <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                        {player.position}
                        {player.secondary_position ? ` / ${player.secondary_position}` : ""}
                      </p>
                    )}
                  </div>
                </Link>
              </td>
              <td className="px-2 py-2 text-center tabular-nums text-xs text-zinc-500 hidden sm:table-cell">
                {averages?.gamesPlayed ?? 0}
              </td>
              {columns.map((label, i) => {
                const value = averages?.lines[i]?.value;
                return (
                  <td
                    key={label}
                    className={`px-2 py-2 text-center tabular-nums font-black ${
                      index === 0 ? "text-fenrix-volt" : "text-zinc-200"
                    }`}
                  >
                    {value ?? "—"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Coaching staff ───────────────────────────────────────────────────────────

const STAFF_LABELS: Record<StaffRole, string> = {
  head_coach: "Head Coach",
  assistant_coach: "Assistant Coach",
  manager: "Manager",
  physio: "Physio",
};
const STAFF_ORDER: StaffRole[] = ["head_coach", "assistant_coach", "manager", "physio"];

function CoachingStaff({ staff }: { staff: TeamStaff[] }) {
  const ordered = [...staff].sort(
    (a, b) => STAFF_ORDER.indexOf(a.role) - STAFF_ORDER.indexOf(b.role)
  );
  return (
    <section>
      <div className="flex items-center gap-2 mb-3">
        <ClipboardList className="h-5 w-5 text-fenrix-volt" strokeWidth={2.25} />
        <h2 className="text-xl font-black tracking-tight text-white">Coaching Staff</h2>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {ordered.map((s) => (
          <div key={s.id} className="rounded-xl border border-white/10 bg-zinc-900/70 p-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-fenrix-volt">
              {STAFF_LABELS[s.role]}
            </p>
            <p className="mt-0.5 text-sm font-bold text-white truncate">{s.name}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── Football team statistics ─────────────────────────────────────────────────

/**
 * Team-level football totals, summed from the squad's recorded stats.
 *
 * Extensible by design: adding a future metric (tackles, interceptions,
 * possession won…) is one entry here plus the matching column on the
 * `player_stats` view — no layout work. `core` metrics always render so an
 * empty season still reads as 0 rather than hiding; the rest appear only once
 * real data exists, so the card never shows metrics Fenrix isn't recording.
 */
type TeamStatDef = {
  key: keyof CareerStats;
  label: string;
  core?: boolean;
  tone?: "neutral" | "warn" | "danger";
};

const FOOTBALL_TEAM_STATS: TeamStatDef[] = [
  { key: "goals", label: "Goals", core: true },
  { key: "assists", label: "Assists", core: true },
  { key: "yellow_cards", label: "Yellow Cards", core: true, tone: "warn" },
  { key: "red_cards", label: "Red Cards", core: true, tone: "danger" },
  { key: "shots_on_target", label: "Shots on Target" },
  { key: "shots_missed", label: "Shots Off Target" },
  { key: "tackles", label: "Tackles" },
  { key: "saves", label: "Saves" },
  { key: "clean_sheets", label: "Clean Sheets" },
  { key: "own_goals", label: "Own Goals", tone: "warn" },
];

function FootballTeamStats({ rows }: { rows: CareerStats[] }) {
  const total = (key: keyof CareerStats) =>
    rows.reduce((sum, r) => sum + (Number(r[key]) || 0), 0);

  const shown = FOOTBALL_TEAM_STATS.map((d) => ({ ...d, value: total(d.key) })).filter(
    (d) => d.core || d.value > 0
  );

  return (
    <section>
      <div className="flex items-center gap-2 mb-3">
        <Award className="h-5 w-5 text-fenrix-volt" strokeWidth={2.25} />
        <h2 className="text-xl font-black tracking-tight text-white">Team Stats</h2>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {shown.map((d) => (
          <div key={String(d.key)} className="rounded-xl border border-white/10 bg-zinc-900/70 p-3 text-center">
            <div
              className={`text-2xl font-black tabular-nums ${
                d.value === 0
                  ? "text-zinc-600"
                  : d.tone === "danger"
                    ? "text-fenrix-crimson"
                    : d.tone === "warn"
                      ? "text-yellow-400"
                      : "text-fenrix-volt"
              }`}
            >
              {d.value}
            </div>
            <div className="text-[10px] font-black uppercase tracking-wider text-zinc-500 mt-0.5">
              {d.label}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── Basketball roster ────────────────────────────────────────────────────────

type BballGroup = "G" | "F" | "C";
type MatrixRow = { player: Player; averages: ReturnType<typeof computeCareerAverages> };

/** Basketball position → group. Covers shorthand (PG/SG/SF/PF) and long forms. */
const BBALL_GROUP: Record<string, BballGroup> = {
  G: "G", PG: "G", SG: "G", GUARD: "G", "POINT GUARD": "G", "SHOOTING GUARD": "G", CG: "G",
  F: "F", SF: "F", PF: "F", FORWARD: "F", "SMALL FORWARD": "F", "POWER FORWARD": "F", GF: "F", FC: "F",
  C: "C", CENTER: "C", CENTRE: "C",
};

function bballGroup(pos?: string | null): BballGroup | null {
  if (!pos) return null;
  return BBALL_GROUP[pos.trim().toUpperCase()] ?? null;
}

/** Basketball squad: leaders computed from recorded stats, then Guards /
 *  Forwards / Centers tables. Never hardcodes a leader. */
function BasketballRoster({
  rows,
  statsByPlayer,
  teamColor,
}: {
  rows: MatrixRow[];
  statsByPlayer: Map<string, CareerStats>;
  teamColor?: string | null;
}) {
  // Leaders use season totals so a single big game can't distort the board.
  const leaderBy = (pick: (s: CareerStats) => number) => {
    let best: { name: string; value: number } | null = null;
    for (const { player } of rows) {
      const s = statsByPlayer.get(player.id);
      if (!s) continue;
      const value = pick(s);
      if (value > 0 && (!best || value > best.value)) best = { name: player.name, value };
    }
    return best;
  };

  const topScorer = leaderBy(
    (s) => (s.two_pointers_made ?? 0) * 2 + (s.three_pointers_made ?? 0) * 3 + (s.free_throws_made ?? 0)
  );
  const topAssister = leaderBy((s) => s.assists ?? 0);
  const topSteals = leaderBy((s) => s.steals ?? 0);
  const topBlocks = leaderBy((s) => s.blocks ?? 0);

  const guards = rows.filter((r) => bballGroup(r.player.position) === "G");
  const forwards = rows.filter((r) => bballGroup(r.player.position) === "F");
  const centers = rows.filter((r) => bballGroup(r.player.position) === "C");
  const unassigned = rows.filter((r) => bballGroup(r.player.position) === null);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <LeaderTile label="Top Scorer" name={topScorer?.name ?? null} value={topScorer ? `${topScorer.value} PTS` : null} />
        <LeaderTile label="Top Assists" name={topAssister?.name ?? null} value={topAssister ? `${topAssister.value} AST` : null} />
        <LeaderTile label="Top Steals" name={topSteals?.name ?? null} value={topSteals ? `${topSteals.value} STL` : null} />
        <LeaderTile label="Top Blocks" name={topBlocks?.name ?? null} value={topBlocks ? `${topBlocks.value} BLK` : null} />
      </div>

      {guards.length > 0 && <GroupedMatrix title="Guards" rows={guards} teamColor={teamColor} />}
      {forwards.length > 0 && <GroupedMatrix title="Forwards" rows={forwards} teamColor={teamColor} />}
      {centers.length > 0 && <GroupedMatrix title="Centers" rows={centers} teamColor={teamColor} />}
      {unassigned.length > 0 && <GroupedMatrix title="Squad" rows={unassigned} teamColor={teamColor} />}
    </div>
  );
}

function GroupedMatrix({ title, rows, teamColor }: { title: string; rows: MatrixRow[]; teamColor?: string | null }) {
  return (
    <div>
      <p className="px-1 pb-1.5 text-[10px] font-black uppercase tracking-widest text-zinc-500">{title}</p>
      <ScoutingMatrix rows={rows} teamColor={teamColor} />
    </div>
  );
}

// ── Football roster ──────────────────────────────────────────────────────────

type PositionFamily = FootballPositionFamily;

const FAMILY_BADGE: Record<PositionFamily, string> = {
  FW: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  MF: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  DF: "bg-green-500/15 text-green-400 border-green-500/30",
  GK: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
};

type RosterColumn = { key: string; label: string };

/** Conditional roster columns per sport (and, for football, per position).
 *  Detects the sport before rendering so basketball fields never leak in. */
function getRosterColumns(sportSlug: string, isGoalkeeper: boolean): RosterColumn[] {
  if (sportSlug === "football") {
    return isGoalkeeper
      ? [
          { key: "clean_sheets", label: "CS" },
          { key: "saves", label: "Saves" },
          { key: "goals_against", label: "GA" },
          { key: "apps", label: "Apps" },
        ]
      : [
          { key: "goals", label: "Goals" },
          { key: "assists", label: "Assists" },
          { key: "shots_on_target", label: "SOT" },
          { key: "apps", label: "Apps" },
        ];
  }
  return [];
}

type FootballRow = {
  player: Player;
  family: PositionFamily | null;
  values: Record<string, number>;
};

function FootballRoster({
  roster,
  statsByPlayer,
  gamesByPlayer,
  teamColor,
}: {
  roster: Player[];
  statsByPlayer: Map<string, CareerStats>;
  gamesByPlayer: Map<string, number>;
  teamColor?: string | null;
}) {
  const rows: FootballRow[] = roster.map((player) => {
    const s = statsByPlayer.get(player.id);
    return {
      player,
      family: positionFamily(player.position),
      values: {
        goals: s?.goals ?? 0,
        assists: s?.assists ?? 0,
        shots_on_target: s?.shots_on_target ?? 0,
        saves: s?.saves ?? 0,
        clean_sheets: s?.clean_sheets ?? 0,
        goals_against: s?.goals_against ?? 0,
        apps: gamesByPlayer.get(player.id) ?? 0,
      },
    };
  });

  // Football squads read by position group, the way a team sheet is written.
  // Players with an unrecognised/blank position fall into "Squad" so nobody
  // silently disappears from the roster.
  const byGoals = (a: FootballRow, b: FootballRow) => b.values.goals - a.values.goals;
  const goalkeepers = rows
    .filter((r) => r.family === "GK")
    .sort((a, b) => b.values.clean_sheets - a.values.clean_sheets);
  const defenders = rows.filter((r) => r.family === "DF").sort(byGoals);
  const midfielders = rows.filter((r) => r.family === "MF").sort(byGoals);
  const attackers = rows.filter((r) => r.family === "FW").sort(byGoals);
  const unassigned = rows.filter((r) => r.family === null).sort(byGoals);

  const topScorer = [...rows].sort(byGoals)[0];
  const topAssister = [...rows].sort((a, b) => b.values.assists - a.values.assists)[0];
  const teamCleanSheets = rows.reduce((sum, r) => sum + r.values.clean_sheets, 0);

  return (
    <div className="space-y-4">
      {/* Squad summary — leaders come from recorded events, never hardcoded. */}
      <div className="grid grid-cols-3 gap-3">
        <LeaderTile
          label="Top Scorer"
          name={topScorer && topScorer.values.goals > 0 ? topScorer.player.name : null}
          value={topScorer && topScorer.values.goals > 0 ? `${topScorer.values.goals} Goal${topScorer.values.goals === 1 ? "" : "s"}` : null}
        />
        <LeaderTile
          label="Top Assists"
          name={topAssister && topAssister.values.assists > 0 ? topAssister.player.name : null}
          value={topAssister && topAssister.values.assists > 0 ? `${topAssister.values.assists} Assist${topAssister.values.assists === 1 ? "" : "s"}` : null}
        />
        <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3">
          <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">Clean Sheets</p>
          <p className={`mt-0.5 text-xl font-black tabular-nums ${teamCleanSheets > 0 ? "text-fenrix-volt" : "text-zinc-600"}`}>
            {teamCleanSheets}
          </p>
          <p className="text-[10px] text-zinc-500">Team total</p>
        </div>
      </div>

      {goalkeepers.length > 0 && (
        <FootballStatTable title="Goalkeepers" rows={goalkeepers} isGoalkeeper teamColor={teamColor} />
      )}
      {defenders.length > 0 && (
        <FootballStatTable title="Defenders" rows={defenders} isGoalkeeper={false} teamColor={teamColor} />
      )}
      {midfielders.length > 0 && (
        <FootballStatTable title="Midfielders" rows={midfielders} isGoalkeeper={false} teamColor={teamColor} />
      )}
      {attackers.length > 0 && (
        <FootballStatTable title="Attackers" rows={attackers} isGoalkeeper={false} teamColor={teamColor} />
      )}
      {unassigned.length > 0 && (
        <FootballStatTable title="Squad" rows={unassigned} isGoalkeeper={false} teamColor={teamColor} />
      )}
    </div>
  );
}

/** Squad leader tile — shows an em dash until real data exists. */
function LeaderTile({ label, name, value }: { label: string; name: string | null; value: string | null }) {
  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3">
      <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">{label}</p>
      {name && value ? (
        <>
          <p className="mt-0.5 text-sm font-black text-white truncate">{name}</p>
          <p className="text-xs font-bold text-fenrix-volt tabular-nums">{value}</p>
        </>
      ) : (
        <p className="mt-0.5 text-sm font-semibold text-zinc-600">—</p>
      )}
    </div>
  );
}

/** Compact, mobile-first stat table — no horizontal overflow, name is the
 *  strongest text, non-zero values highlighted in Fenrix Lime. */
function FootballStatTable({
  title,
  rows,
  isGoalkeeper,
  teamColor,
}: {
  title: string;
  rows: FootballRow[];
  isGoalkeeper: boolean;
  teamColor?: string | null;
}) {
  const columns = getRosterColumns("football", isGoalkeeper);

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      <p className="px-3 pt-2.5 pb-1 text-[10px] font-black uppercase tracking-widest text-zinc-500">{title}</p>
      <table className="w-full table-fixed text-sm">
        <thead className="border-b border-white/10 text-[9px] uppercase tracking-wider text-zinc-500">
          <tr>
            <th className="pl-3 pr-1 py-2 text-left font-black">Player</th>
            <th className="px-1 py-2 text-center font-black w-9">Pos</th>
            {columns.map((c) => (
              <th key={c.key} className="px-1 py-2 text-center font-black w-11">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ player, family, values }) => (
            <tr key={player.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.04] transition-colors">
              <td className="pl-3 pr-1 py-2">
                <Link href={`/player/${player.id}`} className="group/pl flex items-center gap-2 min-w-0">
                  <span
                    className="grid place-items-center h-6 w-6 shrink-0 rounded-md text-[10px] font-black tabular-nums text-white"
                    style={{ background: teamColor ?? "#27272a" }}
                  >
                    {player.jersey_number}
                  </span>
                  <span className="truncate text-[13px] font-bold text-white group-hover/pl:text-fenrix-volt transition-colors">
                    {player.name}
                    <CaptainBadge role={player.squad_role} />
                  </span>
                </Link>
              </td>
              <td className="px-1 py-2 text-center">
                {family ? (
                  <span className={`inline-block rounded border px-1 py-0.5 text-[9px] font-black ${FAMILY_BADGE[family]}`}>
                    {family}
                  </span>
                ) : (
                  <span className="text-[10px] text-zinc-600">—</span>
                )}
              </td>
              {columns.map((c) => {
                const v = values[c.key] ?? 0;
                return (
                  <td
                    key={c.key}
                    className={`px-1 py-2 text-center text-xs tabular-nums font-black ${v > 0 ? "text-fenrix-volt" : "text-zinc-600"}`}
                  >
                    {v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ArchiveGroup({
  title,
  subtitle,
  accent,
  players,
}: {
  title: string;
  subtitle: string;
  accent: string;
  players: Player[];
}) {
  if (players.length === 0) return null;
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      <div className={`bg-gradient-to-r ${accent} px-5 py-4 text-white`}>
        <h3 className="text-lg font-black">{title}</h3>
        <p className="text-white/80 text-xs">{subtitle} · {players.length}</p>
      </div>
      <ul className="divide-y divide-white/5 p-2">
        {players.map((player) => (
          <li key={player.id}>
            <Link
              href={`/player/${player.id}`}
              className="flex items-center gap-3 px-3 py-3 rounded-lg hover:bg-white/5 transition"
            >
              <div className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-xs font-black text-zinc-300 shrink-0 tabular-nums">
                #{player.jersey_number}
              </div>
              <span className="font-semibold text-zinc-200">{player.name}</span>
              {player.position && (
                <span className="ml-auto rounded border border-white/15 text-zinc-400 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 shrink-0">
                  {player.position}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
