"use client";

import { useState } from "react";
import { Copy, Check, RefreshCw } from "lucide-react";
import { rotateCoachToken } from "@/app/admin/teams/actions";

/**
 * Shows the no-login coach link for a team and lets an admin rotate it.
 * Deliberate tradeoff: whoever holds this link can edit the team's roster
 * and lineups — rotating is the only way to revoke a leaked or ex-coach link.
 */
export function CoachLinkCard({ teamId, token }: { teamId: string; token: string | null | undefined }) {
  const [currentToken, setCurrentToken] = useState(token ?? "");
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState("");

  const url = currentToken && typeof window !== "undefined" ? `${window.location.origin}/coach/${currentToken}` : "";

  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function rotate() {
    if (!confirm("Rotate this link? The old link will stop working immediately.")) return;
    setRotating(true);
    setError("");
    const result = await rotateCoachToken(teamId);
    if (!result.ok) {
      setError(result.error);
    } else {
      setCurrentToken(result.token);
    }
    setRotating(false);
  }

  return (
    <div className="space-y-3 bg-zinc-900/70 backdrop-blur-xl rounded-xl border border-white/10 p-6">
      <div>
        <h3 className="font-bold text-white text-sm">Coach Link</h3>
        <p className="text-[11px] text-gray-400 mt-1">
          Send this link to the team&apos;s coach — no login required. They can manage the roster and submit
          matchday lineups. Anyone with the link can use it, so rotate it if it leaks.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <input readOnly value={url} className="input text-xs flex-1" onFocus={(e) => e.target.select()} />
        <button
          type="button"
          onClick={copy}
          className="shrink-0 grid place-items-center h-11 w-11 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-200 transition"
          aria-label="Copy coach link"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
      <button
        type="button"
        onClick={rotate}
        disabled={rotating}
        className="flex items-center gap-2 text-xs font-bold text-fenrix-crimson hover:text-fenrix-crimson/80 transition disabled:opacity-50"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${rotating ? "animate-spin" : ""}`} />
        {rotating ? "Rotating…" : "Rotate Link (revoke old one)"}
      </button>
      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
    </div>
  );
}
