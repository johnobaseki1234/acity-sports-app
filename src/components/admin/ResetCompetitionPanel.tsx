"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, ShieldCheck, Trash2, RefreshCw, Lock } from "lucide-react";
import { previewCompetitionReset, resetCompetitionData } from "@/app/admin/reset/actions";
import type { ResetPreview } from "@/app/admin/reset/constants";

export type ResettableSeason = {
  id: string;
  name: string;
  isActive: boolean;
  sportName: string;
};

const TABLE_LABELS: Record<string, string> = {
  match_events: "Match events (goals, points, assists, cards)",
  match_lineups: "Submitted lineups",
  playoff_series: "Playoff series records",
  tournament_nodes: "Tournament brackets",
  matches: "Fixtures & results",
};

const PRESERVED_LABELS: Record<string, string> = {
  teams: "Teams",
  players: "Players",
  season_teams: "Team registrations",
  seasons: "Leagues & competitions",
  sports: "Sports config",
  schools: "Schools",
  user_roles: "Accounts & roles",
  site_settings: "Site settings",
  transfers: "Transfer history",
};

/**
 * Three-step destructive flow: pick a season, dry-run preview, then type that
 * season's own name. The confirmation is deliberately NOT a fixed phrase — a
 * constant like "RESET COMPETITION DATA" becomes muscle memory and stops
 * carrying any information about what is actually being destroyed.
 */
export function ResetCompetitionPanel({ seasons }: { seasons: ResettableSeason[] }) {
  const [seasonId, setSeasonId] = useState("");
  const [preview, setPreview] = useState<ResetPreview | null>(null);
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ deleted: Record<string, number>; seasonName: string } | null>(null);

  function reset() {
    setPreview(null);
    setPhrase("");
  }

  async function loadPreview() {
    setError(null);
    setDone(null);
    setBusy(true);
    const res = await previewCompetitionReset(seasonId);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setPreview(res.data);
  }

  async function execute() {
    setError(null);
    setBusy(true);
    const res = await resetCompetitionData(seasonId, phrase);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDone({ deleted: res.data.deleted, seasonName: res.data.scope[0]?.name ?? "" });
    reset();
  }

  const armed = !!preview && phrase.trim() === preview.confirmationPhrase.trim();

  return (
    <div className="rounded-2xl border border-fenrix-crimson/30 bg-fenrix-crimson/[0.04] p-5 space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-fenrix-crimson/15 text-fenrix-crimson">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-black text-zinc-900 dark:text-white">Reset one competition</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Clears every fixture, result, event, bracket and statistic belonging to the season you
            choose — and its cup / super-cup stages. Teams, players, rosters, coaches and every
            other competition are kept.
          </p>
        </div>
      </div>

      {done && (
        <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-3 space-y-1">
          <p className="text-sm font-bold text-green-500 inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" /> {done.seasonName} reset
          </p>
          {Object.entries(done.deleted).map(([t, n]) => (
            <p key={t} className="text-xs text-zinc-400 tabular-nums">
              {TABLE_LABELS[t] ?? t}: {n} removed
            </p>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-fenrix-crimson/30 bg-fenrix-crimson/10 px-3 py-2 text-sm font-semibold text-fenrix-crimson">
          {error}
        </div>
      )}

      <div>
        <label htmlFor="reset-season" className="block text-xs font-bold text-zinc-400 mb-1.5">
          Which competition?
        </label>
        <select
          id="reset-season"
          className="input"
          value={seasonId}
          onChange={(e) => {
            setSeasonId(e.target.value);
            reset();
          }}
        >
          <option value="">Select a season…</option>
          {seasons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.sportName ? ` · ${s.sportName}` : ""}
              {s.isActive ? " · active" : ""}
            </option>
          ))}
        </select>
      </div>

      {!preview ? (
        <button
          onClick={loadPreview}
          disabled={busy || !seasonId}
          className="inline-flex items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 text-sm font-bold text-zinc-200 hover:bg-white/10 transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Preview what would be deleted
        </button>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-fenrix-crimson/25 bg-black/20 p-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-fenrix-crimson mb-1.5">
              In scope
            </p>
            {preview.scope.map((s) => (
              <p key={s.id} className="text-xs text-zinc-300">
                {s.name}
                {s.isChild && <span className="text-zinc-500"> · stage of the above</span>}
              </p>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-fenrix-crimson/25 bg-black/20 p-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-fenrix-crimson mb-1.5">
                Will be deleted · {preview.total} rows
              </p>
              {Object.entries(preview.counts).map(([t, n]) => (
                <p key={t} className="flex justify-between gap-2 text-xs text-zinc-400 tabular-nums">
                  <span className="truncate">{TABLE_LABELS[t] ?? t}</span>
                  <span className="font-bold text-zinc-200">{n}</span>
                </p>
              ))}
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-fenrix-volt mb-1.5">Will be kept</p>
              {Object.entries(preview.preserved).map(([t, n]) => (
                <p key={t} className="flex justify-between gap-2 text-xs text-zinc-400 tabular-nums">
                  <span className="truncate">{PRESERVED_LABELS[t] ?? t}</span>
                  <span className="font-bold text-zinc-200">{n}</span>
                </p>
              ))}
            </div>
          </div>

          <p className="inline-flex items-center gap-1.5 rounded-lg border border-fenrix-volt/25 bg-fenrix-volt/[0.06] px-3 py-2 text-xs font-bold text-fenrix-volt">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            {preview.untouchedMatchesElsewhere} fixture
            {preview.untouchedMatchesElsewhere === 1 ? "" : "s"} in other competitions will not be touched.
          </p>

          <div>
            <label htmlFor="reset-phrase" className="block text-xs font-bold text-zinc-400 mb-1.5">
              Type <span className="font-black text-fenrix-crimson">{preview.confirmationPhrase}</span> to continue
            </label>
            <input
              id="reset-phrase"
              className="input"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder={preview.confirmationPhrase}
              autoComplete="off"
            />
          </div>

          <div className="flex gap-2">
            <button
              onClick={execute}
              disabled={!armed || busy}
              className="inline-flex items-center gap-2 rounded-xl bg-fenrix-crimson px-4 py-2.5 text-sm font-black text-white transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Permanently delete {preview.confirmationPhrase} data
            </button>
            <button
              onClick={reset}
              className="rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 text-sm font-bold text-zinc-300 hover:bg-white/10 transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
