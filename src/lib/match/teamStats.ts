/**
 * Team-level match statistics — pure, derived from the existing event ledger.
 *
 * The box score already aggregates PER PLAYER via computeSingleGameStats. That
 * is not enough for a team comparison board, for two reasons:
 *
 *   1. Some football events carry NO player at all (corner, free_kick are
 *      configured `requires_player: false`), so summing the roster misses them
 *      entirely. Those need a direct team_id count off the ledger.
 *   2. Goals must come from the match row, not the sum of player goals — an
 *      own goal is logged against the scoring player's own team but credits the
 *      opponent on the scoreboard, so the player-sum undercounts the team that
 *      benefited.
 *
 * Nothing here invents a statistic. A metric Fenrix does not record is returned
 * as `null` with a `todo` note, and the UI renders it as an explicit
 * "not tracked yet" row rather than a zero that looks like real data.
 */

import type { Match, MatchEvent, MatchLineup, Player, Sport } from "@/lib/supabase/types";
import {
  computeSingleGameStats,
  totalRebounds,
  pct,
  effectiveFgPct,
  trueShootingPct,
  scoreValueFor,
  EMPTY_GAME_STATS,
  type SingleGameStats,
} from "@/lib/utils/singleGameStats";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";

/** Restricted Area + the three low-post/middle-paint sectors (see courtZones). */
const PAINT_ZONES = new Set([0, 1, 2, 3]);

/** One comparison row. `null` values mean "Fenrix does not record this yet". */
export type TeamStatRow = {
  label: string;
  home: number | null;
  away: number | null;
  format?: "num" | "pct";
  /** Lower is better (fouls, turnovers) — flips which side is highlighted. */
  invert?: boolean;
  /** Secondary text under the value, e.g. made/attempted behind a percentage. */
  homeDetail?: string;
  awayDetail?: string;
  /** Present only on untracked metrics; explains what is missing. */
  todo?: string;
};

export type TeamStatGroup = { title: string; rows: TeamStatRow[] };

/** Sum one team's per-player stat lines. Player-attributed events only. */
export function sumRosterStats(
  roster: Player[],
  events: MatchEvent[],
  sport: Sport
): SingleGameStats {
  const totals = { ...EMPTY_GAME_STATS };
  for (const player of roster) {
    const s = computeSingleGameStats(player.id, events, sport);
    (Object.keys(totals) as (keyof SingleGameStats)[]).forEach((k) => {
      totals[k] += s[k];
    });
  }
  return totals;
}

/**
 * Count ledger rows of the given types belonging to a team, regardless of
 * whether they name a player. This is the only way to reach corners, free
 * kicks and other team-level events.
 */
export function countTeamEvents(
  events: MatchEvent[],
  teamId: string | undefined,
  types: readonly string[]
): number {
  if (!teamId) return 0;
  const wanted = new Set(types);
  let n = 0;
  for (const e of events) {
    if (e.voided_at) continue;
    if (e.team_id !== teamId) continue;
    if (wanted.has(e.event_type)) n++;
  }
  return n;
}

function hasAnyZoneData(events: MatchEvent[]): boolean {
  return events.some((e) => {
    if (e.voided_at) return false;
    const zone = (e.details as { zone?: number } | null)?.zone;
    return zone !== undefined && zone !== null;
  });
}

/** Points scored from inside the paint. Needs live zone capture to exist. */
export function pointsInPaint(events: MatchEvent[], teamId: string | undefined): number {
  if (!teamId) return 0;
  let pts = 0;
  for (const ev of events) {
    if (ev.voided_at) continue;
    if (ev.team_id !== teamId) continue;
    if (ev.event_type !== "points_2") continue;
    const zone = (ev.details as { zone?: number } | null)?.zone;
    if (zone !== undefined && zone !== null && PAINT_ZONES.has(zone)) pts += 2;
  }
  return pts;
}

/**
 * Points scored by players who were NOT in the submitted starting five.
 * Returns null when that team submitted no lineup — without a starting five
 * there is no bench to measure against, and guessing would fabricate the stat.
 */
export function benchPoints(
  events: MatchEvent[],
  sport: Sport,
  teamId: string | undefined,
  lineups: MatchLineup[]
): number | null {
  if (!teamId) return null;
  const starters = new Set(
    lineups.filter((l) => l.team_id === teamId && l.submitted_at && l.is_starter).map((l) => l.player_id)
  );
  if (starters.size === 0) return null;

  let pts = 0;
  for (const ev of events) {
    if (ev.voided_at) continue;
    if (ev.team_id !== teamId || !ev.player_id) continue;
    if (starters.has(ev.player_id)) continue;
    pts += scoreValueFor(sport, ev.event_type);
  }
  return pts;
}

