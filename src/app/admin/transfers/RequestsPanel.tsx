"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, XCircle, Zap, Loader2, Lock, LockOpen } from "lucide-react";
import { completeRequest, setRequestStatus, setTransferWindow } from "./actions";
import type { TransferRequest, TransferRequestStatus } from "@/lib/supabase/types";

const STATUS_META: Record<TransferRequestStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-amber-400/10 text-amber-400 border-amber-400/25" },
  approved_by_player: { label: "Player accepted", className: "bg-blue-500/10 text-blue-400 border-blue-500/25" },
  rejected: { label: "Rejected", className: "bg-fenrix-crimson/10 text-fenrix-crimson border-fenrix-crimson/25" },
  completed: { label: "Completed", className: "bg-fenrix-volt/10 text-fenrix-volt border-fenrix-volt/25" },
};

/** League-office dashboard: coach invites in, window switch, atomic completion. */
export function RequestsPanel({ requests, windowOpen }: { requests: TransferRequest[]; windowOpen: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null); // request id or "window"
  const [error, setError] = useState("");

  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string }>) {
    setError("");
    setBusy(key);
    const res = await fn();
    setBusy(null);
    if (!res.ok) {
      setError(res.error ?? "Action failed.");
      return;
    }
    router.refresh();
  }

  const open = requests.filter((r) => r.status === "pending" || r.status === "approved_by_player");
  const settled = requests.filter((r) => r.status === "rejected" || r.status === "completed");

  return (
    <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-lg space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Transfer Requests
        </h2>
        <button
          type="button"
          onClick={() => run("window", () => setTransferWindow(!windowOpen))}
          disabled={busy === "window"}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide transition disabled:opacity-50 ${
            windowOpen
              ? "bg-fenrix-volt/10 text-fenrix-volt border border-fenrix-volt/25 hover:bg-fenrix-volt/20"
              : "bg-zinc-200 dark:bg-zinc-800 text-zinc-500 border border-zinc-300 dark:border-zinc-700 hover:text-zinc-300"
          }`}
        >
          {busy === "window" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : windowOpen ? (
            <LockOpen className="h-3.5 w-3.5" />
          ) : (
            <Lock className="h-3.5 w-3.5" />
          )}
          {windowOpen ? "Window Open — click to close" : "Window Closed — click to open"}
        </button>
      </div>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      {open.length === 0 ? (
        <p className="text-sm text-zinc-400 py-3 text-center">
          No open requests. Coaches send invites from their Coach Console → Recruit tab.
        </p>
      ) : (
        <div className="space-y-2.5">
          {open.map((r) => (
            <div key={r.id} className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] p-3.5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 min-w-0 text-sm">
                  <span className="font-black text-zinc-900 dark:text-white truncate">
                    {r.player?.name ?? "Unknown player"}
                  </span>
                  <span className="text-xs text-zinc-500 shrink-0">
                    {r.source_team?.short_name ?? "Free Agent"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-fenrix-volt shrink-0" />
                  <span className="text-xs font-bold text-zinc-300 shrink-0">
                    {r.destination_team?.short_name ?? "?"}
                  </span>
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide shrink-0 ${STATUS_META[r.status].className}`}>
                    {STATUS_META[r.status].label}
                  </span>
                </div>
                <span className="text-[11px] text-zinc-500 shrink-0">
                  {new Date(r.created_at).toLocaleDateString()}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-2">
                {r.status === "pending" && (
                  <button
                    onClick={() => run(r.id, () => setRequestStatus(r.id, "approved_by_player"))}
                    disabled={busy === r.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-500/10 border border-blue-500/25 text-blue-400 text-xs font-bold px-3 py-1.5 hover:bg-blue-500/20 transition disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Player Accepted
                  </button>
                )}
                <button
                  onClick={() => run(r.id, () => completeRequest(r.id))}
                  disabled={busy === r.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-fenrix-volt text-black text-xs font-black px-3 py-1.5 shadow shadow-fenrix-volt/25 hover:brightness-110 transition disabled:opacity-50"
                >
                  {busy === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                  Complete Transfer
                </button>
                <button
                  onClick={() => run(r.id, () => setRequestStatus(r.id, "rejected"))}
                  disabled={busy === r.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-fenrix-crimson/10 border border-fenrix-crimson/25 text-fenrix-crimson text-xs font-bold px-3 py-1.5 hover:bg-fenrix-crimson/20 transition disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {settled.length > 0 && (
        <details className="pt-1">
          <summary className="cursor-pointer text-xs font-bold text-zinc-500 hover:text-zinc-300 transition">
            Settled requests ({settled.length})
          </summary>
          <div className="mt-2 space-y-1.5">
            {settled.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 text-xs px-3 py-2 rounded-lg bg-black/[0.03] dark:bg-white/[0.02]">
                <span className="truncate text-zinc-500">
                  {r.player?.name} → {r.destination_team?.short_name}
                </span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide shrink-0 ${STATUS_META[r.status].className}`}>
                  {STATUS_META[r.status].label}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
