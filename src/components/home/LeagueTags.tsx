"use client";

import Link from "next/link";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import type { Season } from "@/lib/supabase/types";
import { SportIcon } from "@/components/ui/SportIcon";
import { leagueTagLabel } from "@/lib/utils/leagueLabel";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { selectedLeagues } from "@/lib/utils/leagues";

/**
 * The seasons a visitor actually cares about: their saved picks, or every
 * active league across every school — the wide-open public default so a
 * first-time visitor with no local preferences sees everything at once.
 */
type FilterProps = {
  mode: "filter";
  seasons: Season[];
  basePath: string;
  activeSeasonId?: string;
  /** Suppresses the "All" chip — for surfaces where mixing every league into
   *  one aggregate view doesn't make sense (e.g. Stats/Leaders, where a
   *  basketball board and a football board side by side is just noise).
   *  Fixtures/Transfers keep "All" — a cross-league feed is genuinely useful
   *  there. */
  hideAll?: boolean;
};

type RouteProps = {
  mode: "route";
  seasons: Season[];
  activeSportSlug: string;
  /** The specific league/season currently on screen — keeps two same-sport leagues from being conflated. */
  activeSeasonId?: string;
  /** Path prefix a tag routes to, e.g. "/standings" → /standings/basketball. */
  routeBase: string;
};

export function LeagueTags(props: FilterProps | RouteProps) {
  const { leagueIds, ready, failed, refresh } = useLeagueOfInterest();
  const [expanded, setExpanded] = useState(false);
  const picked = selectedLeagues(props.seasons, leagueIds);
  const personal = props.mode === "route" ? props.routeBase === "/standings" : props.basePath === "/leaders";
  const outside = props.activeSeasonId && !picked.some(s => s.id === props.activeSeasonId);
  const showAll = !picked.length || (personal && (expanded || outside));
  const tags = showAll ? props.seasons : personal ? picked : props.seasons.filter(s => leagueIds.includes(s.id));

  if (tags.length === 0) return null;

  const controls = personal && ready && (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-3">
        <span className="fx-label">{showAll ? "All leagues" : "Following"}</span>
        {picked.length > 0 && picked.length < props.seasons.length && (
          outside ? (
            <Link href={props.mode === "route" ? "/standings" : "/leaders"} className="text-sm font-semibold text-fenrix-volt">
              My leagues
            </Link>
          ) : (
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
              className="min-h-10 text-sm font-semibold text-fenrix-volt">
              {expanded ? "My leagues" : "Show all"}
            </button>
          )
        )}
      </div>
      <Link className="inline-flex min-h-10 items-center text-sm font-semibold text-zinc-300 hover:text-fenrix-volt" href="/onboarding">
        {leagueIds.length > picked.length ? "Update leagues" : "Choose leagues"}
      </Link>
      {failed ? (
        <p role="alert" className="w-full text-sm text-amber-300">
          Saved leagues unavailable. <button type="button" className="underline" onClick={refresh}>Try again</button>
        </p>
      ) : leagueIds.length > picked.length && (
        <p className="w-full text-sm text-amber-300">Some saved seasons are no longer active. Choose which leagues to follow this season.</p>
      )}
    </div>
  );
  function label(season: Season) {
    const short = leagueTagLabel(season);
    return personal && tags.some(other => other.id !== season.id && leagueTagLabel(other) === short)
      ? season.name : short;
  }
  const chip = (active: boolean) =>
    "flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2 text-sm font-semibold transition-colors " +
    (active ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25" : "glass text-zinc-200 hover:bg-white/5");

  return (
    <div>
      {controls}
      <div className={personal ? "flex flex-wrap gap-2 pb-1" : "flex gap-2 overflow-x-auto scrollbar-hide pb-1"}>
        {props.mode === "filter" && !props.hideAll && (
          <Link href={props.basePath} className={chip(!props.activeSeasonId)}>
            <Sparkles className="h-4 w-4" strokeWidth={2.25} />
            All
          </Link>
        )}
        {tags.map(season => {
          const active = props.activeSeasonId
            ? season.id === props.activeSeasonId
            : props.mode === "route" && season.sport?.slug === props.activeSportSlug;
          const href = props.mode === "route"
            ? props.routeBase + "/" + season.sport?.slug + "?season=" + season.id
            : props.basePath + "?league=" + season.id;
          return (
            <Link key={season.id} href={href} aria-current={active ? "page" : undefined} className={chip(active)}>
              <SportIcon slug={season.sport?.slug} className="h-4 w-4" strokeWidth={2.25} />
              {label(season)}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
