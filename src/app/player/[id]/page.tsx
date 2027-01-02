import { gameCount, minutesPerGame, timedGames } from "@/lib/basketball/appearances";
import { formatTime } from "@/lib/basketball/playingTime";
import { MatchRetry } from "@/components/matches/MatchRetry";
import type { Metadata } from "next";
import { createPublicClient } from "../../../lib/supabase/public";
import { notFound } from "next/navigation";
import { Trophy, Shield, Star } from "lucide-react";
import {
  PlayerStatsTabs,
  type SportStatBlock,
  type StatLine,
  type MatchExtra,
  type RatingSummary,
} from "./PlayerStatsTabs";
import FollowButton from "../../../components/ui/FollowButton";
import { BackButton } from "../../../components/ui/BackButton";
import {
  computeBasketballAverages,
  rankAcross,
  rankLabel,
  type BasketballAverages,
} from "../../../lib/stats/leagueRanks";
import { computeVolleyballPlayerStats, computeVolleyballGameAverages, fmtHittingPct } from "../../../lib/volleyball/stats";
import { RemoteImage } from "../../../components/ui/RemoteImage";
import { readPages, fetchInChunks } from "../../../lib/supabase/batch";
import { buildPlayerMatchLog } from "../../../lib/stats/playerMatchLog";
import { getMatchOutcome } from "../../../lib/utils/matchResult";
import { buildFootballPlayerLine } from "../../../lib/football/matchRating";
import { ratingTone } from "../../../lib/ratings/football";
import { scoreValueFor } from "../../../lib/utils/singleGameStats";
import type { Match, MatchEvent, MatchLineup, Player, Sport, Team } from "../../../lib/supabase/types";

interface PlayerPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fromMatch?: string }>;
}

type RawEvent = {
  id: string;
  event_type: string;
  match_minute: number | null;
  period: number | null;
  created_at: string;
  details: Record<string, unknown> | null;
  match?: {
    id: string;
    scheduled_at?: string | null;
    status?: string | null;
    home_team_id?: string | null;
    away_team_id?: string | null;
    home_score?: number | null;
    away_score?: number | null;
    home_shootout_score?: number | null;
    away_shootout_score?: number | null;
    home_team?: { short_name: string | null } | null;
    away_team?: { short_name: string | null } | null;
  } | null;
};

function one<T>(value: T | T[] | null | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined;
}

/**
 * Volleyball keeps its event-derived tallies (the league stat views carry no
 * volleyball columns yet); basketball/football lines come from those views.
 *
 * Uses the same `computeVolleyballPlayerStats` engine the box score and MVP
 * ranking read, rather than a second hand-rolled tally that counted only four
 * of the fourteen recorded event types — a libero's entire contribution used
 * to render as four zeroes.
 */
function aggregateVolleyball(playerId: string, events: RawEvent[]): StatLine[] {
  // These rows were already fetched with `.eq("player_id", …)`, so the column
  // isn't in EVENT_SELECT — but the shared engine filters on it, so stamp it
  // back on rather than letting every event silently fail that check.
  const owned = events.map((e) => ({ ...e, player_id: playerId })) as unknown as MatchEvent[];
  const s = computeVolleyballPlayerStats(playerId, owned);
  return [
    { label: "Points", value: s.points },
    { label: "Kills", value: s.kills },
    { label: "Aces", value: s.aces },
    { label: "Blocks", value: s.blocks },
    { label: "Block Assists", value: s.blockAssists },
    { label: "Digs", value: s.digs },
    { label: "Set Assists", value: s.assists },
    { label: "HIT%", value: fmtHittingPct(s.hittingPct), sub: `${s.kills}K / ${s.attackErrors}E` },
  ];
}

/** Distinct (match, set) pairs the player logged an event in — `period` is
 * the set number within its match, so pairing it with the match id is what
 * keeps set 1 of one game from colliding with set 1 of another. */
function countSetsPlayed(events: RawEvent[]): number {
  const sets = new Set<string>();
  for (const e of events) {
    if (e.period == null || !e.match?.id) continue;
    sets.add(`${e.match.id}:${e.period}`);
  }
  return sets.size;
}

function volleyballGameAverageLines(playerId: string, events: RawEvent[], games: number): StatLine[] {
  const owned = events.map((e) => ({ ...e, player_id: playerId })) as unknown as MatchEvent[];
  const s = computeVolleyballPlayerStats(playerId, owned);
  const avgs = computeVolleyballGameAverages(s, games, countSetsPlayed(events));
  return [
    { label: "Kills/Game", value: avgs.killsPerGame },
    { label: "Aces/Game", value: avgs.acesPerGame },
    { label: "Blocks/Game", value: avgs.blocksPerGame },
    { label: "Digs/Game", value: avgs.digsPerGame },
    { label: "Sets/Game", value: avgs.setsPerGame },
  ];
}