// ── Lead progression ────────────────────────────────────────────────────────

export type LeadProgression = {
  largestLeadHome: number;
  largestLeadAway: number;
  leadChanges: number;
  timesTied: number;
};

/**
 * Replays the scoring events in canonical order and tracks how the lead moved.
 *
 * Both counters follow the FIBA/NBA box-score convention:
 *   • `timesTied` counts the moments the score BECAME level during play. The
 *     0–0 start is not one of them.
 *   • `leadChanges` counts how often the team in front changed from one side
 *     to the other. Crucially that includes going through a tie — 1–0, 1–1,
 *     1–2 is ONE lead change, because the lead passed from home to away. The
 *     first team to score is not a lead change: nobody led before them.
 */
export function computeLeadProgression(
  events: MatchEvent[],
  sport: Sport,
  homeTeamId: string,
  awayTeamId: string
): LeadProgression {
  const chronological = reconcileMatchEvents(events, "asc").filter((e) => !e.voided_at);

  let home = 0;
  let away = 0;
  let largestLeadHome = 0;
  let largestLeadAway = 0;
  let leadChanges = 0;
  let timesTied = 0;
  // -1 away in front, 0 level, 1 home in front. Starts level at 0–0.
  let leader = 0;
  // The last side that actually held a lead, so a lead passing THROUGH a tie
  // still registers as one change rather than being swallowed by the level score.
  let lastLeader = 0;

  for (const ev of chronological) {
    const value = scoreValueFor(sport, ev.event_type);
    if (value === 0 || !ev.team_id) continue;

    // Own goals are logged against the conceding side but credit the opponent.
    const isHome = ev.team_id === homeTeamId;
    const isAway = ev.team_id === awayTeamId;
    const creditsHome = ev.event_type === "own_goal" ? isAway : isHome;
    const creditsAway = ev.event_type === "own_goal" ? isHome : isAway;
    if (creditsHome) home += value;
    else if (creditsAway) away += value;
    else continue;

    largestLeadHome = Math.max(largestLeadHome, home - away);
    largestLeadAway = Math.max(largestLeadAway, away - home);

    const next = home > away ? 1 : away > home ? -1 : 0;
    if (next === 0) {
      if (leader !== 0) timesTied++;
    } else {
      if (lastLeader !== 0 && next !== lastLeader) leadChanges++;
      lastLeader = next;
    }
    leader = next;
  }

  return { largestLeadHome, largestLeadAway, leadChanges, timesTied };
}

/** Team fouls per period, for the FIBA-style fouls-by-quarter strip. */
export function foulsByPeriod(
  events: MatchEvent[],
  teamId: string | undefined,
  foulTypes: readonly string[],
  periods: number[]
): Record<number, number> {
  const out: Record<number, number> = {};
  for (const p of periods) out[p] = 0;
  if (!teamId) return out;
  const wanted = new Set(foulTypes);
  for (const e of events) {
    if (e.voided_at) continue;
    if (e.team_id !== teamId) continue;
    if (!wanted.has(e.event_type)) continue;
    const p = e.period ?? 1;
    if (p in out) out[p]++;
  }
  return out;
}

// ── Football ────────────────────────────────────────────────────────────────

