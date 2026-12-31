"use client";

import { useRef, useState } from "react";
import { ArrowRightLeft, CheckCircle, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { controlBlockReason } from "@/lib/scorer/controlGate";
import type { useScorerEngine } from "@/lib/scorer/useScorerEngine";

type Engine = ReturnType<typeof useScorerEngine>;

// A same-device change of operator only. This never grants access or moves
// another device's queue. Verify again at acceptance, even after a clean check.
export function Handover({ engine }: { engine: Engine }) {
  const { match, role, saving, isOnline, queueSize, isFlushing, review, orderedEvents } = engine;
  const dialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const latest = orderedEvents.find(event => !event.voided_at);
  const fields = ["home_score", "away_score", "status", "current_period", "home_shootout_score", "away_shootout_score"] as const;
  const key = JSON.stringify([match.id, role, ...fields.map(k => match[k]), latest?.id, queueSize, review?.tempId, isOnline, saving, isFlushing]);
  const current = useRef(key);
  current.current = key;
  const blocked = !isOnline || saving || isFlushing || queueSize > 0 || !!review;
  const verified = !blocked && ready === key;
  const roleName = { full: "Full scorer", official: "Timekeeper", home: "Home scorer", away: "Away scorer" }[role];

  async function verify(accept: boolean) {
    setChecking(true);
    setError("");
    try {
      const reason = await controlBlockReason(match.id, navigator.onLine);
      if (reason) { setReady(""); setError(reason); return; }
      const { data, error } = await createClient().from("matches")
        .select("home_score,away_score,status,current_period,home_shootout_score,away_shootout_score")
        .eq("id", match.id).single();
      if (!data || error) throw new Error();
      // A second tab can enqueue a play during the server read, before the
      // current console's React state reflects the new pending event.
      const pending = await controlBlockReason(match.id, navigator.onLine);
      if (!dialog.current?.open) return;
      if (pending) { setReady(""); setError(pending); return; }
      if (!navigator.onLine || key !== current.current || fields.some(field => (data[field] ?? null) !== (match[field] ?? null))) {
        setReady("");
        setError("The match changed or the saved score differs. Check the event log and retry.");
      } else if (accept) {
        dialog.current?.close();
        setAccepted(true);
        setTimeout(() => setAccepted(false), 3000);
      } else {
        setReady(key);
      }
    } catch {
      setReady("");
      setError("Unable to confirm the saved score. Reconnect and retry.");
    } finally {
      setChecking(false);
    }
  }

  if (match.status !== "live" && match.status !== "halftime") return null;
  return (
    <>
      <button type="button" disabled={checking} onClick={() => {
        setError(""); setReady(""); dialog.current?.showModal();
        if (!blocked) void verify(false);
      }} className="fx-btn min-h-11 shrink-0 px-3 text-sm text-zinc-200">
        <ArrowRightLeft size={16} />{accepted ? "Shift started" : "Hand over"}
      </button>
      <dialog ref={dialog} aria-label="Scorer handover" className="m-auto w-[min(94vw,28rem)] rounded-3xl border border-white/10 bg-zinc-900 p-5 text-white backdrop:bg-black/80">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black">Scorer handover</h2>
          <button type="button" className="fx-btn h-11 w-11 rounded-xl bg-white/5" aria-label="Cancel handover" onClick={() => dialog.current?.close()}><X size={18} /></button>
        </div>
        <div className="my-4 rounded-2xl bg-black/30 p-4 text-center">
          <p className="fx-label">{match.status === "halftime" ? "Break" : "Live"} · {engine.periodLabel()}</p>
          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm font-bold">
            <span>{match.home_team?.name}</span>
            <strong className="text-3xl tabular-nums text-fenrix-volt">{match.home_score} – {match.away_score}</strong>
            <span>{match.away_team?.name}</span>
          </div>
          {match.home_shootout_score != null && <p>Penalties {match.home_shootout_score} – {match.away_shootout_score}</p>}
        </div>
        <p className="font-bold">{roleName} · Same device</p>
        <p className="mt-1 text-sm text-zinc-300">Pass this device to the next authorized scorer. Check the score and period together. The game clock continues as usual.</p>
        <div role="status" className="my-4 text-sm">
          {blocked ? <p className="text-amber-300">{!isOnline ? "Reconnect before handing over." : queueSize || review ? "Sync or review pending events on this device first." : "Wait for scoring to finish syncing."}</p> :
            checking ? "Checking this device and the saved score…" :
            verified ? <p className="flex items-center gap-2 text-fenrix-volt"><CheckCircle size={17} /> Queue clear · Score and period verified</p> :
            <p className="text-amber-300">{error || "Check the match again before handing over."}</p>}
        </div>
        <button type="button" disabled={blocked || checking} onClick={() => verify(verified)}
          className="fx-btn fx-btn-lg fx-btn-volt w-full">{verified ? "Take over scoring" : "Check again"}</button>
      </dialog>
    </>
  );
}
