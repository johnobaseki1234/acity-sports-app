"use client";
import { fixtureInstant } from "@/lib/utils/fixtureTime";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Zap, Trophy, Loader2, PlusCircle } from "lucide-react";
import { generateBracket, createTournament } from "@/app/admin/tournaments/actions";
import { BRACKET_SIZES, minTeamsForSize, type BracketSize } from "@/lib/tournaments/bracket";
import { BEST_OF_OPTIONS, bestOfLabel, type BestOf } from "@/lib/basketball/playoffSeries";
import { SportIcon } from "@/components/ui/SportIcon";
import type { School, Season, Sport, Team } from "@/lib/supabase/types";

type Props = {
  seasons: Season[];
  /** season_id -> rostered active teams (used for a real league's playoff bracket) */
  teamsBySeason: Record<string, Team[]>;
  /** season_id -> team ids ranked by real regular-season standings (best first) */
  standingsBySeason: Record<string, string[]>;
  /** season_id -> true when a bracket already exists */
  hasBracket: Record<string, boolean>;
  /** Every active team, any school — the pool a standalone tournament seeds from */
  allTeams: Team[];
  sports: Sport[];
  schools: School[];
};

export function BracketSeedingPanel({ seasons, teamsBySeason, standingsBySeason, hasBracket, allTeams, sports, schools }: Props) {
  const router = useRouter();
  const [seasonId, setSeasonId] = useState("");
  // A season just created client-side, before the server re-fetch catches up —
  // keeps the dropdown showing something sane instead of an orphaned value.
  const [pendingSeason, setPendingSeason] = useState<Season | null>(null);
  const [showNewTournament, setShowNewTournament] = useState(false);
  const [size, setSize] = useState<BracketSize>(8);
  const [bestOf, setBestOf] = useState<BestOf>(5);
  const [seeds, setSeeds] = useState<Record<number, string>>({}); // seed number -> team id
  const [round1At, setRound1At] = useState("");
  const [venue, setVenue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const seasonOptions = useMemo(
    () => (pendingSeason && !seasons.some((s) => s.id === pendingSeason.id) ? [...seasons, pendingSeason] : seasons),
    [seasons, pendingSeason]
  );
  const selectedSeason = seasonOptions.find((s) => s.id === seasonId);
  const isStandalone = !!selectedSeason?.is_tournament;
  const isBasketball = selectedSeason?.sport?.slug === "basketball";

  // A real league's playoff bracket draws from that league's own roster; a
  // standalone tournament can pull any active team from any school.
  const roster = useMemo(() => {
    if (!seasonId) return [];
    return isStandalone ? allTeams : teamsBySeason[seasonId] ?? [];
  }, [seasonId, isStandalone, allTeams, teamsBySeason]);

  const chosen = useMemo(() => new Set(Object.values(seeds).filter(Boolean)), [seeds]);
  const filledCount = chosen.size;
  const minTeams = minTeamsForSize(size);

  function pickSeason(id: string) {
    setSeasonId(id);
    setSeeds({});
    setError("");
  }

  function pickSize(next: BracketSize) {
    setSize(next);
    // Drop seeds beyond the new size, keep the rest.
    setSeeds((prev) => Object.fromEntries(Object.entries(prev).filter(([seed]) => Number(seed) <= next)));
  }

  function setSeat(seed: number, teamId: string) {
    setSeeds((prev) => {
      const next = { ...prev };
      if (!teamId) delete next[seed];
      else next[seed] = teamId;
      return next;
    });
  }

  /**
   * Auto-fill remaining seats — for a real league's playoffs, by actual
   * regular-season standings (best record first); for a standalone
   * tournament (no regular season to rank by), roster order.
   */
  function autoSeed() {
    const taken = new Set(Object.values(seeds));
    const rankOrder = !isStandalone ? standingsBySeason[seasonId] : null;
    const free = rankOrder
      ? (rankOrder.map((id) => roster.find((t) => t.id === id)).filter((t): t is Team => !!t && !taken.has(t.id)))
      : roster.filter((t) => !taken.has(t.id));
    setSeeds((prev) => {
      const next = { ...prev };
      let cursor = 0;
      for (let seed = 1; seed <= size && cursor < free.length; seed++) {
        if (!next[seed]) next[seed] = free[cursor++].id;
      }
      return next;
    });
  }

  async function submit() {
    setError("");
    // Seeds must be contiguous from 1 — gaps would silently shift matchups.
    const ordered: string[] = [];
    for (let seed = 1; seed <= size; seed++) {
      const teamId = seeds[seed];
      if (!teamId) break;
      ordered.push(teamId);
    }
    if (ordered.length !== filledCount) {
      setError("Fill seeds from the top with no gaps — byes only come off the bottom seeds.");
      return;
    }
    setBusy(true);
    const res = await generateBracket({
      seasonId,
      size,
      seededTeamIds: ordered,
        round1At: fixtureInstant(round1At),
      venue,
      ...(isBasketball ? { bestOf } : {}),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.push(`/admin/tournaments/${seasonId}`);
    router.refresh();
  }

  return (
    <div className="space-y-6 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-lg">
      {/* Step 1 — tournament + size */}
      <div>
        <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3">
          <Trophy className="h-4 w-4 text-fenrix-volt" /> Step 1 · Tournament &amp; bracket size
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">League playoffs, or a standalone tournament</label>
            <select className="input" value={seasonId} onChange={(e) => pickSeason(e.target.value)}>
              <option value="">Select…</option>
              {seasonOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.sport?.icon} {s.name}
                  {s.is_tournament ? " (standalone)" : ""}
                  {hasBracket[s.id] ? " — bracket exists" : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowNewTournament((v) => !v)}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-fenrix-volt hover:underline"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              {showNewTournament ? "Cancel" : "New standalone tournament…"}
            </button>
          </div>
          <div>
            <label className="label">Bracket size</label>
            <div className="flex gap-2">
              {BRACKET_SIZES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => pickSize(option)}
                  className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-black transition ${
                    size === option
                      ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
                      : "bg-black/5 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 hover:bg-black/10 dark:hover:bg-white/10"
                  }`}
                >
                  {option} teams
                </button>
              ))}
            </div>
          </div>
        </div>

        {isBasketball && (
          <div className="mt-4">
            <label className="label flex items-center gap-1.5">
              <SportIcon slug="basketball" className="h-3.5 w-3.5 text-fenrix-volt" /> Series format
              <span className="normal-case font-semibold text-zinc-400">— every matchup is a best-of series</span>
            </label>
            <div className="flex gap-2">
              {BEST_OF_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setBestOf(option)}
                  className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-black transition ${
                    bestOf === option
                      ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
                      : "bg-black/5 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 hover:bg-black/10 dark:hover:bg-white/10"
                  }`}
                >
                  {bestOfLabel(option)}
                </button>
              ))}
            </div>
          </div>
        )}

        {showNewTournament && (
          <NewTournamentForm
            sports={sports}
            schools={schools}
            onCreated={(season) => {
              setPendingSeason(season);
              setSeasonId(season.id);
              setSeeds({});
              setShowNewTournament(false);
              router.refresh();
            }}
          />
        )}
      </div>

      {/* Step 2 — seeding */}
      {seasonId && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Step 2 · Seed the field{" "}
              <span className="normal-case font-semibold text-zinc-400">
                ({filledCount}/{size} · min {minTeams}, empty bottom seeds become byes)
              </span>
            </h2>
            <button
              type="button"
              onClick={autoSeed}
              className="text-xs font-bold text-fenrix-volt hover:underline"
            >
              {isStandalone ? "Auto-fill remaining" : "Auto-fill by standings"}
            </button>
          </div>
          {isStandalone && (
            <p className="text-xs text-zinc-400 mb-2.5">
              Standalone tournament — pulling from every active team across all schools, not one league&apos;s roster.
            </p>
          )}
          {roster.length === 0 ? (
            <p className="text-sm text-zinc-400 py-4 text-center">
              {isStandalone
                ? "No active teams exist yet — add or import teams first (Admin → Teams, or Bulk Import)."
                : "No active teams are rostered in this league yet — enrol teams first."}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {Array.from({ length: size }, (_, i) => i + 1).map((seed) => (
                <div key={seed} className="flex items-center gap-2.5">
                  <span className="grid place-items-center h-9 w-9 shrink-0 rounded-xl bg-black/5 dark:bg-white/5 text-xs font-black text-zinc-500 dark:text-zinc-400">
                    #{seed}
                  </span>
                  <select
                    className="input flex-1"
                    value={seeds[seed] ?? ""}
                    onChange={(e) => setSeat(seed, e.target.value)}
                  >
                    <option value="">{seed > minTeams - 1 ? "— Bye —" : "Select team…"}</option>
                    {roster
                      .filter((t) => !chosen.has(t.id) || seeds[seed] === t.id)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Step 3 — schedule + generate */}
      {seasonId && (
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3">
            Step 3 · {isBasketball ? "Playoffs start" : "Round-1 schedule"}
          </h2>
          {isBasketball && (
            <p className="text-xs text-zinc-400 mb-3">
              Individual series games are scheduled one at a time from the bracket after generation — this is just the reference start.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="label">{isBasketball ? "Reference date & time" : "Round-1 date & time"} · Ghana (GMT)</label>
              <input type="datetime-local" className="input" value={round1At} onChange={(e) => setRound1At(e.target.value)} />
            </div>
            <div>
              <label className="label">Venue</label>
              <input className="input" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Main Court" />
            </div>
          </div>

          {error && (
            <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2 mb-4">{error}</div>
          )}

          <button
            type="button"
            onClick={submit}
            disabled={busy || filledCount < minTeams || !round1At}
            className="btn-primary gap-2 w-full sm:w-auto disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
            Generate Tournament Bracket
          </button>
          {hasBracket[seasonId] && (
            <p className="text-xs text-amber-500 mt-2">
              This tournament already has a bracket — generating again replaces it (blocked once matches are played).
            </p>
          )}
        </div>
      )}

      {!seasonId && (
        <p className="text-sm text-zinc-400 flex items-center gap-2">
          <SportIcon slug={undefined} className="h-4 w-4" /> Pick a tournament to start seeding.
        </p>
      )}
    </div>
  );
}

/** Minimal standalone-tournament creation — no matchweeks/squad-size/playoff
 *  settings, since a knockout event doesn't have a regular season. */
function NewTournamentForm({
  sports,
  schools,
  onCreated,
}: {
  sports: Sport[];
  schools: School[];
  onCreated: (season: Season) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const inThreeMonths = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [name, setName] = useState("");
  const [sportId, setSportId] = useState(sports[0]?.id ?? "");
  const [schoolId, setSchoolId] = useState(""); // "" = cross-school / independent
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(inThreeMonths);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    setError("");
    setBusy(true);
    const res = await createTournament({
      name,
      sportId,
      schoolId: schoolId || null,
      startDate,
      endDate,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const sport = sports.find((s) => s.id === sportId);
    onCreated({
      id: res.seasonId,
      sport_id: sportId,
      school_id: schoolId || null,
      name,
      start_date: startDate,
      end_date: endDate,
      is_active: true,
      is_tournament: true,
      standings_config: { points_win: 0, points_draw: 0, points_loss: 0 },
      playoff_format: "best_of_3",
      created_at: new Date().toISOString(),
      sport,
    });
  }

  return (
    <div className="mt-4 p-4 rounded-2xl bg-black/[0.03] dark:bg-white/[0.03] border border-zinc-200 dark:border-zinc-700 space-y-3">
      <div>
        <label className="label">Tournament name</label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. ACity Invitational — November"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="label">Sport</label>
          <select className="input" value={sportId} onChange={(e) => setSportId(e.target.value)}>
            {sports.map((s) => (
              <option key={s.id} value={s.id}>
                {s.icon} {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Host school (optional)</label>
          <select className="input" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            <option value="">Cross-school / independent</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="label">Start date</label>
          <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label className="label">End date</label>
          <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>
      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
      <button
        type="button"
        onClick={create}
        disabled={busy || !name.trim() || !sportId}
        className="btn-primary gap-2 text-sm disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlusCircle className="h-4 w-4" />}
        Create tournament
      </button>
    </div>
  );
}