export function buildFootballStatGroups(input: {
  events: MatchEvent[];
  sport: Sport;
  match?: Match;
  homeRoster: Player[];
  awayRoster: Player[];
  homeTeamId?: string;
  awayTeamId?: string;
}): TeamStatGroup[] {
  const { events, sport, match, homeRoster, awayRoster, homeTeamId, awayTeamId } = input;
  const h = sumRosterStats(homeRoster, events, sport);
  const a = sumRosterStats(awayRoster, events, sport);

  // The scoreboard is authoritative for goals: it already accounts for own
  // goals crediting the opposite side, which a roster sum cannot.
  const homeGoals = match?.home_score ?? h.score;
  const awayGoals = match?.away_score ?? a.score;

  const teamCount = (types: readonly string[]) => ({
    home: countTeamEvents(events, homeTeamId, types),
    away: countTeamEvents(events, awayTeamId, types),
  });
  const offside = teamCount(["offside"]);
  const corner = teamCount(["corner"]);
  const freeKick = teamCount(["free_kick"]);

  return [
    {
      title: "Attacking",
      rows: [
        { label: "Goals", home: homeGoals, away: awayGoals },
        { label: "Shots", home: h.shots, away: a.shots },
        { label: "Shots on Target", home: h.shotsOnTarget, away: a.shotsOnTarget },
        { label: "Shots Off Target", home: h.shotsOffTarget, away: a.shotsOffTarget },
        { label: "Blocked Shots", home: h.shotsBlocked, away: a.shotsBlocked },
        { label: "Assists", home: h.assists, away: a.assists },
        {
          label: "Big Chances",
          home: null,
          away: null,
          todo: "No big-chance event type — the scorer has no way to flag one yet.",
        },
      ],
    },
    {
      title: "Possession",
      rows: [
        {
          label: "Possession %",
          home: null,
          away: null,
          todo: "Requires continuous possession timing, which the event ledger does not capture.",
        },
        {
          label: "Pass Accuracy",
          home: null,
          away: null,
          todo: "Passes are not recorded — only shots, defensive actions and set pieces are.",
        },
      ],
    },
    {
      title: "Defensive",
      rows: [
        { label: "Tackles", home: h.tackles, away: a.tackles },
        { label: "Interceptions", home: h.interceptions, away: a.interceptions },
        { label: "Clearances", home: h.clearances, away: a.clearances },
        { label: "Saves", home: h.saves, away: a.saves },
      ],
    },
    {
      title: "Discipline & Set Pieces",
      rows: [
        {
          label: "Fouls",
          home: null,
          away: null,
          // Football's configured types stop at cards — `foul` exists only in
          // basketball, so a football "Fouls" row would just be cards again.
          todo: "Football records cards, not the fouls that caused them.",
        },
        { label: "Yellow Cards", home: h.yellowCards, away: a.yellowCards, invert: true },
        { label: "Red Cards", home: h.redCards, away: a.redCards, invert: true },
        { label: "Offsides", home: offside.home, away: offside.away, invert: true },
        { label: "Corners", home: corner.home, away: corner.away },
        { label: "Free Kicks", home: freeKick.home, away: freeKick.away },
      ],
    },
  ];
}

// ── Basketball ──────────────────────────────────────────────────────────────

