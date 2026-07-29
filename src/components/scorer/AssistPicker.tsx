"use client";

import { useState, useEffect } from "react";
import { PickerShell, PickerOption } from "./PickerShell";

type Player = {
  id: string;
  name: string;
  jersey_number: string | number;
};

type Props = {
  players: Player[];
  scorerId: string;
  onSelect: (player: Player | null) => void;
  onCancel: () => void;
};

export function AssistPicker({ players, scorerId, onSelect, onCancel }: Props) {
  const assistPlayers = players.filter((player) => player.id !== scorerId);

  // Keyboard: type jersey # + Enter for the assister, or Enter on empty = No Assist.
  const [typed, setTyped] = useState("");
  const match = typed ? assistPlayers.find((p) => String(p.jersey_number) === typed) : undefined;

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
        if (!typed) { onSelect(null); return; }
        const hit = assistPlayers.find((p) => String(p.jersey_number) === typed);
        if (hit) onSelect(hit);
      } else if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [typed, assistPlayers, onSelect, onCancel]);

  return (
    <PickerShell
      title="Select Assister"
      hint="jersey # + Enter · Enter = none"
      onCancel={onCancel}
      banner={
        typed ? (
          <div className={`mb-3 rounded-xl px-4 py-2 font-black tabular-nums ${match ? "bg-fenrix-volt text-black" : "bg-gray-800 text-gray-300"}`}>
            #{typed}{match ? ` — ${match.name}` : " (no match)"}
          </div>
        ) : null
      }
    >
      <PickerOption onClick={() => onSelect(null)}>No Assist</PickerOption>
      {assistPlayers.map((player) => (
        <PickerOption key={player.id} onClick={() => onSelect(player)}>
          <div className="font-semibold">#{player.jersey_number}</div>
          <div className="text-gray-300 font-normal">{player.name}</div>
        </PickerOption>
      ))}
    </PickerShell>
  );
}
