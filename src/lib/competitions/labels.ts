/**
 * Display names + ordering for competition stages.
 *
 * Phase-bt folded cup competitions into their league's own season row, keyed
 * by a `stage` tag on matches/tournament_nodes ('league' | 'cup' | 'super_cup'
 * | 'fa_cup' | 'champions_league'). Each league has its own cup names — ACPL
 * runs the Agha Cup, AFA runs an FA Cup and a Champions League — so a stage
 * label must come from the stage key, never be hardcoded to one league.
 */

import type { CompetitionStage, Match, Season } from "@/lib/supabase/types";

export const STAGE_LABELS: Record<CompetitionStage, string> = {
  league: "League",
  cup: "Agha Cup",
  super_cup: "Super Cup",
  fa_cup: "FA Cup",
  champions_league: "Champions League",
};

/** Stable ordering for stage tabs: knockouts before the season-ending decider. */
const STAGE_ORDER: Record<CompetitionStage, number> = {
  league: 0,
  fa_cup: 1,
  cup: 1,
  champions_league: 2,
  super_cup: 3,
};

export function isCompetitionStage(v: unknown): v is CompetitionStage {
  return typeof v === "string" && v in STAGE_LABELS;
}

export function stageLabel(stage: CompetitionStage): string {
  return STAGE_LABELS[stage];
}

export function stageOrder(stage: CompetitionStage): number {
  return STAGE_ORDER[stage] ?? 9;
}

/** A match's stage, coalescing rows read before the phase-bt migration. */
export function matchStage(match: { stage?: CompetitionStage | null }): CompetitionStage {
  return match.stage ?? "league";
}

/**
 * The competition line a match card shows — "Agha Cup · ACPL Season 1" for a
 * cup-stage match, or just the season name for a regular league fixture.
 * Reproduces exactly what the old child-season names rendered.
 */
export function matchCompetitionName(match: Pick<Match, "stage"> & { season?: { name?: string | null } | null }): string {
  const seasonName = match.season?.name ?? "";
  const stage = matchStage(match);
  if (stage === "league") return seasonName;
  return seasonName ? `${STAGE_LABELS[stage]} · ${seasonName}` : STAGE_LABELS[stage];
}

/**
 * The cup stages a league season runs, from its declared config plus whatever
 * stages already exist on its matches (so a bracket drawn before the config
 * was set still surfaces). Never includes 'league'. Ordered for tab strips.
 */
export function seasonCupStages(
  season: Pick<Season, "standings_config"> | null | undefined,
  matches?: { stage?: CompetitionStage | null }[]
): CompetitionStage[] {
  const found = new Set<CompetitionStage>();
  const declared = (season?.standings_config as { stages?: unknown[] } | null | undefined)?.stages;
  for (const s of declared ?? []) if (isCompetitionStage(s) && s !== "league") found.add(s);
  for (const m of matches ?? []) {
    const s = matchStage(m);
    if (s !== "league") found.add(s);
  }
  return [...found].sort((a, b) => STAGE_ORDER[a] - STAGE_ORDER[b]);
}

// ─── Legacy child-season helpers (pre-phase-bt callers) ──────────────────────

type CompetitionKind = NonNullable<Season["competition_kind"]>;

/** Falls back to the season's own name (minus the " · Parent" suffix) when the
 *  kind is unset, so a stage never renders as another league's competition. */
export function competitionLabel(season: {
  competition_kind?: CompetitionKind | null;
  name?: string | null;
}): string {
  if (season.competition_kind && STAGE_LABELS[season.competition_kind]) {
    return STAGE_LABELS[season.competition_kind];
  }
  const name = season.name ?? "";
  const [head] = name.split("·");
  return head.trim() || "Competition";
}

export function competitionOrder(season: { competition_kind?: CompetitionKind | null }): number {
  return season.competition_kind ? (STAGE_ORDER[season.competition_kind] ?? 9) : 9;
}
