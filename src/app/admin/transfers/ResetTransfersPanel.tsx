"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, RotateCcw } from "lucide-react";
import { resetTransfers } from "./actions";

/**
 * Danger-zone control: wipes transfer history, recruit requests and free-agent
 * flags, and closes the window — a clean slate for a new season's transfers.
 * Players are never moved; everyone stays on their current team.
 */
export function ResetTransfersPanel() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function run() {
    setError("");
    setDone("");
    setBusy(true);
    const res = await resetTransfers(confirm);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Reset failed.");
      return;
    }
    setConfirm("");
    setOpen(false);
    setDone(
      res.cleared
        ? `Cleared ${res.cleared.transfers} transfers, ${res.cleared.requests} requests, ${res.cleared.freeAgents} free agents. Window closed.`
        : "Transfers reset. Window closed."
    );
    router.refresh();
  }

  return (
    <div className="rounded-3xl border border-fenrix-crimson/25 bg-fenrix-crimson/[0.04] p-5 space-y-3">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-fenrix-crimson" />
        <h2 className="text-sm font-black uppercase tracking-wider text-fenrix-crimson">
          Reset Transfers
        </h2>
      </div>
      <p className="text-sm text-zinc-400">
        Clears all transfer history, recruit requests and free-agent flags, and closes the window.
        <strong className="text-zinc-300"> Players are not moved</strong> — everyone stays on their current team.
        Use this to start a new transfer window from scratch.
      </p>

      {done && (
        <div className="text-sm text-fenrix-volt bg-fenrix-volt/10 rounded-lg px-3 py-2">{done}</div>
      )}
      {error && (
        <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>
      )}

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-fenrix-crimson/30 bg-fenrix-crimson/10 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-fenrix-crimson hover:bg-fenrix-crimson/20 transition"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset transfers…
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Type RESET to confirm"
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white/5 px-3 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-fenrix-crimson"
          />
          <button
            type="button"
            onClick={run}
            disabled={busy || confirm.trim().toUpperCase() !== "RESET"}
            className="inline-flex items-center gap-1.5 rounded-lg bg-fenrix-crimson px-3 py-1.5 text-xs font-black uppercase tracking-wide text-white hover:brightness-110 transition disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
            Confirm reset
          </button>
          <button
            type="button"
            onClick={() => { setOpen(false); setConfirm(""); setError(""); }}
            disabled={busy}
            className="text-xs font-bold text-zinc-500 hover:text-zinc-300 transition px-2"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