/**
 * Basketball engine: strict per-game averages — never seasonal totals — with
 * the player's exact league-wide rank rendered under every qualifying value.
 */
function basketballStatLines(mine: BasketballAverages, pool: BasketballAverages[]): StatLine[] {
  const ranked = mine.games > 0;
  const sub = (values: (number | null)[], value: number | null) =>
    ranked ? rankLabel(rankAcross(values, value)) : undefined;

  return [
    { label: "PPG", value: mine.ppg, sub: sub(pool.map((a) => a.ppg), mine.ppg) },
    { label: "RPG", value: mine.rpg, sub: sub(pool.map((a) => a.rpg), mine.rpg) },
    { label: "APG", value: mine.apg, sub: sub(pool.map((a) => a.apg), mine.apg) },
    { label: "BPG", value: mine.bpg, sub: sub(pool.map((a) => a.bpg), mine.bpg) },
    { label: "SPG", value: mine.spg, sub: sub(pool.map((a) => a.spg), mine.spg) },
    {
      label: "FT%",
      value: mine.ftPct ?? "—",
      sub: mine.ftPct != null ? sub(pool.map((a) => a.ftPct), mine.ftPct) : "Min 5 attempts",
    },
    {
      label: "3PT%",
      value: mine.tpPct ?? "—",
      sub: mine.tpPct != null ? sub(pool.map((a) => a.tpPct), mine.tpPct) : "Min 5 attempts",
    },
    // Lower is better, so no "#N in League" rank sub — that would read as a
    // player's turnovers/fouls being something to climb the leaderboard on.
    { label: "TOPG", value: mine.topg },
    { label: "PFPG", value: mine.pfpg },
    { label: "MPG", value: mine.mpg ?? "—", sub: mine.mpg == null ? undefined : "Timed games only" },
  ];
}

/** Football engine: cumulative season totals only — Golden Boot / Golden Glove metrics. */
function footballStatLines(row: Record<string, unknown> | undefined): StatLine[] {
  const n = (key: string) => {
    const v = row?.[key];
    return typeof v === "number" ? v : 0;
  };
  return [
    { label: "Goals", value: n("goals") },
    { label: "Assists", value: n("assists") },
    { label: "Shots on Target", value: n("shots_on_target") },
    { label: "Saves", value: n("saves") },
    { label: "Clean Sheets", value: n("clean_sheets") },
  ];
}

const EVENT_SELECT = `
  id, event_type, match_minute, period, created_at, details,
  match:matches(
    id, scheduled_at, status, home_team_id, away_team_id, home_score, away_score, home_shootout_score, away_shootout_score,
    home_team:teams!matches_home_team_id_fkey(short_name),
    away_team:teams!matches_away_team_id_fkey(short_name)
  )
`;

// Public athlete profile — season stats and match log change on the order of
// minutes; cache and revalidate rather than a cold read set per hit (audit M4).
export const revalidate = 60;

type SupabaseLike = ReturnType<typeof createPublicClient>;

type SeasonRow = {
  id: string;
  name: string;
  is_active: boolean;
  is_tournament?: boolean | null;
  is_friendlies?: boolean | null;
  competition_kind?: string | null;
  sport: unknown;
};

/**
 * The team's sport plus the league it is currently competing in. The full
 * sports row rides along because the rating/points engines need
 * `event_types` and `scoring_rules`, not just the slug.
 */
async function getTeamCompetition(
  supabase: SupabaseLike,
  teamId: string
): Promise<{ sport: Sport; leagueName: string | null } | null> {
  const { data, error } = await supabase
    .from("season_teams")
    .select(
      "season:seasons(id, name, is_active, is_tournament, is_friendlies, competition_kind, sport:sports(*))"
    )
    .eq("team_id", teamId);

  if (error) throw new Error("Competition unavailable");
  const seasons = (data ?? [])
    .map((r) => one(r.season as SeasonRow | SeasonRow[]))
    .filter((s): s is SeasonRow => Boolean(s));
  if (seasons.length === 0) return null;

  // "League" for the hero = the active real league season, never the
  // friendlies container or a knockout bracket. Cup lineage falls back
  // to any active non-friendly competition.
  const league =
    seasons.find(
      (s) =>
        s.is_active &&
        !s.is_tournament &&
        !s.is_friendlies &&
        (s.competition_kind == null || s.competition_kind === "league")
    ) ?? seasons.find((s) => s.is_active && !s.is_friendlies);

  const sport = one((league ?? seasons[0]).sport as Sport | Sport[]);
  if (!sport) return null;
  return { sport, leagueName: league?.name ?? null };
}

