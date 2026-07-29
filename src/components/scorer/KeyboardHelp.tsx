"use client";

import { useState, useEffect } from "react";
import { X, RotateCcw, Keyboard } from "lucide-react";
import {
  type Keymap,
  DEFAULT_KEYMAP,
  SLOT_LABELS,
  CONTROL_LABELS,
  saveKeymap,
} from "@/lib/scorer/hotkeys";

type Props = {
  keymap: Keymap;
  onChange: (map: Keymap) => void;
  onClose: () => void;
  homeShort: string;
  awayShort: string;
};

/** View + remap the desktop scoring hotkeys. Click a key, then press the new key. */
export function KeyboardHelp({ keymap, onChange, onClose, homeShort, awayShort }: Props) {
  const [listening, setListening] = useState<string | null>(null);

  useEffect(() => {
    if (!listening) return;
    const target = listening;
    function onKey(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") { setListening(null); return; }
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const next: Keymap = { ...keymap };
      // Clear any other action currently bound to this key (no duplicates).
      for (const action of Object.keys(next)) {
        if (next[action]?.toLowerCase() === key) next[action] = "";
      }
      next[target] = key;
      onChange(next);
      saveKeymap(next);
      setListening(null);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listening, keymap, onChange]);

  function reset() {
    onChange({ ...DEFAULT_KEYMAP });
    saveKeymap({ ...DEFAULT_KEYMAP });
  }

  const KeyBtn = ({ action }: { action: string }) => {
    const isListening = listening === action;
    const val = keymap[action];
    return (
      <button
        onClick={() => setListening(action)}
        className={`grid place-items-center h-9 min-w-9 px-2 rounded-lg font-black uppercase text-sm transition ${
          isListening
            ? "bg-fenrix-volt text-black animate-pulse"
            : val
            ? "bg-gray-700 text-white hover:bg-gray-600"
            : "bg-gray-800 text-gray-500 hover:bg-gray-700 border border-dashed border-gray-600"
        }`}
      >
        {isListening ? "press…" : val || "—"}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
      <div className="bg-gray-900 rounded-3xl w-full max-w-lg p-6 border border-gray-800 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-fenrix-volt" /> Scoring Hotkeys
          </h2>
          <button onClick={onClose} aria-label="Close" className="grid place-items-center h-8 w-8 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-xs text-gray-400 mb-5">
          Click a key then press the new one to rebind. Shots: press the shot key,
          then <b className="text-gray-200">{keymap.shot_2 || "2"}</b>/<b className="text-gray-200">{keymap.shot_3 || "3"}</b>,
          then <b className="text-gray-200">{keymap.made || "m"}</b>/<b className="text-gray-200">{keymap.miss || "x"}</b>,
          then type the jersey # + Enter.
        </p>

        <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-2 items-center">
          <div />
          <div className="text-[11px] font-bold uppercase text-gray-500 text-center">{homeShort || "Home"}</div>
          <div className="text-[11px] font-bold uppercase text-gray-500 text-center">{awayShort || "Away"}</div>
          {SLOT_LABELS.map(({ slot, label }) => (
            <div key={slot} className="contents">
              <div className="text-sm font-medium text-gray-200">{label}</div>
              <KeyBtn action={`home_${slot}`} />
              <KeyBtn action={`away_${slot}`} />
            </div>
          ))}
        </div>

        <div className="mt-6 pt-4 border-t border-gray-800">
          <p className="text-[11px] font-bold uppercase text-gray-500 mb-2">Shot resolution</p>
          <div className="flex flex-wrap gap-3">
            {CONTROL_LABELS.map(({ action, label }) => (
              <div key={action} className="flex items-center gap-2">
                <span className="text-sm text-gray-300">{label}</span>
                <KeyBtn action={action} />
              </div>
            ))}
          </div>
        </div>

        <button
          onClick={reset}
          className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-gray-300 hover:text-white bg-gray-800 hover:bg-gray-700 rounded-xl px-4 py-2.5 transition"
        >
          <RotateCcw className="h-4 w-4" /> Reset to defaults
        </button>
      </div>
    </div>
  );
}
