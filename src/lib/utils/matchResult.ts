import type { Match } from "@/lib/supabase/types";

type MatchResultInput = Pick<
  Match,
  "home_team_id" | "away_team_id" | "home_score" | "away_score" | "home_shootout_score" | "away_shootout_score"
> & {
  home_penalty_score?: number | null;
  away_penalty_score?: number | null;
};

type TeamNameInput = MatchResultInput & {
  home_team?: { name?: string | null; short_name?: string | null } | null;
  away_team?: { name?: string | null; short_name?: string | null } | null;
};

export type ResolvedMatchResult = {
  winnerId: string | null;
  loserId: string | null;
  isDraw: boolean;
  decidedBy: "score" | "penalties" | null;
  shootout: { home: number; away: number } | null;
};

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function getShootoutScore(match: MatchResultInput): { home: number; away: number } | null {
  const home = numberOrNull(match.home_shootout_score ?? match.home_penalty_score);
  const away = numberOrNull(match.away_shootout_score ?? match.away_penalty_score);
  if (home == null || away == null) return null;
  return { home, away };
}

export function resolveMatchResult(match: MatchResultInput): ResolvedMatchResult {
  const home = match.home_score ?? 0;
  const away = match.away_score ?? 0;

  if (home > away) {
    return {
      winnerId: match.home_team_id,
      loserId: match.away_team_id,
      isDraw: false,
      decidedBy: "score",
      shootout: null,
    };
  }
  if (away > home) {
    return {
      winnerId: match.away_team_id,
      loserId: match.home_team_id,
      isDraw: false,
      decidedBy: "score",
      shootout: null,
    };
  }

  const shootout = getShootoutScore(match);
  if (shootout && shootout.home !== shootout.away) {
    const homeWon = shootout.home > shootout.away;
    return {
      winnerId: homeWon ? match.home_team_id : match.away_team_id,
      loserId: homeWon ? match.away_team_id : match.home_team_id,
      isDraw: false,
      decidedBy: "penalties",
      shootout,
    };
  }

  return {
    winnerId: null,
    loserId: null,
    isDraw: true,
    decidedBy: null,
    shootout,
  };
}

export type MatchOutcome = {
  result: "W" | "D" | "L";
  badge: string;
  decidedBy: "score" | "penalties" | null;
};

export function getMatchOutcome(match: MatchResultInput, teamId: string): MatchOutcome {
  const result = resolveMatchResult(match);
  if (result.winnerId === teamId) {
    const isPen = result.decidedBy === "penalties";
    return {
      result: "W",
      badge: isPen ? "W (PEN)" : "W",
      decidedBy: result.decidedBy,
    };
  }
  if (result.loserId === teamId) {
    const isPen = result.decidedBy === "penalties";
    return {
      result: "L",
      badge: isPen ? "L (PEN)" : "L",
      decidedBy: result.decidedBy,
    };
  }
  return {
    result: "D",
    badge: "D",
    decidedBy: null,
  };
}

export function resultForTeam(match: MatchResultInput, teamId: string): "W" | "D" | "L" {
  return getMatchOutcome(match, teamId).result;
}

export function formatMatchScoreline(match: MatchResultInput): string {
  const scoreline = `${match.home_score ?? 0} - ${match.away_score ?? 0}`;
  const shootout = getShootoutScore(match);
  return shootout ? `${scoreline} (${shootout.home} - ${shootout.away} pen)` : scoreline;
}

export function penaltyWinnerText(match: TeamNameInput): string | null {
  const result = resolveMatchResult(match);
  if (result.decidedBy !== "penalties" || !result.shootout) return null;
  const homeWon = result.winnerId === match.home_team_id;
  const team = homeWon ? match.home_team : match.away_team;
  const name = team?.name ?? team?.short_name ?? (homeWon ? "Home" : "Away");
  return `${name} wins [${result.shootout.home}-${result.shootout.away}] on penalties`;
}