/** Newest→oldest finished match ids the player featured in, with their joined match rows. */
function finishedMatches(rawEvents: RawEvent[]): NonNullable<RawEvent["match"]>[] {
  const byId = new Map<string, NonNullable<RawEvent["match"]>>();
  for (const e of rawEvents) {
    if (e.match?.id && e.match.status === "finished" && !byId.has(e.match.id)) {
      byId.set(e.match.id, e.match);
    }
  }
  return [...byId.values()].sort(
    (a, b) => new Date(b.scheduled_at ?? 0).getTime() - new Date(a.scheduled_at ?? 0).getTime()
  );
}

type FootballDerived = {
  ratingSummary: RatingSummary | null;
  involvement: {
    minutes: number;
    starts: number;
    subApps: number;
    // Summed over the SAME bounded match window as `minutes` (not the
    // player_stats view's career totals), so per-90 rates below divide two
    // numbers drawn from the same sample instead of career goals over a
    // 15-match minute count.
    goals: number;
    assists: number;
    shots: number;
  };
  extras: Record<string, MatchExtra>;
  /** The finished matches the ratings were computed over. */
  matches: NonNullable<RawEvent["match"]>[];
};

/** `(stat / minutes) * 90`, or null when there are no minutes to divide by. */
function per90(total: number, minutes: number): number | null {
  if (minutes <= 0) return null;
  return Math.round((total / minutes) * 90 * 10) / 10;
}

/**
 * Football match ratings for the profile, computed by the SAME engine the box
 * score and player drawer use (`buildFootballPlayerLine`), over the player's
 * recent finished matches. Read the full ledger for at most 15 matches,
 * never a per-match fan-out.
 */
async function deriveFootballRatings(
  supabase: SupabaseLike,
  rec: Player & { team?: Team },
  rawEvents: RawEvent[],
  sport: Sport
): Promise<FootballDerived | null> {
  // The event ledger alone misses quiet appearances — a full-back can play 90
  // clean minutes without logging a single event. Union in every finished
  // match the player was named in a SUBMITTED lineup for, so their rating
  // universe matches the box score's.
  const lineupMatches = await readPages((from, to) => supabase
    .from("match_lineups")
    .select(
      `match:matches(
        id, scheduled_at, status, home_team_id, away_team_id, home_score, away_score, home_shootout_score, away_shootout_score,
        home_team:teams!matches_home_team_id_fkey(short_name),
        away_team:teams!matches_away_team_id_fkey(short_name)
      )`
    )
    .eq("player_id", rec.id)
    .not("submitted_at", "is", null)
    .order("match_id").range(from, to));

  const byId = new Map<string, NonNullable<RawEvent["match"]>>();
  for (const m of finishedMatches(rawEvents)) byId.set(m.id, m);
  for (const r of lineupMatches ?? []) {
    const m = one(r.match as unknown as RawEvent["match"] | RawEvent["match"][]);
    if (m?.id && m.status === "finished" && !byId.has(m.id)) byId.set(m.id, m);
  }
  const matches = [...byId.values()]
    .sort((a, b) => new Date(b.scheduled_at ?? 0).getTime() - new Date(a.scheduled_at ?? 0).getTime())
    .slice(0, 15);
  if (matches.length === 0) return null;
  const matchIds = matches.map((m) => m.id);

  const [allEvents, allLineups] = await Promise.all([
    readPages<MatchEvent>((from, to) => supabase.from("match_events")
      .select("*").in("match_id", matchIds).order("id").range(from, to)),
    readPages<MatchLineup>((from, to) => supabase.from("match_lineups")
      .select("*").in("match_id", matchIds).not("submitted_at", "is", null)
      .order("match_id").order("player_id").range(from, to)),
  ]);

  const extras: Record<string, MatchExtra> = {};
  const ratings: number[] = [];
  let minutes = 0;
  let starts = 0;
  let subApps = 0;
  let goals = 0;
  let assists = 0;
  let shots = 0;

  for (const m of matches) {
    const line = buildFootballPlayerLine({
      player: rec as Player,
      events: allEvents.filter((e) => e.match_id === m.id),
      lineups: allLineups.filter((l) => l.match_id === m.id),
      sport,
      match: m as unknown as Match,
    });
    if (!line.involvement.isAppearance) continue;

    minutes += line.involvement.minutesPlayed;
    if (line.involvement.wasSubbedOn) subApps += 1;
    else starts += 1;
    goals += line.stats.score;
    assists += line.stats.assists;
    shots += line.stats.shots;

    extras[m.id] = {
      rating: line.rating.rating,
      minutes: line.involvement.minutesPlayed,
    };
    if (line.rating.rating != null) ratings.push(line.rating.rating);
  }

  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    ratingSummary:
      ratings.length > 0
        ? {
            average: round1(ratings.reduce((a, b) => a + b, 0) / ratings.length),
            best: Math.max(...ratings),
            worst: Math.min(...ratings),
            rated: ratings.length,
          }
        : null,
    involvement: { minutes, starts, subApps, goals, assists, shots },
    extras,
    matches,
  };
}