export function buildBasketballStatGroups(input: {
  events: MatchEvent[];
  sport: Sport;
  match?: Match;
  homeRoster: Player[];
  awayRoster: Player[];
  homeTeamId?: string;
  awayTeamId?: string;
  lineups?: MatchLineup[];
}): TeamStatGroup[] {
  const { events, sport, match, homeRoster, awayRoster, homeTeamId, awayTeamId, lineups = [] } = input;
  const h = sumRosterStats(homeRoster, events, sport);
  const a = sumRosterStats(awayRoster, events, sport);

  const zoneData = hasAnyZoneData(events);
  const homePaint = zoneData ? pointsInPaint(events, homeTeamId) : null;
  const awayPaint = zoneData ? pointsInPaint(events, awayTeamId) : null;

  const homeBench = benchPoints(events, sport, homeTeamId, lineups);
  const awayBench = benchPoints(events, sport, awayTeamId, lineups);

  // The console currently logs a single unclassified `rebound`. Only surface
  // the offensive/defensive split once rows carrying it actually exist.
  const splitRebounds = h.reboundsOff + h.reboundsDef + a.reboundsOff + a.reboundsDef > 0;

  const twoMadeH = h.fgMade - h.threeMade;
  const twoMadeA = a.fgMade - a.threeMade;
  const twoAttH = h.fgAttempted - h.threeAttempted;
  const twoAttA = a.fgAttempted - a.threeAttempted;

  const groups: TeamStatGroup[] = [
    {
      title: "Scoring",
      rows: [
        { label: "Points", home: match?.home_score ?? h.score, away: match?.away_score ?? a.score },
        {
          label: "Field Goal %",
          home: pct(h.fgMade, h.fgAttempted),
          away: pct(a.fgMade, a.fgAttempted),
          format: "pct",
          homeDetail: `${h.fgMade}/${h.fgAttempted}`,
          awayDetail: `${a.fgMade}/${a.fgAttempted}`,
        },
        {
          label: "2PT %",
          home: pct(twoMadeH, twoAttH),
          away: pct(twoMadeA, twoAttA),
          format: "pct",
          homeDetail: `${twoMadeH}/${twoAttH}`,
          awayDetail: `${twoMadeA}/${twoAttA}`,
        },
        {
          label: "3PT %",
          home: pct(h.threeMade, h.threeAttempted),
          away: pct(a.threeMade, a.threeAttempted),
          format: "pct",
          homeDetail: `${h.threeMade}/${h.threeAttempted}`,
          awayDetail: `${a.threeMade}/${a.threeAttempted}`,
        },
        {
          label: "Free Throw %",
          home: pct(h.ftMade, h.ftAttempted),
          away: pct(a.ftMade, a.ftAttempted),
          format: "pct",
          homeDetail: `${h.ftMade}/${h.ftAttempted}`,
          awayDetail: `${a.ftMade}/${a.ftAttempted}`,
        },
      ],
    },
    {
      // Advanced shooting efficiency (audit L2): both are pure derivations of
      // the shot ledger — no new event type — so they surface as real rows and
      // drop out (via the null convention) only when a side took no attempts.
      title: "Shooting Efficiency",
      rows: [
        {
          label: "Effective FG %",
          home: effectiveFgPct(h),
          away: effectiveFgPct(a),
          format: "pct",
          homeDetail: `${h.fgMade}/${h.fgAttempted}, ${h.threeMade} 3PM`,
          awayDetail: `${a.fgMade}/${a.fgAttempted}, ${a.threeMade} 3PM`,
        },
        {
          label: "True Shooting %",
          home: trueShootingPct(h),
          away: trueShootingPct(a),
          format: "pct",
          homeDetail: `${h.score} pts`,
          awayDetail: `${a.score} pts`,
        },
      ],
    },
    {
      title: "Rebounding",
      rows: [
        ...(splitRebounds
          ? [
              { label: "Offensive Rebounds", home: h.reboundsOff, away: a.reboundsOff },
              { label: "Defensive Rebounds", home: h.reboundsDef, away: a.reboundsDef },
            ]
          : [
              {
                label: "Off / Def Split",
                home: null,
                away: null,
                todo: "The console logs one unclassified rebound button, so there is no O/D split.",
              },
            ]),
        { label: "Total Rebounds", home: totalRebounds(h), away: totalRebounds(a) },
      ],
    },
    {
      title: "Playmaking",
      rows: [
        { label: "Assists", home: h.assists, away: a.assists },
        { label: "Steals", home: h.steals, away: a.steals },
        { label: "Blocks", home: h.blocks, away: a.blocks },
        { label: "Turnovers", home: h.turnovers, away: a.turnovers, invert: true },
      ],
    },
    {
      title: "Scoring Breakdown",
      rows: [
        homePaint !== null && awayPaint !== null
          ? { label: "Points in the Paint", home: homePaint, away: awayPaint }
          : {
              label: "Points in the Paint",
              home: null,
              away: null,
              todo: "No shot locations captured in this game — the scorer skipped the zone map.",
            },
        homeBench !== null && awayBench !== null
          ? { label: "Bench Points", home: homeBench, away: awayBench }
          : {
              label: "Bench Points",
              home: null,
              away: null,
              todo: "Needs a submitted starting five for both teams to know who the bench is.",
            },
        {
          label: "Fast Break Points",
          home: null,
          away: null,
          todo: "Transition possessions are not flagged when a basket is recorded.",
        },
        {
          label: "Second Chance Points",
          home: null,
          away: null,
          todo: "Requires linking a basket to a preceding offensive rebound.",
        },
      ],
    },
    {
      title: "Discipline",
      rows: [
        {
          label: "Team Fouls",
          home: countTeamEvents(events, homeTeamId, ["foul"]),
          away: countTeamEvents(events, awayTeamId, ["foul"]),
          invert: true,
        },
        {
          label: "Technical Fouls",
          home: countTeamEvents(events, homeTeamId, ["technical_foul"]),
          away: countTeamEvents(events, awayTeamId, ["technical_foul"]),
          invert: true,
        },
      ],
    },
  ];

  return groups;
}

// ── Volleyball ──────────────────────────────────────────────────────────────

/**
 * Team comparison for volleyball, derived from the same terminal-action ledger
 * the dedicated console writes and `lib/volleyball/stats.ts` already reads.
 *
 * Until now the volleyball Match Centre rendered exactly two rows (Points and
 * Blocks) while the console was faithfully recording kills, aces, digs, block
 * assists and every error class — the data existed and simply had nowhere to
 * surface. This is that surface.
 *
 * Efficiency figures carry the same caveat documented on the stats library:
 * Fenrix logs rally-ending touches, not every contact, so hitting % is
 * (kills − attack errors) / (kills + attack errors) rather than over all
 * attempts. That reads slightly high against full DataVolley and is labelled
 * as terminal-only rather than quietly presented as the standard metric.
 */
