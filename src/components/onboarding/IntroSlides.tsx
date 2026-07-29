"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Bell,
  ChevronRight,
  ClipboardList,
  Medal,
  Newspaper,
  Radio,
  Shirt,
  Table,
  TrendingUp,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";

/**
 * FENRIX WELCOME — the first-run intro deck.
 *
 * Deliberately a dumb, config-driven renderer: the deck below is the default
 * Fenrix story, but a future school-specific onboarding (different sports,
 * different copy, a school crest on the cover) is just another `IntroSlide[]`
 * passed through the `slides` prop — no rewrite, no new flow.
 *
 * It owns NO persistence and NO routing. The parent decides what "done" and
 * "skip" mean, so the same deck works as first-run onboarding and as the
 * replayable "How Fenrix Works" guide in the nav drawer.
 */

export type IntroSlide = {
  key: string;
  title: string;
  /** Volt-highlighted line rendered above the title. */
  kicker?: string;
  body: string;
  /** Feature chips rendered under the copy. */
  chips?: { label: string; Icon?: LucideIcon; sport?: string }[];
  /** Hero treatment: the wolf cover or an icon medallion. */
  hero: { kind: "wolf" } | { kind: "icon"; Icon: LucideIcon };
};

export const FENRIX_INTRO_SLIDES: IntroSlide[] = [
  {
    key: "welcome",
    kicker: "Welcome to Fenrix",
    title: "Your home for campus sports.",
    body: "Every league, match and player on your campus — live in one place.",
    hero: { kind: "wolf" },
  },
  {
    key: "sports",
    kicker: "One platform",
    title: "Follow your sports.",
    body: "Your school's leagues and competitions, side by side.",
    chips: [
      { label: "Football", sport: "football" },
      { label: "Basketball", sport: "basketball" },
      { label: "Volleyball", sport: "volleyball" },
      { label: "Tournaments", Icon: Trophy },
    ],
    hero: { kind: "icon", Icon: Trophy },
  },
  {
    key: "live",
    kicker: "Matchday",
    title: "Follow matches live.",
    body: "Can't make it to the venue? The match comes to you.",
    chips: [
      { label: "Live scores", Icon: Activity },
      { label: "Match centre", Icon: Radio },
      { label: "Play-by-play", Icon: Newspaper },
      { label: "Lineups", Icon: ClipboardList },
    ],
    hero: { kind: "icon", Icon: Radio },
  },
  {
    key: "players",
    kicker: "Beyond the score",
    title: "Discover players & teams.",
    body: "Rosters, profiles, standings and stat leaders — the whole picture.",
    chips: [
      { label: "Player profiles", Icon: Users },
      { label: "Standings", Icon: Table },
      { label: "Stat leaders", Icon: TrendingUp },
      { label: "Top performances", Icon: Medal },
    ],
    hero: { kind: "icon", Icon: Users },
  },
  {
    key: "connected",
    kicker: "Always on",
    title: "Stay connected.",
    body: "Results, tournament runs and featured performances from your campus — as they happen.",
    chips: [
      { label: "Match results", Icon: Activity },
      { label: "League updates", Icon: Newspaper },
      { label: "Tournaments", Icon: Trophy },
      { label: "Featured players", Icon: Bell },
    ],
    hero: { kind: "icon", Icon: Bell },
  },
];

type Props = {
  slides?: IntroSlide[];
  /** Label on the last slide's primary button. */
  finishLabel?: string;
  onFinish: () => void;
  onSkip: () => void;
};