/** Log row for a match the player appeared in without logging any event —
 *  the shape `buildPlayerMatchLog` produces, minus a contribution line. */
function appearanceLogRow(
  m: NonNullable<RawEvent["match"]>,
  teamId: string
): ReturnType<typeof buildPlayerMatchLog>[number] {
  const hs = m.home_score ?? 0;
  const as = m.away_score ?? 0;
  const homeShort = m.home_team?.short_name ?? "HOME";
  const awayShort = m.away_team?.short_name ?? "AWAY";
  const isHome = m.home_team_id === teamId;
  const isAway = m.away_team_id === teamId;
  let result: ReturnType<typeof buildPlayerMatchLog>[number]["result"] = null;
  let resultDisplay: string | null = null;
  if (m.status === "finished" && (isHome || isAway)) {
    const outcome = getMatchOutcome(m as Parameters<typeof getMatchOutcome>[0], teamId);
    result = outcome.result;
    resultDisplay = outcome.badge;
  }
  return {
    matchId: m.id,
    date: m.scheduled_at ?? null,
    scoreline: `${homeShort} ${hs}–${as} ${awayShort}`,
    opponentShort: isHome ? awayShort : isAway ? homeShort : `${homeShort}/${awayShort}`,
    result,
    resultDisplay,
    contribution: "",
    sortAt: 1e15 + (m.scheduled_at ? new Date(m.scheduled_at).getTime() : 0),
  };
}

/** Basketball per-game points, from the player's own ledger — no extra I/O. */
function deriveBasketballPoints(rawEvents: RawEvent[], sport: Sport): Record<string, MatchExtra> {
  const extras: Record<string, MatchExtra> = {};
  for (const e of rawEvents) {
    if (!e.match?.id || e.match.status !== "finished") continue;
    const entry = (extras[e.match.id] ??= { points: 0 });
    entry.points = (entry.points ?? 0) + scoreValueFor(sport, e.event_type);
  }
  return extras;
}

/** Last-five W/D/L strip for the player's team — competitive matches only. */
async function getTeamForm(supabase: SupabaseLike, teamId: string): Promise<("W" | "D" | "L")[]> {
  const { data, error } = await supabase
    .from("matches")
    .select("home_team_id, away_team_id, home_score, away_score, home_shootout_score, away_shootout_score")
    .eq("status", "finished")
    .or("match_type.is.null,match_type.neq.friendly")
    .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
    .order("scheduled_at", { ascending: false })
    .limit(5);

  if (error) throw new Error("Could not load recent results.");
  return (data ?? []).map((m) => getMatchOutcome(m as Parameters<typeof getMatchOutcome>[0], teamId).result);
}

const RATING_TEXT: Record<ReturnType<typeof ratingTone>, string> = {
  elite: "text-fenrix-volt",
  good: "text-emerald-300",
  average: "text-zinc-100",
  poor: "text-fenrix-crimson",
};

export async function generateMetadata({ params }: PlayerPageProps): Promise<Metadata> {
  const { id } = await params;
  const { data: player } = await createPublicClient()
    .from("players")
    .select("name, position, team:teams(name)")
    .eq("id", id)
    .maybeSingle();
  if (!player) return { title: "Player" };
  const team = (player.team as unknown as { name?: string } | null)?.name;
  return {
    title: player.name,
    description: `${player.name}${player.position ? ` (${player.position})` : ""}${team ? ` — ${team}` : ""} player profile, stats and match log on Fenrix.`,
  };
}

