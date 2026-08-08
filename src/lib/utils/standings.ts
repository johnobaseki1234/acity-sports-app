import type { Match, Season, Standing, Team } from "@/lib/supabase/types";
import { resultForTeam } from "@/lib/utils/matchResult";

type TeamStanding = Standing & {
  points_for: number;
  points_against: number;
  /** Wins as a share of games played. Basketball ranks on this, not points. */
  win_pct: number;
};

/**
 * Ordering criteria a competition can apply, in sequence, to separate teams.
 *
 * Fenrix previously hardcoded points → wins → goal difference → goals for →
 * alphabetical. Alphabetical is not a tiebreaker, it is a coin toss with extra
 * steps, and in a 6-team double round-robin (ACPL's and AFA's exact shape)
 * teams finishing level on points is the expected case, not an edge case.
 *
 * Every serious competition also resolves level teams on their meetings first.
 * `head_to_head` implements the real FIFA/UEFA rule — a mini-league among the
 * tied teams only — not the naive two-team version, so a three-way tie is
 * resolved correctly.
 */
export type TiebreakerKey =
  | "points"
  | "win_pct"
  | "wins"
  | "head_to_head"
  | "goal_diff"
  | "goals_for"
  | "goals_against"
  | "disciplinary";

/** Points-based competitions (football, volleyball leagues). */
export const DEFAULT_POINTS_TIEBREAKERS: TiebreakerKey[] = [
  "points",
  "head_to_head",
  "goal_diff",
  "goals_for",
  "wins",
];

/**
 * Basketball has no draws and is ranked on win percentage, not points — which
 * is the whole reason "games behind" exists as a concept. Ranking basketball by
 * points is only equivalent when every team has played the same number of
 * games; the moment one fixture is postponed (guaranteed, over a season) a
 * points sort puts the wrong team on top.
 */
export const DEFAULT_WIN_PCT_TIEBREAKERS: TiebreakerKey[] = [
  "win_pct",
  "head_to_head",
  "goal_diff",
  "wins",
];

type ConfigWithTiebreakers = { tiebreakers?: unknown };

const VALID_KEYS = new Set<string>([
  "points",
  "win_pct",
  "wins",
  "head_to_head",
  "goal_diff",
  "goals_for",
  "goals_against",
  "disciplinary",
]);

/**
 * Reads the tiebreaker chain off a season's `standings_config`, tolerating
 * hand-edited JSON: anything malformed falls back to the sport default rather
 * than throwing or silently producing a nonsense order.
 *
 * `standings_config` is already JSONB, so configuring this needs no migration.
 */
export function tiebreakersFor(
  config: ConfigWithTiebreakers | null | undefined,
  sportSlug?: string | null
): TiebreakerKey[] {
  const fallback =
    sportSlug === "basketball" ? DEFAULT_WIN_PCT_TIEBREAKERS : DEFAULT_POINTS_TIEBREAKERS;

  const raw = config?.tiebreakers;
  if (!Array.isArray(raw)) return fallback;

  const cleaned = raw.filter(
    (k): k is TiebreakerKey => typeof k === "string" && VALID_KEYS.has(k)
  );
  // De-duplicate while preserving order — a repeated key is a no-op anyway,
  // but it would make the legend confusing.
  const seen = new Set<TiebreakerKey>();
  const out = cleaned.filter((k) => (seen.has(k) ? false : (seen.add(k), true)));

  return out.length > 0 ? out : fallback;
}

export type ComputeStandingsInput = {
  teams: Team[];
  matches: Match[];
  season: Season;
  /** Overrides `season.sport?.slug` when the caller did not join the sport. */
  sportSlug?: string | null;
  /**
   * Cards-derived penalty points per team, lowest is best. Only consulted by
   * the `disciplinary` tiebreaker. Omitted by every caller today — cards live
   * in `match_events`, which the standings pages do not load — so the
   * criterion is a documented no-op rather than a silently wrong zero.
   */
  disciplinaryPoints?: Record<string, number>;
};

export function computeStandings(input: ComputeStandingsInput): TeamStanding[] {
  const { teams, matches, season, disciplinaryPoints } = input;
  const config = season.standings_config;
  const sportSlug = input.sportSlug ?? season.sport?.slug ?? null;

  const finished = matches.filter((m) => m.status === "finished");
  const table = buildRows(teams, finished, config);
  for (const row of table.values()) row.season_id = season.id;
  const chain = tiebreakersFor(config as ConfigWithTiebreakers, sportSlug);

  return rankGroup([...table.values()], {
    matches: finished,
    config,
    chain,
    disciplinaryPoints,
  });
}

/** Aggregates a set of matches into one row per team. */
function buildRows(
  teams: Team[],
  finished: Match[],
  config: Season["standings_config"]
): Map<string, TeamStanding> {
  const table = new Map<string, TeamStanding>();

  for (const team of teams) {
    table.set(team.id, {
      season_id: "",
      team_id: team.id,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goals_for: 0,
      goals_against: 0,
      goal_diff: 0,
      points: 0,
      points_for: 0,
      points_against: 0,
      win_pct: 0,
      team,
    });
  }

  for (const match of finished) {
    const home = table.get(match.home_team_id);
    const away = table.get(match.away_team_id);
    if (!home || !away) continue;
    applyResult(home, match.home_score, match.away_score, resultForTeam(match, match.home_team_id), config);
    applyResult(away, match.away_score, match.home_score, resultForTeam(match, match.away_team_id), config);
  }

  return table;
}

