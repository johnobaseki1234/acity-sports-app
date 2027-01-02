"use client";

import { useState, useEffect } from "react";
import { ChevronLeft, Keyboard, Check, Copy, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function CopyDisplayLink({ matchId }: { matchId: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    const url = window.location.origin + "/display/" + encodeURIComponent(matchId);
    try {
      await navigator.clipboard.writeText(url);
      setManual("");
      setCopied(true);
    } catch {
      setManual(url);
    }
  }

  return (
    <div className="min-w-0 px-3">
      <button type="button" onClick={copy} className="fx-tap inline-flex items-center gap-2 py-2 text-sm font-semibold text-fenrix-volt">
        {copied ? <Check size={16} /> : <Copy size={16} />}
        <span aria-live="polite">{copied ? "Display link copied" : "Copy display link"}</span>
      </button>
      {manual && <input aria-label="Public display link" readOnly value={manual} onFocus={e => e.target.select()} className="block w-full bg-transparent pb-2 text-sm text-white" />}
    </div>
  );
}

const DEVICE_ROLE_META: { role: "official" | "home" | "away"; label: string }[] = [
  { role: "official", label: "Timekeeper (clock & control)" },
  { role: "home", label: "Home scorer" },
  { role: "away", label: "Away scorer" },
];

/**
 * Secret, match-scoped links a scorer or admin hands to two more people —
 * no Fenrix account required. Each link is backed by a token in
 * match_scorer_tokens (phase-bk); the /score/[token] route resolves it
 * through scorer_token_resolve and every write from that session goes
 * through the matching scorer_token_* RPC instead of a direct table write,
 * since the recipient never gets a Supabase auth session for RLS to key off.
 *
 * Shared by both the football and basketball scorer consoles.
 */
export function DeviceLinks({ matchId }: { matchId: string }) {
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [rotating, setRotating] = useState<string | null>(null);
  const [error, setError] = useState("");
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  useEffect(() => {
    if (!open || Object.keys(tokens).length > 0) return;
    supabase.rpc("admin_list_scorer_tokens", { p_match_id: matchId }).then(({ data, error: rpcError }) => {
      if (rpcError) {
        setError("Couldn't load device links — check your connection and reopen this panel.");
        return;
      }
      const next: Record<string, string> = {};
      for (const row of (data ?? []) as { role: string; token: string }[]) next[row.role] = row.token;
      setTokens(next);
    });
  }, [open, matchId, supabase, tokens]);

  async function copy(role: string, token: string) {
    try {
      await navigator.clipboard.writeText(`${origin}/score/${token}`);
      setCopied(role);
      setTimeout(() => setCopied(null), 2000);
    } catch { /* clipboard blocked — link is still shown */ }
  }

  async function rotate(role: string) {
    if (!confirm("Regenerate this link? The old one will stop working immediately.")) return;
    setRotating(role);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_rotate_scorer_token", {
      p_match_id: matchId,
      p_role: role,
    });
    if (rpcError || !data) {
      setError(`Regenerate failed: ${rpcError?.message ?? "unknown error"}.`);
    } else {
      setTokens((prev) => ({ ...prev, [role]: data as string }));
    }
    setRotating(null);
  }

  return (
    <div className="border-t border-[color:var(--fenrix-line)] bg-white/[0.02]">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="fx-tap w-full flex items-center justify-between px-4 py-2.5 fx-label hover:text-zinc-100"
      >
        <span className="inline-flex items-center gap-2">
          <Keyboard className="h-3.5 w-3.5" /> Assign scoring devices (3-person mode)
        </span>
        {/* Vector chevron. "▲"/"▼" are text glyphs — they render at a
            font-dependent size and can't be rotated or animated. */}
        <ChevronLeft className={`h-4 w-4 shrink-0 transition-transform duration-150 ${open ? "rotate-90" : "-rotate-90"}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2">
          <p className="fx-meta">
            Send each link to that person&apos;s phone — no Fenrix login needed. All three score the same live game together.
          </p>
          {error && <div className="text-xs text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
          {DEVICE_ROLE_META.map(({ role, label }) => {
            const token = tokens[role];
            return (
              <div key={role} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-zinc-200">{label}</div>
                  <div className="fx-meta truncate">{token ? `${origin}/score/${token}` : "Loading…"}</div>
                </div>
                <button
                  onClick={() => token && copy(role, token)}
                  disabled={!token}
                  className="fx-btn fx-btn-sm fx-btn-neutral shrink-0"
                >
                  {copied === role ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied === role ? "Copied" : "Copy"}
                </button>
                <button
                  onClick={() => rotate(role)}
                  disabled={!token || rotating === role}
                  aria-label={`Regenerate ${label} link`}
                  title="Regenerate — invalidates the current link"
                  className="fx-btn fx-btn-sm fx-btn-ghost shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${rotating === role ? "animate-spin" : ""}`} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Continuous counting match clock — ticks every second while clock_running,
 * anchored to period_start_time. Football shows the cumulative match minute
 * (45' carried into the second half); basketball/volleyball count the period.
 */
export function LiveClock({
  startedAt,
  running,
  period,
  sportSlug,
  periodLengthMinutes = 45,
}: {
  startedAt: string | null;
  running: boolean;
  period: number;
  sportSlug: string;
  /** Football half length — carries the right base into the second half. */
  periodLengthMinutes?: number;
}) {
  const [mounted, setMounted] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  // Render only after mount — Date.now() output can't be server-rendered safely.
  if (!mounted || !startedAt) return null;

  const elapsedMs = Math.max(0, Date.now() - new Date(startedAt).getTime());
  const baseMs = sportSlug === "football" ? Math.max(0, period - 1) * periodLengthMinutes * 60 * 1000 : 0;
  const totalMs = baseMs + elapsedMs;
  const mins = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);

  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg bg-fenrix-volt/10 border border-fenrix-volt/25 px-2.5 py-1">
      <span className={`h-1.5 w-1.5 rounded-full bg-fenrix-volt ${running ? "animate-pulse" : "opacity-40"}`} />
      <span className="font-mono font-black text-fenrix-volt tabular-nums text-sm leading-none">
        {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
      </span>
      {!running && <span className="text-[9px] font-bold text-fenrix-volt/60 uppercase">paused</span>}
    </div>
  );
}

export function LineupRetry({ loading, reload }: { loading: boolean; reload: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-2 rounded-xl bg-amber-400/10 p-3 text-left text-xs text-amber-200">
      <span>Couldn’t check lineups or suspensions. Your picks are still here.</span>
      <button type="button" disabled={loading} onClick={reload} className="fx-btn fx-btn-sm fx-btn-neutral shrink-0">
        {loading ? "Checking…" : "Try again"}
      </button>
    </div>
  );
}

export function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      {/* Label + hairline rule — the structural divider the section headers
          previously implied with a bare margin. */}
      <div className="mb-2 flex items-center gap-3">
        <p className="fx-label shrink-0">{label}</p>
        <span aria-hidden className="fx-rule-x flex-1" />
      </div>
      {children}
    </div>
  );
}