async function loadPlayerStats(supabase: SupabaseLike, player: Player & { team?: Team }) {
  let records = [player];
  if (player.athlete_key) {
    const { data: linked, error: linkedError } = await supabase
      .from("players")
      .select("*, team:teams(*)")
      .eq("athlete_key", player.athlete_key);
    if (linkedError) throw new Error("Linked profiles unavailable");
    if (linked && linked.length > 0) records = linked;
  }

  // ── Stat sourcing ──────────────────────────────────────────────────────────
  // This page used to fetch `player_stats.select("*")` — every career row for
  // every player in the network — on every profile view, purely to rank ONE
  // player. That is unbounded work per page view, and past PostgREST's 1,000
  // row ceiling it silently truncates, which makes ranks quietly wrong rather
  // than visibly broken.
  //
  // Two changes: fetch only the columns the ranking needs, and bound the pool
  // to the leagues this player actually competes in. The second is also the
  // more correct definition — "3rd in the league" should mean this player's
  // league, not every basketball player Fenrix has ever stored.
  const teamIds = [...new Set(records.map((r) => r.team_id as string))];

  const { data: seasonRows, error: seasonRowsError } = await supabase
    .from("season_teams")
    .select("season_id")
    .in("team_id", teamIds);
  if (seasonRowsError) throw new Error("Seasons unavailable");
  const seasonIds = [...new Set((seasonRows ?? []).map((r) => r.season_id as string))];

  const { data: peerRows, error: peerRowsError } = seasonIds.length
    ? await supabase.from("season_teams").select("team_id").in("season_id", seasonIds)
    : { error: null, data: [] as { team_id: string }[] };
  if (peerRowsError) throw new Error("League teams unavailable");
  const peerTeamIds = [...new Set([...(peerRows ?? []).map((r) => r.team_id as string), ...teamIds])];

  const STAT_COLUMNS =
    "player_id, sport_slug, team_id, goals, assists, saves, clean_sheets, shots_on_target, " +
    "two_pointers_made, two_pointers_attempted, three_pointers_made, three_pointers_attempted, " +
    "free_throws_made, free_throws_attempted, rebounds, steals, blocks, turnovers, personal_fouls";

  const { data: statRows, error: statRowsError } = await supabase
    .from("player_stats")
    .select(STAT_COLUMNS)
    .in("team_id", peerTeamIds);
  if (statRowsError) throw new Error("Player stats unavailable");
  const allStats = (statRows ?? []) as unknown as Record<string, unknown>[];

  // Chunked: a whole league's roster in a single `.in()` builds a URL several
  // kilobytes long, which proxies reject.
  const peerPlayerIds = allStats.map((r) => String(r.player_id));
  const countRows = await fetchInChunks<{ player_id: string; games_played: number }>(
    peerPlayerIds,
    async (batch) => {
      const result = await supabase.from("player_game_counts").select("player_id, games_played").in("player_id", batch);
      if (result.error) throw new Error("Appearance counts unavailable");
      return result;
    }
  );

  const gameCounts = new Map<string, number>(
    countRows.map((c) => [c.player_id, c.games_played ?? 0])
  );

  const basketballRows = allStats.filter(r => r.sport_slug === "basketball");
  const timed = await timedGames(supabase, basketballRows.map(r => String(r.team_id)));
  for (const id of new Set(basketballRows.map(r => String(r.player_id)))) {
    gameCounts.set(id, gameCount(id, gameCounts.get(id) ?? 0, timed));
  }

  // Basketball ranking universe: everyone rostered in the same competitions.
  const basketballPool = allStats
    .filter((r) => r.sport_slug === "basketball")
    .map((r) => computeBasketballAverages(r, gameCounts.get(String(r.player_id)) ?? 0))
    .filter((a) => a.games > 0);

  // Team connection: coaching staff and standing squad roles, one query each
  // across every team this athlete belongs to.
  const [{ data: staffRows, error: staffRowsError }, { data: roleRows, error: roleRowsError }] = await Promise.all([
    supabase
      .from("team_staff")
      .select("team_id, name, role")
      .in("team_id", teamIds)
      .eq("is_active", true),
    supabase
      .from("players")
      .select("team_id, name, squad_role")
      .in("team_id", teamIds)
      .not("squad_role", "is", null)
      .eq("is_active", true),
  ]);

  if (staffRowsError || roleRowsError) throw new Error("Team details unavailable");
  const blocks: SportStatBlock[] = [];
  for (const rec of records) {
    const competition = await getTeamCompetition(supabase, rec.team_id);
    if (!competition) continue;
    const { sport, leagueName } = competition;

    const events = await readPages((from, to) => supabase
      .from("match_events")
      .select(EVENT_SELECT)
      .eq("player_id", rec.id)
      // Voided rows never count: they drive the volleyball stat lines, the
      // season shot map and the recent-form list, all of which would otherwise
      // keep showing plays the scorer has already struck off.
      .is("voided_at", null)
      .order("created_at", { ascending: false }).order("id").range(from, to));

    const rawEvents = (events ?? []) as unknown as RawEvent[];
    const viewRow = allStats.find((r) => String(r.player_id) === rec.id);

    let stats: StatLine[];
    let ratingSummary: RatingSummary | null = null;
    let matchExtras: Record<string, MatchExtra> = {};
    // Matches the player featured in but logged no event for — a clean 90 from
    // a centre-back. Merged into the match log below so Recent Form is a real
    // form guide rather than "games I happened to score in".
    let appearanceOnly: NonNullable<RawEvent["match"]>[] = [];

    if (sport.slug === "basketball") {
      const mine =
        basketballPool.find((a) => a.playerId === rec.id) ??
        computeBasketballAverages(viewRow ?? { player_id: rec.id }, gameCounts.get(rec.id) ?? 0);
      stats = basketballStatLines({ ...mine, mpg: minutesPerGame(rec.id, timed) }, basketballPool);
      matchExtras = deriveBasketballPoints(rawEvents, sport);
      const logged = new Set(rawEvents.map(e => e.match?.id));
      for (const game of timed) {
        const ms = game.totals.get(rec.id) ?? 0;
        if (!ms) continue;
        const id = game.match.id;
        if (!logged.has(id)) appearanceOnly.push(game.match);
        matchExtras[id] = { points: matchExtras[id]?.points ?? 0, courtTime: formatTime(ms) };
      }
    } else if (sport.slug === "football") {
      stats = footballStatLines(viewRow);
      const derived = await deriveFootballRatings(supabase, rec as Player & { team?: Team }, rawEvents, sport);
      if (derived) {
        ratingSummary = derived.ratingSummary;
        matchExtras = derived.extras;
        const logged = new Set(rawEvents.map((e) => e.match?.id).filter(Boolean) as string[]);
        appearanceOnly = derived.matches.filter((m) => !logged.has(m.id) && m.id in derived.extras);
        // Only surfaced when the lineup ledger actually credited involvement —
        // a scorer who logged goals without submitting an XI would otherwise
        // put "Minutes 0" next to a real appearance count.
        if (derived.involvement.starts + derived.involvement.subApps > 0) {
          const { minutes, goals, assists, shots } = derived.involvement;
          const goalsPer90 = per90(goals, minutes);
          const assistsPer90 = per90(assists, minutes);
          const shotsPer90 = per90(shots, minutes);
          stats = [
            ...stats,
            { label: "Minutes", value: minutes },
            { label: "Starts", value: derived.involvement.starts },
            { label: "Sub Apps", value: derived.involvement.subApps },
            // Per-90 rates over the same recent-match window as Minutes above —
            // player_stats carries no real minutes_played (always 0), so a
            // career-total-goals ÷ career-minutes rate isn't available.
            ...(goalsPer90 != null ? [{ label: "Goals/90", value: goalsPer90 }] : []),
            ...(assistsPer90 != null ? [{ label: "Assists/90", value: assistsPer90 }] : []),
            ...(shotsPer90 != null ? [{ label: "Shots/90", value: shotsPer90 }] : []),
          ];
        }
      }
    } else {
      stats = aggregateVolleyball(rec.id, rawEvents);
    }

    const captain = (roleRows ?? []).find((r) => r.team_id === rec.team_id && r.squad_role === "captain");
    const vice = (roleRows ?? []).find((r) => r.team_id === rec.team_id && r.squad_role === "vice_captain");
    const coach = (staffRows ?? []).find((s) => s.team_id === rec.team_id && s.role === "head_coach");
    const assistant = (staffRows ?? []).find((s) => s.team_id === rec.team_id && s.role === "assistant_coach");

    blocks.push({
      sportSlug: sport.slug,
      sportName: sport.name,
      sportIcon: sport.icon,
      teamName: rec.team?.name ?? "",
      teamLogoUrl: rec.team?.logo_url ?? null,
      teamPrimaryColor: rec.team?.primary_color ?? null,
      leagueName,
      playerId: rec.id,
      stats,
      gameAverages:
        sport.slug === "volleyball" ? volleyballGameAverageLines(rec.id, rawEvents, gameCounts.get(rec.id) ?? 0) : undefined,
      // Matches this player featured in — the number they actually cite.
      appearances: gameCounts.get(rec.id) ?? 0,
      ratingSummary,
      matchExtras,
      // Awards & trophies: no awards ledger exists yet — these stay empty (and
      // therefore hidden) until one does. The UI slots are already built.
      awards: [],
      trophies: [],
      coachName: coach?.name ?? null,
      assistantCoachName: assistant?.name ?? null,
      captainName: captain?.name ?? null,
      viceCaptainName: vice?.name ?? null,
      teamForm: await getTeamForm(supabase, rec.team_id),
      // Season-long zone telemetry for the shot map (all this player's shots).
      zoneEvents: rawEvents.map((e) => ({
        player_id: rec.id,
        event_type: e.event_type,
        details: e.details,
      })),
      // Per-match performance log — one row per game, with opponent, date,
      // result and this player's contribution. Replaces the flat event list.
      matchLog: [
        ...buildPlayerMatchLog(
          rawEvents.filter(e => sport.slug !== "basketball" ||
            !timed.some(g => g.match.id === e.match?.id && !g.totals.get(rec.id))) as unknown as Parameters<typeof buildPlayerMatchLog>[0],
          rec.team_id
        ),
        ...appearanceOnly.map((m) => appearanceLogRow(m, rec.team_id)),
      ]
        .sort((a, b) => b.sortAt - a.sortAt)
        .slice(0, 15),
    });
  }

  return blocks;
}

