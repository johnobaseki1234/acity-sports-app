"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { reopenMatch } from "@/app/admin/matches/actions";

export default function ReopenMatchButton({ matchId }: { matchId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn-ghost gap-2 text-sm">
        <RotateCcw className="h-4 w-4" /> Reopen Match
      </button>
    );
  }

  async function handleConfirm() {
    setSaving(true);
    setError(null);
    const result = await reopenMatch(matchId, reason);
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (required, goes to audit log)"
        className="bg-zinc-900 border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-200 w-64"
        autoFocus
      />
      <button
        onClick={handleConfirm}
        disabled={saving || !reason.trim()}
        className="btn-primary text-sm disabled:opacity-50"
      >
        {saving ? "Reopening…" : "Confirm Reopen"}
      </button>
      <button onClick={() => setOpen(false)} className="btn-ghost text-sm">
        Cancel
      </button>
      {error && <span className="text-xs text-fenrix-crimson">{error}</span>}
    </div>
  );
}
