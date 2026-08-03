import { FootballScorerConsole } from "./FootballScorerConsole";
import { BasketballScorerConsole } from "./BasketballScorerConsole";
import { VolleyballScorerConsole } from "./VolleyballScorerConsole";
import type { ScorerProps } from "@/lib/scorer/useScorerEngine";

export type { ScorerRole } from "@/lib/scorer/useScorerEngine";

/** Reads the match's sport and renders the right scorer console. Volleyball
 *  has always been fully separate (its own rotation/set-scoring engine);
 *  football and basketball share the engine in useScorerEngine but render
 *  through their own per-sport modules. */
export function ScorerConsoleRouter(props: ScorerProps) {
  if (props.sport.slug === "volleyball") return <VolleyballScorerConsole {...props} />;
  if (props.sport.slug === "basketball") return <BasketballScorerConsole {...props} />;
  return <FootballScorerConsole {...props} />;
}
