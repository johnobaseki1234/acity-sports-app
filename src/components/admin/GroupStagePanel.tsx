"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Shuffle, Loader2, Users, Lock } from "lucide-react";
import { drawGroupStage } from "@/app/admin/competitions/actions";

export type DrawnGroup = { label: string; teams: { id: string; name: string; short_name: string }[] };

/**
 * FA Cup group-stage draw. Teams come from the parent league's registrations,
 * so the pool is always in sync with who's actually in the competition.
 *
 * The draw is re-runnable until the first group game is played — that's
 * deliberate, so a season can be set up, previewed, and redrawn freely during
 * testing, then locks itself the moment it goes live.
 */
export function GroupStagePanel({
  seasonId,
  poolSize,
  groups,
  locked,
  lockedReason,
}: {
  seasonId: string;
  poolSize: number;
  groups: DrawnGroup[];
  locked: boolean;
  lockedReason?: string;
}) {
  const router = useRouter();
  const [start, setStart] = useState("");
  const [venue, setVenue] = useState("");
  const [groupCount, setGroupCount] = useState("2");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const n = Number(groupCount);
  const valid = Number.isInteger(n) && n >= 2 && n <= 4;
  const sizes = valid ? Array.from({ length: n }, (_, i) =>
    Math.floor(poolSize / n) + (i < poolSize % n ? 1 : 0)) : [];
  const totalGames = sizes.reduce((total, size) => total + size * (size - 1) / 2, 0);

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <Users className="h-5 w-5 text-fenrix-volt" />
        <h3 className="text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Group stage · single round-robin
        </h3>
      </div>

      {groups.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          {groups.map((g) => (
            <div key={g.label} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-fenrix-volt mb-2">
                Group {g.label}
              </p>
              <div className="space-y-1">
                {g.teams.map((t) => (
                  <div key={t.id} className="text-sm font-bold text-zinc-900 dark:text-white">
                    {t.name}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {locked ? (
        <p className="inline-flex items-center gap-2 text-xs font-semibold text-amber-500">
          <Lock className="h-3.5 w-3.5" />
          {lockedReason ?? "The group stage is underway — the draw is locked."}
        </p>
      ) : (
        <>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3">
            {poolSize} active teams. {valid && poolSize >= n * 2 && <>
              Group sizes <b>{sizes.join(" / ")}</b> · <b>{totalGames} games total</b>.
              {n === 2 && " Top two from each group advance to the semifinals."}
            </>}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label">First round date · 16:00 Ghana</label>
              <input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <label className="label">Groups</label>
              <input
                type="number"
                min={2}
                max={4}
                className="input w-24"
                value={groupCount}
                onChange={(e) => setGroupCount(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Venue</label>
              <input className="input" placeholder="e.g. Main Pitch" value={venue} onChange={(e) => setVenue(e.target.value)} />
            </div>
            <button
              disabled={busy || !valid || !start || poolSize < n * 2}
              onClick={async () => {
                setErr(null);
                setMsg(null);
                setBusy(true);
                const res = await drawGroupStage({
                  seasonId,
                  groupCount: n,
                  startDate: start,
                  venue,
                });
                setBusy(false);
                if (!res.ok) return setErr(res.error);
                setMsg(res.message ?? "Groups drawn.");
                router.refresh();
              }}
              className="btn-primary gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />}
              {groups.length > 0 ? "Re-draw groups" : "Draw groups"}
            </button>
          </div>
          {!valid && <p className="mt-2 text-xs text-amber-500">Choose 2, 3 or 4 groups.</p>}
          {valid && poolSize < n * 2 && (
            <p className="mt-2 text-xs font-semibold text-amber-500">
              Need at least {n * 2} active teams in the parent league.
            </p>
          )}
        </>
      )}
      {msg && <p className="mt-2 text-xs font-semibold text-green-500">{msg}</p>}
      {err && <p className="mt-2 text-xs font-semibold text-fenrix-crimson">{err}</p>}
    </div>
  );
}