export default async function PlayerProfilePage({ params, searchParams }: PlayerPageProps) {
  const { id } = await params;
  const { fromMatch } = await searchParams;
  const supabase = createPublicClient();

  const { data: player, error: playerError } = await supabase
    .from("players")
    .select("*, team:teams(*)")
    .eq("id", id)
    .maybeSingle();

  if (playerError?.code === "22P02") notFound();
  if (playerError) return <MatchRetry message="Could not load this player. Please try again." />;
  if (!player) {
    notFound();
  }

  const stats = await loadPlayerStats(supabase, player).catch(() => null);
  const blocks = stats ?? [];
  // The hero speaks for the record that was actually opened.
  const heroBlock = blocks.find((b) => b.playerId === player.id) ?? blocks[0] ?? null;
  const team: Team | null = player.team ?? null;
  const primary = team?.primary_color ?? "#3f3f46";
  const secondary = team?.secondary_color ?? "#18181b";
  const heroHeadline = heroBlock?.stats?.[0] ?? null;
  const heroRating = heroBlock?.ratingSummary?.average ?? null;
  const isAlumni =
    player.status === "alumni" || player.status === "retired" || !player.is_active;

  return (
    <div className="min-h-screen bg-fenrix-charcoal text-zinc-100 pb-16 pt-6 px-3 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-4">

        {/* History-pop back control — deep links fall back to box score / team page */}
        <BackButton
          fallbackHref={fromMatch ? `/match/${fromMatch}?tab=box` : player.team ? `/team/${player.team.slug}` : "/"}
          label={fromMatch ? "Back to Box Score" : player.team ? `Back to ${player.team.name}` : "Back"}
        />

        {/* ═══ HERO — the athlete's official identity card ═══════════════════
            Club-colour atmosphere, oversized faded crest, ghost jersey number.
            Everything above the fold answers: who is this, who do they play
            for, and how good are they right now. */}
        <section className="fx-rise relative overflow-hidden rounded-3xl border border-white/10 shadow-2xl">
          {/* Team-colour wash → charcoal. Dark floor is non-negotiable: the
              overlay keeps white text readable whatever colour the club picked. */}
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background: `linear-gradient(155deg, ${primary}66 0%, ${primary}24 34%, rgba(13,14,16,0.94) 72%), #0D0E10`,
            }}
          />
          {/* Blurred club-colour lighting */}
          <div
            aria-hidden
            className="absolute -top-24 -left-16 h-72 w-72 rounded-full blur-3xl opacity-30"
            style={{ backgroundColor: primary }}
          />
          <div
            aria-hidden
            className="absolute -bottom-28 -right-10 h-64 w-64 rounded-full blur-3xl opacity-20"
            style={{ backgroundColor: secondary }}
          />
          {/* Faded oversized crest */}
          {team?.logo_url && (
            <div aria-hidden className="absolute -right-8 -top-6 h-52 w-52 opacity-[0.07] sm:h-64 sm:w-64">
              <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="256px" />
            </div>
          )}
          {/* Ghost jersey number */}
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-5 right-3 select-none text-[6.5rem] font-black italic leading-none tracking-tighter text-white/[0.05] sm:text-[9rem]"
          >
            {player.jersey_number ?? "00"}
          </span>

          <div className="relative p-5 sm:p-8">
            {/* Competition eyebrow */}
            <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1">
              {heroBlock?.leagueName && (
                <>
                  <span className="fx-label-sm text-zinc-300">{heroBlock.leagueName}</span>
                  <span aria-hidden className="fx-dot" />
                </>
              )}
              <span className="fx-label-sm">{heroBlock?.sportName ?? "Athlete"}</span>
              <span
                className={`fx-badge ml-auto ${
                  isAlumni ? "bg-white/10 text-zinc-300" : "bg-fenrix-volt/15 text-fenrix-volt"
                }`}
              >
                {isAlumni ? "Alumni" : "Active Roster"}
              </span>
            </div>

            <div className="flex items-start gap-3 min-[390px]:gap-4 sm:gap-7">
              {/* Player photo — the page's protagonist */}
              {player.photo_url ? (
                <div className="relative h-[104px] w-[104px] shrink-0 overflow-hidden rounded-2xl bg-zinc-900 shadow-2xl ring-2 ring-white/15 min-[390px]:h-32 min-[390px]:w-32 sm:h-44 sm:w-44">
                  <RemoteImage src={player.photo_url} alt={player.name} className="object-cover" sizes="(min-width: 640px) 176px, (min-width: 390px) 128px, 104px" />
                </div>
              ) : (
                <div
                  className="grid h-[104px] w-[104px] shrink-0 place-items-center rounded-2xl shadow-2xl ring-2 ring-white/15 min-[390px]:h-32 min-[390px]:w-32 sm:h-44 sm:w-44"
                  style={{ background: `linear-gradient(160deg, ${primary}40, #131417)` }}
                >
                  <span className="text-4xl font-black italic tracking-tighter text-white/80 sm:text-6xl">
                    {player.jersey_number ?? "00"}
                  </span>
                </div>
              )}

              <div className="min-w-0 flex-1 pt-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-black italic tabular-nums text-fenrix-volt sm:text-base">
                    #{player.jersey_number ?? "00"}
                  </span>
                  {blocks.length > 1 && (
                    <span className="fx-badge bg-fenrix-volt/10 text-fenrix-volt">
                      <Trophy className="h-2.5 w-2.5" /> Multi-Sport
                    </span>
                  )}
                </div>
                <h1 className="mt-0.5 break-words text-2xl font-black uppercase leading-[1.05] tracking-tight text-white sm:text-4xl">
                  {player.name}
                </h1>

                {/* Club identity line */}
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  {team?.logo_url && (
                    <span className="relative inline-block h-5 w-5 shrink-0">
                      <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="20px" />
                    </span>
                  )}
                  <span className="text-sm font-bold text-zinc-100">{team?.name || "Independent"}</span>
                  <span aria-hidden className="fx-dot" />
                  <span className="text-sm font-semibold text-fenrix-volt">
                    {player.position || "Athlete"}
                    {player.secondary_position ? ` / ${player.secondary_position}` : ""}
                  </span>
                  {player.squad_role === "captain" && (
                    <span className="fx-badge bg-amber-400/15 text-amber-300">
                      <Shield className="h-2.5 w-2.5" /> Captain
                    </span>
                  )}
                  {player.squad_role === "vice_captain" && (
                    <span className="fx-badge bg-white/10 text-zinc-200">
                      <Shield className="h-2.5 w-2.5" /> Vice-Captain
                    </span>
                  )}
                </div>

                <div className="mt-3 hidden sm:block">
                  <FollowButton entityType="player" entityId={player.id} followLabel="Follow Player" />
                </div>
              </div>
            </div>

            <div className="mt-4 sm:hidden">
              <FollowButton entityType="player" entityId={player.id} followLabel="Follow Player" />
            </div>

            {/* Hero ribbon — rating first, then the headline metric */}
            <div className="mt-5 flex items-stretch gap-3 rounded-2xl border border-white/10 bg-black/30 px-4 py-3 backdrop-blur-xl sm:gap-5 sm:px-6">
              {heroRating != null && (
                <>
                  <div className="flex min-w-0 flex-col justify-center">
                    <span className="fx-label-sm">Avg Rating</span>
                    <span className={`mt-0.5 flex items-center gap-1 text-2xl font-black tabular-nums leading-none sm:text-3xl ${RATING_TEXT[ratingTone(heroRating)]}`}>
                      <Star className="h-4 w-4 fill-current sm:h-5 sm:w-5" />
                      {heroRating.toFixed(1)}
                    </span>
                  </div>
                  <div className="fx-rule-y" />
                </>
              )}
              {heroHeadline && (
                <div className="flex min-w-0 flex-col justify-center">
                  <span className="fx-label-sm">{heroHeadline.label}</span>
                  <span className="mt-0.5 text-2xl font-black tabular-nums leading-none text-white sm:text-3xl">
                    {heroHeadline.value}
                  </span>
                </div>
              )}
              {heroBlock && heroBlock.appearances > 0 && (
                <>
                  <div className="fx-rule-y" />
                  <div className="flex min-w-0 flex-col justify-center">
                    <span className="fx-label-sm">Apps</span>
                    <span className="mt-0.5 text-2xl font-black tabular-nums leading-none text-zinc-200 sm:text-3xl">
                      {heroBlock.appearances}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* ═══ SECONDARY FACTS — kept out of the hero on purpose ═════════════
            Future athlete-card fields (preferred foot, nationality, course,
            year of study) slot in here as soon as the roster records them. */}
        {(player.height_cm || player.secondary_position || player.squad_role) && (
          <section className="fx-rise fx-delay-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <HeroFact label="Position" value={player.position || "—"} />
            {player.secondary_position && <HeroFact label="Also Plays" value={player.secondary_position} />}
            {player.height_cm ? <HeroFact label="Height" value={`${player.height_cm} cm`} /> : null}
            {player.squad_role && (
              <HeroFact label="Squad Role" value={player.squad_role === "captain" ? "Captain" : "Vice-Captain"} />
            )}
          </section>
        )}

        {/* Sport-specific performance, form, awards, team connection, matches */}
        {stats === null ? (
          <MatchRetry message="Player stats are temporarily unavailable." />
        ) : (
          <PlayerStatsTabs blocks={blocks} />
        )}

        {/* Future modules (heat maps, shot maps, passing network, radar,
            career stats, season comparison, scouting report, media gallery)
            mount below the tabs as they ship — the vertical rhythm above is
            already final. */}
      </div>
    </div>
  );
}

function HeroFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="fx-surface px-3.5 py-3">
      <span className="fx-label-sm block">{label}</span>
      <span className="mt-0.5 block truncate text-sm font-bold text-zinc-100">{value}</span>
    </div>
  );
}
