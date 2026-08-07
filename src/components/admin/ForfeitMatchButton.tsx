"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flag } from "lucide-react";
import { recordForfeit } from "@/app/admin/matches/actions";

export default function ForfeitMatchButton({
  matchId,
  homeName,
  awayName,
}: {
  matchId: string;
  homeName: string;
  awayName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [winner, setWinner] = useState<"home" | "away">("home");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn-ghost gap-2 text-sm">
        <Flag className="h-4 w-4" /> Award Forfeit
      </button>
    );
  }

  async function handleConfirm() {
    setSaving(true);
    setError(null);
    const result = await recordForfeit(matchId, winner, reason);
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={winner}
        onChange={(e) => setWinner(e.target.value as "home" | "away")}
        className="bg-zinc-900 border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-200"
      >
        <option value="home">{homeName} wins by forfeit</option>
        <option value="away">{awayName} wins by forfeit</option>
      </select>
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
        {saving ? "Awarding…" : "Confirm Forfeit"}
      </button>
      <button onClick={() => setOpen(false)} className="btn-ghost text-sm">
        Cancel
      </button>
      {error && <span className="text-xs text-fenrix-crimson">{error}</span>}
    </div>
  );
}
