"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Loader2, CalendarDays, FastForward } from "lucide-react";
import { generateLeagueFixtures, syncCompetitionProgression } from "@/app/admin/competitions/actions";

/**
 * Double round-robin fixture generator. Shared by football and basketball
 * leagues — the schedule shape ("everyone plays everyone twice") is identical,
 * so there is exactly one implementation of this control.
 *
 * Regenerating is safe by design: finished results are preserved and only
 * relabelled to their new matchweek; playoff/cup games and friendlies are never
 * touched. That's what makes this usable mid-season, not just at setup.
 */
export function LeagueFixturesCard({
  seasonId,
  teamCount,
  standalone,
}: {
  seasonId: string;
  teamCount: number;
  /** Renders its own heading + card chrome when not nested in a stage list. */
  standalone?: boolean;
}) {
  const router = useRouter();
  const [start, setStart] = useState("");
  const [gap, setGap] = useState("7");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const totalMatches = teamCount * (teamCount - 1);
  const weeks = teamCount < 2 ? 0 : teamCount % 2 === 0 ? 2 * (teamCount - 1) : 2 * teamCount;

  const body = (
    <>
      <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3">
        {teamCount} teams → <b>{totalMatches} matches</b> across <b>{weeks} matchweeks</b>, randomised order,
        home/away balanced. Scheduled games will be replaced. Finished results are preserved.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label">First matchweek date · 16:00 Ghana</label>
          <input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <label className="label">Days between weeks</label>
          <input
            type="number"
            min={1}
            className="input w-28"
            value={gap}
            onChange={(e) => setGap(e.target.value)}
          />
        </div>
        <button
          disabled={busy || !start || teamCount < 2}
          onClick={async () => {
            setErr(null);
            setMsg(null);
            setBusy(true);
            const res = await generateLeagueFixtures({
              seasonId,
              startDate: start,
              daysBetweenWeeks: parseInt(gap, 10) || 7,
            });
            setBusy(false);
            if (!res.ok) return setErr(res.error);
            setMsg(res.message ?? "Fixtures generated.");
            router.refresh();
          }}
          className="btn-primary gap-2 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />}
          Generate fixtures
        </button>
        {/* Manual fallback — the same sync runs automatically whenever a match
            is finished, so this is only needed if that call was ever missed. */}
        <button
          disabled={busy}
          onClick={async () => {
            setErr(null);
            setMsg(null);
            setBusy(true);
            const res = await syncCompetitionProgression({ leagueSeasonId: seasonId });
            setBusy(false);
            if (!res.ok) return setErr(res.error);
            setMsg(res.message ?? "Competitions advanced.");
            router.refresh();
          }}
          className="btn-secondary gap-2 disabled:opacity-50"
          title="Seed the cup / Champions League if the league is finished, and schedule any resolved bracket ties."
        >
          <FastForward className="h-4 w-4" />
          Advance competitions
        </button>
      </div>
      {teamCount < 2 && (
        <p className="mt-2 text-xs font-semibold text-amber-500">Enrol at least 2 active teams first.</p>
      )}
      {msg && <p className="mt-2 text-xs font-semibold text-green-500">{msg}</p>}
      {err && <p className="mt-2 text-xs font-semibold text-fenrix-crimson">{err}</p>}
    </>
  );

  if (!standalone) return body;

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <CalendarDays className="h-5 w-5 text-fenrix-volt" />
        <h3 className="text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          League schedule · double round-robin
        </h3>
      </div>
      {body}
    </div>
  );
}
