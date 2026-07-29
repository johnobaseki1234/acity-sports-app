"use client";

import { useState, useEffect } from "react";
import { X } from "lucide-react";
import type { Player } from "@/lib/supabase/types";

type Props = {
  players: Player[];
  teamName: string;
  eventLabel: string;
  onSelect: (player: Player) => void;
  onCancel: () => void;
};

export function PlayerPicker({ players, teamName, eventLabel, onSelect, onCancel }: Props) {
  // Keyboard fast-path: type a jersey number then Enter to pick that player.
  const [typed, setTyped] = useState("");
  const match = typed ? players.find((p) => String(p.jersey_number) === typed) : undefined;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        setTyped((prev) => (prev + e.key).slice(0, 3));
      } else if (e.key === "Backspace") {
        e.preventDefault();
        setTyped((prev) => prev.slice(0, -1));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const hit = players.find((p) => String(p.jersey_number) === typed);
        if (hit) onSelect(hit);
      } else if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [typed, players, onSelect, onCancel]);

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end">
      <div className="bg-gray-800 w-full rounded-t-2xl max-h-[70vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
          <div>
            <p className="font-bold text-white">{eventLabel}</p>
            <p className="text-xs text-gray-400">
              {teamName} — select player
              <span className="ml-1 hidden sm:inline text-gray-500">· type jersey # + Enter</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {typed && (
              <span className={`grid place-items-center h-8 min-w-8 px-2 rounded-lg font-black tabular-nums ${match ? "bg-fenrix-volt text-black" : "bg-gray-700 text-gray-300"}`}>
                {typed}{match ? ` ${match.name.split(" ")[0]}` : ""}
              </span>
            )}
            <button onClick={onCancel} aria-label="Close" className="grid place-items-center h-8 w-8 rounded-lg text-gray-400 hover:text-white hover:bg-gray-700 transition"><X className="h-5 w-5" /></button>
          </div>
        </div>

        {/* Player list */}
        <div className="overflow-y-auto flex-1">
          {players.length === 0 ? (
            <p className="text-gray-500 text-sm text-center py-8">No players added for this team</p>
          ) : (
            players.map((p) => (
              <button
                key={p.id}
                onClick={() => onSelect(p)}
                className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-700 active:bg-gray-600 transition-colors border-b border-gray-700/50 ${match?.id === p.id ? "bg-fenrix-volt/15 ring-1 ring-fenrix-volt/50" : ""}`}
              >
                <div className="w-9 h-9 bg-gray-600 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0">
                  {p.jersey_number}
                </div>
                <div className="text-left">
                  <div className="font-medium text-white">{p.name}</div>
                  <div className="text-xs text-gray-400">{p.position}</div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* No player option for events that are team-level */}
        <div className="border-t border-gray-700 p-3">
          <button
            onClick={() => onSelect({ id: "", name: "Unknown", jersey_number: 0, position: "", secondary_position: null, team_id: "", photo_url: null, is_active: true, created_at: "" })}
            className="w-full text-center text-gray-400 hover:text-white text-sm py-2"
          >
            Skip — no specific player
          </button>
        </div>
      </div>
    </div>
  );
}
