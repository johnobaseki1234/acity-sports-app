"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FastForward, Loader2 } from "lucide-react";
import { startNextSeason } from "@/app/admin/seasons/actions";

/** Bumps a trailing number in a season name as a starting suggestion only —
 *  e.g. "ACBL Season 9" → "ACBL Season 10". Purely a convenience default; the
 *  field stays fully editable because season numbering doesn't have to track
 *  how many seasons have actually been played (ACBL is on Season 9 despite far
 *  fewer than 9 real seasons), and different leagues won't roll over in sync. */
function suggestNextName(name: string): string {
  const m = name.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return `${name} 2`;
  const [, prefix, num, suffix] = m;
  return `${prefix}${parseInt(num, 10) + 1}${suffix}`;
}

export function StartNextSeasonPanel({ seasonId, seasonName }: { seasonId: string; seasonName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(() => suggestNextName(seasonName));
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <FastForward className="h-5 w-5 text-fenrix-volt" />
        <h3 className="text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Start next season
        </h3>
      </div>

      {!open ? (
        <>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3">
            Creates a new season with the same teams and the same shape of competitions (cup / Champions League,
            etc.) as empty shells ready to be drawn. This season&apos;s results stay exactly where they are — nothing is
            deleted or moved.
          </p>
          <button onClick={() => setOpen(true)} className="btn-secondary gap-2">
            <FastForward className="h-4 w-4" /> Start next season
          </button>
        </>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="label">New season name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. AFA Season 2" />
            <p className="text-[11px] text-zinc-500 mt-1">
              Just a suggestion — call it whatever you like, it doesn&apos;t have to be sequential.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label">Start date</label>
              <input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <label className="label">End date</label>
              <input type="date" min={start} className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
          {end && start && end < start && <p role="alert" className="text-sm text-amber-500">The season must end on or after its start date.</p>}
          <div className="flex gap-2">
            <button
              disabled={busy || !name.trim() || !start || !end || end < start}
              onClick={async () => {
                setErr(null);
                setBusy(true);
                const res = await startNextSeason({ seasonId, name, startDate: start, endDate: end });
                setBusy(false);
                if (!res.ok) return setErr(res.error);
                router.push(`/admin/seasons/${res.newSeasonId}`);
              }}
              className="btn-primary gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FastForward className="h-4 w-4" />}
              Create {name || "new season"}
            </button>
            <button disabled={busy} onClick={() => setOpen(false)} className="btn-ghost">
              Cancel
            </button>
          </div>
          {err && <p className="text-xs font-semibold text-fenrix-crimson">{err}</p>}
        </div>
      )}
    </div>
  );
}
