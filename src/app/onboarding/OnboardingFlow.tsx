"use client";

import { useEffect, useState } from "react";
import type { School, Season } from "@/lib/supabase/types";
import { IntroSlides } from "@/components/onboarding/IntroSlides";
import { OnboardingGrid } from "./OnboardingGrid";

/**
 * First-visit flow: Welcome deck → league selection → home.
 *
 * Two independent persistence keys, deliberately:
 *   · `fenrix_intro_seen`      — the welcome deck was watched (or skipped).
 *   · `fenrix_onboarding_done` — leagues were picked (owned by
 *     useLeagueOfInterest, which is also what gates the home redirect).
 *
 * Splitting them means replaying the guide from the drawer (`?intro=1`)
 * never re-triggers league selection, and a user who skipped the deck but
 * picked leagues is still "onboarded".
 */
const INTRO_KEY = "fenrix_intro_seen";

type Props = {
  schools: School[];
  seasons: Season[];
  /** Replay the deck even for returning users (drawer "How Fenrix Works"). */
  forceIntro?: boolean;
};

export function OnboardingFlow({ schools, seasons, forceIntro = false }: Props) {
  // null = deciding (localStorage is client-only) — render nothing for a
  // frame rather than flashing the wrong phase.
  const [phase, setPhase] = useState<"intro" | "select" | null>(null);

  useEffect(() => {
    try {
      setPhase(forceIntro || !localStorage.getItem(INTRO_KEY) ? "intro" : "select");
    } catch {
      // localStorage unavailable (private browsing) — go straight to selection.
      setPhase("select");
    }
  }, [forceIntro]);

  function introDone() {
    try {
      localStorage.setItem(INTRO_KEY, "1");
    } catch {
      // Best-effort — worst case the deck replays next visit.
    }
    setPhase("select");
  }

  if (phase === null) return <div className="min-h-[100dvh] bg-fenrix-charcoal" />;

  if (phase === "intro") {
    return <IntroSlides onFinish={introDone} onSkip={introDone} />;
  }

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-fenrix-charcoal px-4 py-10">
      <OnboardingGrid schools={schools} seasons={seasons} />
    </div>
  );
}
