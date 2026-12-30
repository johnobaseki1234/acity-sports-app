"use client";

import { useRef, useState } from "react";
import { ListPlus, X } from "lucide-react";
import { foulAreas, foulReasons } from "@/lib/match/teamFouls";

export function TeamFoul({ team, count, disabled, record }: {
  team: string;
  count: number;
  disabled: boolean;
  record: (details?: Record<string, string>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [area, setArea] = useState("");
  const option = (value: string, current: string, choose: (s: string) => void) => (
    <button key={value} type="button" aria-pressed={current === value}
      onClick={() => choose(current === value ? "" : value)}
      className={`fx-btn min-h-12 rounded-xl px-2 text-sm ${current === value ? "fx-btn-outline-volt" : "fx-btn-neutral"}`}>
      {value}
    </button>
  );
  return (
    <div className="flex min-w-0 items-stretch rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-200">
      <button type="button" disabled={disabled} aria-label={`Team foul for ${team}, ${count} recorded`}
        onClick={() => record()} className="flex min-h-16 min-w-0 flex-1 items-center justify-between gap-1 px-2 text-left disabled:opacity-50 sm:px-4">
        <span className="min-w-0">
          <span className="block truncate text-xs">{team}</span>
          <span className="text-xs font-bold sm:text-sm">+ Team foul</span>
        </span>
        <span className="text-xl font-black tabular-nums">{count}</span>
      </button>
      <button type="button" disabled={disabled} aria-label={`Add foul with details for ${team}`}
        onClick={() => { setArea(""); setReason(""); dialog.current?.showModal(); }}
        className="fx-btn min-w-11 border-l border-amber-400/20 text-sm disabled:opacity-50 sm:px-4">
        <ListPlus size={18} /><span className="hidden sm:inline">Details</span>
      </button>
      <dialog ref={dialog} aria-label="Team foul details" className="m-auto w-[min(94vw,28rem)] rounded-3xl border border-white/10 bg-zinc-900 p-5 text-white backdrop:bg-black/80">
        <div className="flex items-center justify-between gap-2">
          <div><p className="fx-label">{team}</p><h2 className="text-2xl font-black">Team foul</h2></div>
          <button type="button" aria-label="Cancel foul" onClick={() => dialog.current?.close()} className="fx-btn h-11 w-11 rounded-xl bg-white/5"><X size={18} /></button>
        </div>
        <p className="mb-3 mt-5 text-sm font-bold">What happened?</p>
        <div className="grid grid-cols-2 gap-2">{foulReasons.map(value => option(value, reason, setReason))}</div>
        <p className="mb-3 mt-5 text-sm font-bold">Where was it? <span className="font-normal text-zinc-400">From {team}’s side</span></p>
        <div className="grid grid-cols-3 gap-2">{foulAreas.map(value => option(value, area, setArea))}</div>
        <p className="my-4 text-sm text-zinc-400">Counts once for the team. Record cards separately.</p>
        <button type="button" disabled={disabled || (!reason && !area)}
          className="fx-btn fx-btn-lg fx-btn-volt w-full" onClick={() => {
            dialog.current?.close();
            record({ ...(reason && { foul_reason: reason }), ...(area && { foul_area: area }) });
          }}>Log team foul</button>
      </dialog>
    </div>
  );
}