export function buildVolleyballStatGroups(input: {
  events: MatchEvent[];
  homeRoster: Player[];
  awayRoster: Player[];
  homeTeamId?: string;
  awayTeamId?: string;
  match?: Match;
}): TeamStatGroup[] {
  const { events, homeTeamId, awayTeamId, match } = input;

  const count = (teamId: string | undefined, types: readonly string[]) =>
    countTeamEvents(events, teamId, types);

  const side = (teamId: string | undefined) => {
    const kills = count(teamId, ["kill"]);
    const aces = count(teamId, ["ace"]);
    const blocks = count(teamId, ["block"]);
    const attackErrors = count(teamId, ["attack_error"]);
    const serviceErrors = count(teamId, ["service_error"]);
    const receptionErrors = count(teamId, ["reception_error"]);
    const handlingErrors = count(teamId, [
      "ball_handling_error",
      "net_fault",
      "foot_fault",
      "double_contact",
    ]);
    const attempts = kills + attackErrors;
    const serves = aces + serviceErrors;
    return {
      kills,
      aces,
      blocks,
      blockAssists: count(teamId, ["block_assist"]),
      digs: count(teamId, ["dig"]),
      assists: count(teamId, ["assist"]),
      attackErrors,
      serviceErrors,
      receptionErrors,
      handlingErrors,
      // Attack points are the three ways a rally is won outright.
      attackPoints: kills + aces + blocks,
      hittingPct: attempts > 0 ? ((kills - attackErrors) / attempts) * 100 : null,
      servePct: serves > 0 ? (aces / serves) * 100 : null,
      totalErrors: attackErrors + serviceErrors + receptionErrors + handlingErrors,
    };
  };

  const h = side(homeTeamId);
  const a = side(awayTeamId);

  // Sets won live on the match row (the score trigger short-circuits for
  // volleyball), so the scoreboard stays authoritative for them.
  const homeSets = match?.home_score ?? null;
  const awaySets = match?.away_score ?? null;

  return [
    {
      title: "Match",
      rows: [
        { label: "Sets Won", home: homeSets, away: awaySets },
        { label: "Points Won on Attack", home: h.attackPoints, away: a.attackPoints },
      ],
    },
    {
      title: "Attack",
      rows: [
        { label: "Kills", home: h.kills, away: a.kills },
        { label: "Attack Errors", home: h.attackErrors, away: a.attackErrors, invert: true },
        {
          label: "Hitting % (terminal)",
          home: h.hittingPct,
          away: a.hittingPct,
          format: "pct",
          homeDetail: `${h.kills}K / ${h.attackErrors}E`,
          awayDetail: `${a.kills}K / ${a.attackErrors}E`,
        },
        {
          label: "Total Attempts",
          home: null,
          away: null,
          todo: "Only rally-ending touches are logged, so non-terminal attacks aren't counted.",
        },
      ],
    },
    {
      title: "Serve & Receive",
      rows: [
        { label: "Aces", home: h.aces, away: a.aces },
        { label: "Service Errors", home: h.serviceErrors, away: a.serviceErrors, invert: true },
        {
          label: "Serve % (terminal)",
          home: h.servePct,
          away: a.servePct,
          format: "pct",
          homeDetail: `${h.aces} ace / ${h.serviceErrors} err`,
          awayDetail: `${a.aces} ace / ${a.serviceErrors} err`,
        },
        { label: "Reception Errors", home: h.receptionErrors, away: a.receptionErrors, invert: true },
        {
          label: "Reception Grade",
          home: null,
          away: null,
          todo: "Passes aren't graded 0–3 by the console, only errors are recorded.",
        },
      ],
    },
    {
      title: "Block & Defence",
      rows: [
        { label: "Blocks", home: h.blocks, away: a.blocks },
        { label: "Block Assists", home: h.blockAssists, away: a.blockAssists },
        { label: "Digs", home: h.digs, away: a.digs },
        { label: "Set Assists", home: h.assists, away: a.assists },
      ],
    },
    {
      title: "Errors",
      rows: [
        { label: "Handling / Net / Foot Faults", home: h.handlingErrors, away: a.handlingErrors, invert: true },
        { label: "Total Errors", home: h.totalErrors, away: a.totalErrors, invert: true },
      ],
    },
  ];
}
