"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, ArrowRight } from "lucide-react";
import { deleteTransfer } from "./actions";
import type { Transfer } from "@/lib/supabase/types";

export function TransferList({ transfers }: { transfers: Transfer[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function handleDelete(t: Transfer) {
    if (!confirm(`Delete this transfer record for ${t.player?.name ?? "player"}? The player's roster is not changed.`)) return;
    setBusyId(t.id);
    setError("");
    const result = await deleteTransfer(t.id);
    setBusyId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  if (transfers.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 py-10 text-center text-sm text-zinc-500">
        No transfers logged yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 divide-y divide-white/5 overflow-hidden">
        {transfers.map((t) => (
          <div key={t.id} className="flex items-center gap-3 px-4 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white truncate">
                {t.player?.name ?? "Unknown player"}
                <span className="ml-2 text-[10px] font-black uppercase tracking-wider text-fenrix-volt">{t.transfer_type}</span>
              </p>
              <p className="flex items-center gap-1.5 text-xs text-zinc-400 mt-0.5 truncate">
                {t.from_team?.name ?? "Free Agent"}
                <ArrowRight className="h-3 w-3 shrink-0 text-zinc-600" />
                {t.to_team?.name ?? "Released"}
                <span className="text-zinc-600">· {new Date(t.transfer_date).toLocaleDateString()}</span>
              </p>
            </div>
            <button
              onClick={() => handleDelete(t)}
              disabled={busyId === t.id}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:text-fenrix-crimson hover:bg-fenrix-crimson/10 transition disabled:opacity-50"
              aria-label="Delete transfer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
