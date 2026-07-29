/**
 * Display names for a season's `competition_kind`.
 *
 * Each league has its own cup names — ACPL runs the Agha Cup, AFA runs an FA
 * Cup and a Champions League — so a stage label must come from the kind, never
 * be hardcoded to one league's competition.
 */

import type { Season } from "@/lib/supabase/types";

type CompetitionKind = NonNullable<Season["competition_kind"]>;

const LABELS: Record<CompetitionKind, string> = {
  league: "League",
  cup: "Agha Cup",
  super_cup: "Super Cup",
  fa_cup: "FA Cup",
  champions_league: "Champions League",
};

/** Falls back to the season's own name (minus the " · Parent" suffix) when the
 *  kind is unset, so a stage never renders as another league's competition. */
export function competitionLabel(season: {
  competition_kind?: CompetitionKind | null;
  name?: string | null;
}): string {
  if (season.competition_kind && LABELS[season.competition_kind]) {
    return LABELS[season.competition_kind];
  }
  const name = season.name ?? "";
  const [head] = name.split("·");
  return head.trim() || "Competition";
}

/** Stable ordering for stage tabs: knockouts before the season-ending decider. */
const ORDER: Record<CompetitionKind, number> = {
  league: 0,
  fa_cup: 1,
  cup: 1,
  champions_league: 2,
  super_cup: 3,
};

export function competitionOrder(season: { competition_kind?: CompetitionKind | null }): number {
  return season.competition_kind ? (ORDER[season.competition_kind] ?? 9) : 9;
}
