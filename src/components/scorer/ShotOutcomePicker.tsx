"use client";

import { useEffect } from "react";
import { Check, X } from "lucide-react";
import { PickerShell, PickerOption } from "./PickerShell";

type Props = {
  /** e.g. "2PT — LIO". Shown as the modal title. */
  title: string;
  madeHint?: string;
  missHint?: string;
  /** Keys that select made / missed, echoed in the header hint. */
  madeKey?: string;
  missKey?: string;
  onResolve: (made: boolean) => void;
  onCancel: () => void;
};

/**
 * Made / Missed — the first step of every basketball attempt.
 *
 * Uses the same PickerShell as the assist step, so the scorer's eye lands on
 * the same card in the same place for every decision in the sequence
 * (outcome → zone → shooter → assist).
 */
export function ShotOutcomePicker({
  title,
  madeHint,
  missHint,
  madeKey = "m",
  missKey = "x",
  onResolve,
  onCancel,
}: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === madeKey) {
        e.preventDefault();
        onResolve(true);
      } else if (key === missKey) {
        e.preventDefault();
        onResolve(false);
      } else if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [madeKey, missKey, onResolve, onCancel]);

  return (
    <PickerShell
      title={title}
      hint={`${madeKey.toUpperCase()} = made · ${missKey.toUpperCase()} = miss`}
      onCancel={onCancel}
    >
      <PickerOption tone="make" onClick={() => onResolve(true)}>
        <span className="flex items-center gap-2 text-lg font-black">
          <Check className="h-5 w-5" /> Made
        </span>
        {madeHint && <span className="block text-xs font-medium opacity-75 mt-0.5">{madeHint}</span>}
      </PickerOption>
      <PickerOption tone="miss" onClick={() => onResolve(false)}>
        <span className="flex items-center gap-2 text-lg font-black">
          <X className="h-5 w-5" /> Missed
        </span>
        {missHint && <span className="block text-xs font-medium opacity-75 mt-0.5">{missHint}</span>}
      </PickerOption>
    </PickerShell>
  );
}