export function IntroSlides({
  slides = FENRIX_INTRO_SLIDES,
  finishLabel = "Get Started",
  onFinish,
  onSkip,
}: Props) {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  const isLast = index === slides.length - 1;

  return (
    // Fixed full-bleed takeover: the deck must cover the app chrome (header,
    // bottom nav, the padded <main>), not sit inside it.
    <div className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-fenrix-charcoal text-white">
      {/* Ambient glow — the match header's volt/crimson pairing. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-24 -left-20 h-72 w-72 rounded-full bg-fenrix-volt/[0.07] blur-3xl" />
        <div className="absolute -bottom-28 -right-20 h-72 w-72 rounded-full bg-fenrix-crimson/[0.08] blur-3xl" />
      </div>

      {/* Top bar: wordmark + skip */}
      <div className="relative flex items-center justify-between px-5 pt-5">
        <span className="text-sm font-black tracking-[0.2em]">
          FEN<span className="text-fenrix-volt">RIX</span>
        </span>
        <button
          onClick={onSkip}
          className="fx-tap rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500 hover:text-zinc-300"
        >
          Skip
        </button>
      </div>

      {/* Slide body */}
      <div className="relative flex flex-1 items-center justify-center px-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={slide.key}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
            className="w-full max-w-sm text-center"
          >
            <SlideHero hero={slide.hero} />

            {slide.kicker && (
              <p className="mb-2 text-[11px] font-black uppercase tracking-[0.18em] text-fenrix-volt">
                {slide.kicker}
              </p>
            )}
            <h1 className="text-3xl font-black leading-tight tracking-tight sm:text-4xl">
              {slide.title}
            </h1>
            <p className="mx-auto mt-3 max-w-[17rem] text-sm leading-relaxed text-zinc-400">
              {slide.body}
            </p>

            {slide.chips && (
              <div className="mt-6 grid grid-cols-2 gap-2">
                {slide.chips.map((chip) => (
                  <div
                    key={chip.label}
                    className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-left"
                  >
                    {chip.sport ? (
                      <SportIcon slug={chip.sport} className="h-4 w-4 shrink-0 text-fenrix-volt" />
                    ) : chip.Icon ? (
                      <chip.Icon className="h-4 w-4 shrink-0 text-fenrix-volt" />
                    ) : null}
                    <span className="truncate text-xs font-bold text-zinc-200">{chip.label}</span>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom rail: progress + next */}
      <div className="relative px-6 pb-8 pt-2">
        <div className="mx-auto flex w-full max-w-sm flex-col gap-5">
          <div className="flex items-center justify-center gap-1.5" aria-hidden>
            {slides.map((s, i) => (
              <span
                key={s.key}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === index ? "w-6 bg-fenrix-volt" : "w-1.5 bg-white/15"
                }`}
              />
            ))}
          </div>

          <button
            onClick={() => (isLast ? onFinish() : setIndex(index + 1))}
            className="fx-tap inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-fenrix-volt font-black text-black transition hover:bg-fenrix-volt/90 active:scale-[0.98]"
          >
            {isLast ? finishLabel : "Next"}
            <ChevronRight className="h-4 w-4" strokeWidth={3} />
          </button>
        </div>
      </div>
    </div>
  );
}

function SlideHero({ hero }: { hero: IntroSlide["hero"] }) {
  if (hero.kind === "wolf") {
    // The logo asset is a fully opaque PNG (volt mark on solid black) with no
    // alpha channel, so it can't be floated directly on the page: a filter
    // glow would trace the square bitmap, and mix-blend keying is unreliable
    // here because framer-motion's transform isolates the blend group.
    // Presenting it as a deliberate app-icon tile is honest and stable.
    return (
      <div className="relative mx-auto mb-6 h-32 w-32 sm:h-36 sm:w-36">
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-3 rounded-[2rem] bg-fenrix-volt/15 blur-2xl"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/fenrix-logo.png"
          alt=""
          className="relative h-full w-full rounded-3xl border border-fenrix-volt/25 bg-black object-cover shadow-2xl shadow-black/60"
        />
      </div>
    );
  }
  const Icon = hero.Icon;
  return (
    <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl bg-fenrix-volt shadow-lg shadow-fenrix-volt/25">
      <Icon className="h-8 w-8 text-black" strokeWidth={2.25} />
    </div>
  );
}
