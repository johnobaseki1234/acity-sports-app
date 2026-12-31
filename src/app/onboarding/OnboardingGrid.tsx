"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, Clock, Trophy } from "lucide-react";
import type { School, Season } from "@/lib/supabase/types";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { leagueTagLabel } from "@/lib/utils/leagueLabel";
import { SportIcon } from "@/components/ui/SportIcon";

type Props = { schools: School[]; seasons: Season[] };

const SPORT_LABELS: Record<string, string> = {
  football: "Football",
  basketball: "Basketball",
  volleyball: "Volleyball",
};

export function OnboardingGrid({ schools, seasons }: Props) {
  const router = useRouter();
  const { leagueIds, ready, saveSelection, account, saving, failed, refresh, completed } = useLeagueOfInterest();
  const [storageError, setStorageError] = useState(false);
  const [selected, setSelected] = useState<string[]>(leagueIds);

  const dirty = useRef(false);
  useEffect(() => {
    dirty.current = false;
    setStorageError(false);
  }, [account]);

  // A focus refresh must not replace a selection the visitor is still editing.
  useEffect(() => {
    if (dirty.current) return;
    setSelected(leagueIds.filter(id => seasons.some(s => s.id === id)));
  }, [leagueIds, seasons, account]);

  function toggle(seasonId: string) {
    if (!ready || saving || failed) return;
    dirty.current = true;
    setSelected((prev) =>
      prev.includes(seasonId) ? prev.filter((id) => id !== seasonId) : [...prev, seasonId]
    );
  }

  async function finish() {
    setStorageError(false);
    if (!await saveSelection(selected)) {
      setStorageError(true);
      return;
    }
    router.push("/");
  }

  const useSchoolGroups = schools.length > 0 && seasons.every(s => schools.some(school => school.id === s.school_id));

  // Build sport groups when no school data is available.
  const sportGroups: { slug: string; label: string; seasons: Season[] }[] = [];
  if (!useSchoolGroups && seasons.length > 0) {
    const map = new Map<string, { slug: string; label: string; seasons: Season[] }>();
    for (const s of seasons) {
      const slug = s.sport?.slug ?? "unknown";
      if (!map.has(slug)) {
        map.set(slug, { slug, label: SPORT_LABELS[slug] ?? slug, seasons: [] });
      }
      map.get(slug)!.seasons.push(s);
    }
    sportGroups.push(...map.values());
  }

  return (
    <div className="w-full max-w-2xl">
      <div className="text-center mb-8">
        <div className="mx-auto mb-3 grid place-items-center h-16 w-16 rounded-2xl bg-fenrix-volt shadow-lg shadow-fenrix-volt/25">
          <Trophy className="h-8 w-8 text-black" strokeWidth={2.25} />
        </div>
        <h1 className="text-3xl font-black tracking-tight text-white">Pick Your Allegiances</h1>
        <p className="text-sm text-zinc-400 mt-2 max-w-md mx-auto">
          Your first pick opens first in Standings and Stats. Leave all leagues unselected to browse everything.
        </p>
        {account && <p className="mt-2 text-xs text-zinc-400">Your choices sync across devices signed in to this account.</p>}
      </div>

      <fieldset disabled={!ready || saving || failed} className="min-w-0 space-y-5">
        {/* School-grouped view (multi-university) */}
        {useSchoolGroups &&
          schools.map((school) => {
            const schoolSeasons = seasons.filter((s) => s.school_id === school.id);
            return (
              <GroupCard
                key={school.id}
                badge={<SchoolBadge school={school} />}
                title={school.name}
                seasons={schoolSeasons}
                selected={selected}
                onToggle={toggle}
              />
            );
          })}

        {/* Sport-grouped fallback (single-school or no school data) */}
        {!useSchoolGroups &&
          (sportGroups.length > 0 ? (
            sportGroups.map((group) => (
              <GroupCard
                key={group.slug}
                badge={
                  <span className="grid place-items-center h-7 w-7 rounded-lg bg-fenrix-volt/10 shrink-0">
                    <SportIcon slug={group.slug} className="h-4 w-4 text-fenrix-volt" />
                  </span>
                }
                title={group.label}
                seasons={group.seasons}
                selected={selected}
                onToggle={toggle}
              />
            ))
          ) : (
            <div className="rounded-2xl border border-white/10 bg-zinc-900/70 py-12 text-center">
              <Clock className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm font-semibold text-zinc-400">Leagues launching soon</p>
              <p className="text-xs text-zinc-600 mt-1">Check back when the season kicks off</p>
            </div>
          ))}
      </fieldset>

      {failed ? (
        <p role="alert" className="mt-4 text-sm text-amber-300">
          Could not load your saved leagues. <button className="underline" onClick={refresh}>Try again</button>
        </p>
      ) : storageError && (
        <p role="alert" className="mt-4 text-sm text-amber-300">
          {account ? "Could not confirm your save. Try again." : "This browser blocked saving your leagues."}{" "}
          <button className="underline" onClick={() => router.push("/standings")}>View standings without saving</button>
        </p>
      )}
      <button
        disabled={!ready || saving || failed}
        onClick={finish}
        className="w-full mt-6 h-12 rounded-2xl bg-fenrix-volt text-black font-black hover:bg-fenrix-volt/90 transition active:scale-95 disabled:opacity-50"
      >
        {saving ? "Saving…" : failed ? "Saved leagues unavailable" : !ready ? "Loading leagues…" : selected.length === 0
          ? completed && leagueIds.length ? "Clear my leagues" : "Skip for now"
          : `Continue with ${selected.length} league${selected.length === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}

/**
 * School crest for the group header — shows the uploaded logo when present,
 * falling back to a short-name colour chip if there's no logo or it fails to
 * load (so a missing asset never leaves a broken image on the onboarding grid).
 *
 * The mount-time check matters: if the image 404s during the initial browser
 * load, that error fires before React attaches onError at hydration and would
 * be missed — so we also inspect the <img> directly once mounted.
 */
function SchoolBadge({ school }: { school: School }) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  if (school.logo_url && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={imgRef}
        src={school.logo_url}
        alt=""
        onError={() => setFailed(true)}
        className="h-7 w-7 shrink-0 rounded-lg object-contain bg-white/5 border border-white/10"
      />
    );
  }

  return (
    <span
      className="grid place-items-center h-7 w-7 rounded-lg text-[10px] font-black text-white shrink-0"
      style={{ background: school.primary_color }}
    >
      {school.short_name}
    </span>
  );
}

function GroupCard({
  badge,
  title,
  seasons,
  selected,
  onToggle,
}: {
  badge: React.ReactNode;
  title: string;
  seasons: Season[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-white/10 bg-white/[0.03]">
        {badge}
        <h2 className="text-sm font-black text-white">{title}</h2>
      </div>

      {seasons.length === 0 ? (
        <div className="flex items-center gap-2 px-4 py-4 text-zinc-500">
          <Clock className="h-4 w-4" />
          <span className="text-xs font-semibold">Leagues launching soon</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3">
          {seasons.map((season) => {
            const isSelected = selected.includes(season.id);
            return (
              <button
                key={season.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onToggle(season.id)}
                className={`relative flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition-all active:scale-95 ${
                  isSelected
                    ? "border-fenrix-volt bg-fenrix-volt/10"
                    : "border-white/10 bg-white/[0.02] hover:border-white/25"
                }`}
              >
                <SportIcon
                  slug={season.sport?.slug}
                  className={`h-4 w-4 shrink-0 ${isSelected ? "text-fenrix-volt" : "text-zinc-500"}`}
                />
                {/* A first-time visitor has never seen "ACBL" or "ACPL" before —
                    the sport icon alone asks them to correctly read an abstract
                    ball shape at 16px. The real sport name (from the sport
                    record itself, not a hardcoded guess) removes the guessing,
                    for sighted and screen-reader users alike. */}
                <span className="min-w-0 flex-1">
                  <span className={`block text-xs font-bold truncate ${isSelected ? "text-white" : "text-zinc-300"}`}>
                    {seasons.some(s => s.id !== season.id && leagueTagLabel(s) === leagueTagLabel(season)) ? season.name : leagueTagLabel(season)}
                  </span>
                  {season.sport?.name && (
                    <span className="block text-[10px] font-medium text-zinc-500 truncate">
                      {season.sport.name}
                    </span>
                  )}
                </span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 text-fenrix-volt ml-auto shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