function applyResult(
  row: TeamStanding,
  scoreFor: number,
  scoreAgainst: number,
  result: "W" | "D" | "L",
  config: Season["standings_config"]
) {
  row.played += 1;
  row.goals_for += scoreFor;
  row.goals_against += scoreAgainst;
  row.points_for = row.goals_for;
  row.points_against = row.goals_against;
  row.goal_diff = row.goals_for - row.goals_against;

  if (result === "W") {
    row.won += 1;
    row.points += config.points_win;
  } else if (result === "L") {
    row.lost += 1;
    row.points += config.points_loss;
  } else {
    row.drawn += 1;
    row.points += config.points_draw;
  }

  row.win_pct = row.played > 0 ? row.won / row.played : 0;
}

type RankContext = {
  matches: Match[];
  config: Season["standings_config"];
  chain: TiebreakerKey[];
  disciplinaryPoints?: Record<string, number>;
};

/** Higher is better for every key except `disciplinary`. */
function scalarFor(row: TeamStanding, key: TiebreakerKey, ctx: RankContext): number {
  switch (key) {
    case "points":
      return row.points;
    case "win_pct":
      return row.win_pct;
    case "wins":
      return row.won;
    case "goal_diff":
      return row.goal_diff;
    case "goals_for":
      return row.goals_for;
    case "goals_against":
      return -row.goals_against; // fewer conceded ranks higher
    case "disciplinary":
      return -(ctx.disciplinaryPoints?.[row.team_id] ?? 0); // fewer points ranks higher
    default:
      return 0;
  }
}

/**
 * Orders one group of teams that are level on everything checked so far.
 *
 * Applies the head of the chain, splits the result into sub-groups that are
 * still level, and recurses with the remainder of the chain. Anything still
 * tied once the chain is exhausted falls back to team name — explicitly last,
 * and only ever as a stable presentation order, never as a sporting decision.
 */
function rankGroup(rows: TeamStanding[], ctx: RankContext): TeamStanding[] {
  if (rows.length <= 1) return rows;
  if (ctx.chain.length === 0) {
    return [...rows].sort((a, b) => (a.team?.name ?? "").localeCompare(b.team?.name ?? ""));
  }

  const [key, ...rest] = ctx.chain;
  const restCtx: RankContext = { ...ctx, chain: rest };

  if (key === "head_to_head") {
    // A mini-league of ONLY the matches played between the tied teams. This is
    // the real rule: with three teams level, what matters is how they did
    // against each other, not against the rest of the division.
    const ids = new Set(rows.map((r) => r.team_id));
    // A head-to-head sub-table cannot separate teams that never met, and with
    // an incomplete group it can be actively misleading — skip to the next
    // criterion instead of inventing an order.
    const among = ctx.matches.filter(
      (m) => ids.has(m.home_team_id) && ids.has(m.away_team_id)
    );
    if (among.length === 0) return rankGroup(rows, restCtx);

    const mini = buildRows(
      rows.map((r) => r.team!).filter(Boolean),
      among,
      ctx.config
    );
    const miniKey = (r: TeamStanding) => {
      const m = mini.get(r.team_id);
      if (!m) return [0, 0, 0] as const;
      return [m.points, m.goal_diff, m.goals_for] as const;
    };

    const sorted = [...rows].sort((a, b) => {
      const [ap, ad, af] = miniKey(a);
      const [bp, bd, bf] = miniKey(b);
      return bp - ap || bd - ad || bf - af;
    });
    return splitAndRecurse(sorted, (r) => miniKey(r).join(":"), restCtx);
  }

  const sorted = [...rows].sort((a, b) => scalarFor(b, key, ctx) - scalarFor(a, key, ctx));
  return splitAndRecurse(sorted, (r) => String(scalarFor(r, key, ctx)), restCtx);
}

/** Groups an already-sorted list by equal key, recursing into each tied run. */
function splitAndRecurse(
  sorted: TeamStanding[],
  keyOf: (r: TeamStanding) => string,
  restCtx: RankContext
): TeamStanding[] {
  const out: TeamStanding[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && keyOf(sorted[j]) === keyOf(sorted[i])) j++;
    const run = sorted.slice(i, j);
    out.push(...(run.length > 1 ? rankGroup(run, restCtx) : run));
    i = j;
  }
  return out;
}

/** Human-readable chain for the standings legend ("P → H2H → GD → GF"). */
export function describeTiebreakers(chain: TiebreakerKey[]): string {
  const label: Record<TiebreakerKey, string> = {
    points: "Points",
    win_pct: "Win %",
    wins: "Wins",
    head_to_head: "Head-to-head",
    goal_diff: "Goal difference",
    goals_for: "Goals for",
    goals_against: "Goals against",
    disciplinary: "Disciplinary",
  };
  return chain.map((k) => label[k]).join(" → ");
}
