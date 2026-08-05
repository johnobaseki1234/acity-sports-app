"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { SportIcon } from "@/components/ui/SportIcon";
import type { Match } from "@/lib/supabase/types";
import { formatMatchDate, formatMatchTime } from "@/lib/utils/match";
import { bulkRescheduleMatches, bulkSetMatchStatus } from "@/app/admin/matches/actions";

const STATUS_COLORS: Record<string, string> = {
  live: "text-fenrix-volt dark:text-fenrix-volt bg-fenrix-volt/10 dark:bg-fenrix-volt/20",
  halftime: "text-orange-700 dark:text-orange-300 bg-orange-100 dark:bg-orange-500/20",
  finished: "text-green-700 dark:text-green-300 bg-green-100 dark:bg-green-500/20",
  scheduled: "text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-500/20",
  postponed: "text-yellow-700 dark:text-yellow-300 bg-yellow-100 dark:bg-yellow-500/20",
  cancelled: "text-zinc-400 bg-zinc-100 dark:bg-zinc-800",
};

// Only these statuses make sense to bulk-edit from a list view — a live or
// finished match's "status" isn't something a rain-out reschedule should
// ever touch, so it's excluded from selection rather than silently no-op'd
// on the server (audit M10).
const EDITABLE_STATUSES = new Set(["scheduled", "postponed", "cancelled"]);

export function MatchesListClient({ matches }: { matches: Match[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const selectableIds = useMemo(
    () => matches.filter((m) => EDITABLE_STATUSES.has(m.status)).map((m) => m.id),
    [matches]
  );
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(selectableIds));
  }

  function runBulkStatus(status: "postponed" | "cancelled" | "scheduled") {
    const ids = [...selected];
    if (ids.length === 0) return;
    if (!confirm(`Set ${ids.length} match${ids.length === 1 ? "" : "es"} to "${status}"?`)) return;
    setMessage(null);
    startTransition(async () => {
      const result = await bulkSetMatchStatus(ids, status);
      setMessage(result.ok ? `Updated ${result.count} match${result.count === 1 ? "" : "es"}.` : result.error);
      if (result.ok) setSelected(new Set());
    });
  }

  function runBulkReschedule() {
    const ids = [...selected];
    if (ids.length === 0) return;
    const input = prompt("Shift kickoff by how many hours? (negative moves earlier, e.g. -24 for a day sooner)");
    if (!input) return;
    const hours = Number(input);
    if (!Number.isFinite(hours) || hours === 0) {
      setMessage("Enter a non-zero number of hours.");
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const result = await bulkRescheduleMatches(ids, hours * 60 * 60 * 1000);
      setMessage(result.ok ? `Rescheduled ${result.count} match${result.count === 1 ? "" : "es"}.` : result.error);
      if (result.ok) setSelected(new Set());
    });
  }

  return (
    <div className="space-y-3">
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-fenrix-volt/30 bg-fenrix-volt/5 px-4 py-3">
          <span className="text-sm font-bold text-zinc-900 dark:text-white">
            {selected.size} selected
          </span>
          <button
            disabled={isPending}
            onClick={runBulkReschedule}
            className="text-xs font-semibold text-fenrix-volt hover:underline disabled:opacity-50"
          >
            Reschedule…
          </button>
          <button
            disabled={isPending}
            onClick={() => runBulkStatus("postponed")}
            className="text-xs font-semibold text-yellow-600 dark:text-yellow-400 hover:underline disabled:opacity-50"
          >
            Postpone
          </button>
          <button
            disabled={isPending}
            onClick={() => runBulkStatus("cancelled")}
            className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            disabled={isPending}
            onClick={() => runBulkStatus("scheduled")}
            className="text-xs font-semibold text-zinc-500 hover:underline disabled:opacity-50"
          >
            Restore to scheduled
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="ml-auto text-xs text-zinc-400 hover:underline"
          >
            Clear selection
          </button>
        </div>
      )}

      {message && (
        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{message}</p>
      )}

      <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl divide-y divide-zinc-100 dark:divide-zinc-800 shadow-lg overflow-hidden">
        <div className="flex items-center gap-4 px-5 py-2.5 bg-zinc-50 dark:bg-zinc-950/40">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={toggleAll}
            disabled={selectableIds.length === 0}
            aria-label="Select all editable matches"
            className="h-4 w-4 accent-fenrix-volt"
          />
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Select all
          </span>
        </div>
        {matches.map((m) => {
          const editable = EDITABLE_STATUSES.has(m.status);
          return (
            <div key={m.id} className="flex items-center gap-4 px-5 py-4">
              <input
                type="checkbox"
                checked={selected.has(m.id)}
                onChange={() => toggle(m.id)}
                disabled={!editable}
                aria-label={`Select ${m.home_team?.short_name} vs ${m.away_team?.short_name}`}
                className="h-4 w-4 accent-fenrix-volt disabled:opacity-30"
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                  {m.home_team?.short_name} vs {m.away_team?.short_name}
                  {(m.status === "live" || m.status === "halftime" || m.status === "finished") && (
                    <span className="ml-2 font-black text-fenrix-volt dark:text-fenrix-volt tabular-nums">
                      {m.home_score}–{m.away_score}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-zinc-400 mt-0.5">
                  <SportIcon slug={m.season?.sport?.slug} className="h-3.5 w-3.5" /> {m.season?.name} · {formatMatchDate(m.scheduled_at)} {formatMatchTime(m.scheduled_at)} · {m.venue}
                </div>
              </div>
              <span className={`text-[11px] font-bold uppercase px-2.5 py-1 rounded-full shrink-0 ${STATUS_COLORS[m.status] ?? "text-zinc-400"}`}>
                {m.status}
              </span>
              <div className="flex gap-3 shrink-0">
                <Link href={`/match/${m.id}`} className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:underline">
                  View
                </Link>
                {(m.status === "scheduled" || m.status === "live" || m.status === "halftime") && (
                  <Link href={`/scorer/${m.id}`} className="text-xs font-semibold text-fenrix-volt dark:text-fenrix-volt hover:underline">
                    Score
                  </Link>
                )}
                <Link href={`/admin/matches/${m.id}`} className="text-xs font-medium text-zinc-400 hover:underline">
                  Manage · Lineups
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
