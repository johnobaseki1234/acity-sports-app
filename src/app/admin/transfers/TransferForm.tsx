"use client";

import { useMemo, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { logTransfer } from "./actions";
import type { Player, Season, Team, TransferType } from "@/lib/supabase/types";

type Props = {
  players: Player[];
  teams: Team[];
  seasons: Season[];
};

const NOTES_MAX = 280;

// Obvious filler a scorer types just to get past a field, not an actual note.
const PLACEHOLDER_NOTES = new Set([
  "test", "tests", "testing", "asdf", "asdfasdf", "xxx", "xx", "n/a", "na",
  "none", "todo", "tbd", "placeholder", "idk", "-", ".", "...", "??", "?",
]);

/** A genuinely empty/untouched note is fine — the field is optional. Only
 *  reject text that was actually typed but is obvious filler. */
function isPlaceholderNote(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 0) return false;
  if (trimmed.length === 1) return true;
  return PLACEHOLDER_NOTES.has(trimmed);
}

export function TransferForm({ players, teams, seasons }: Props) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  const [playerId, setPlayerId] = useState("");
  const [toTeamId, setToTeamId] = useState("");
  const [seasonId, setSeasonId] = useState(seasons[0]?.id ?? "");
  const [type, setType] = useState<TransferType>("permanent");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [movePlayer, setMovePlayer] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  const player = players.find((p) => p.id === playerId);
  const fromTeam = player?.team ?? null;

  // Group the player dropdown by team for scanability.
  const playersByTeam = useMemo(() => {
    const groups = new Map<string, Player[]>();
    for (const p of players) {
      const key = p.team?.name ?? "Free Agents";
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [players]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (isPlaceholderNote(notes)) {
      setError("That note looks like placeholder text — add a real note or leave the field blank.");
      return;
    }

    setSaving(true);

    const result = await logTransfer({
      player_id: playerId,
      from_team_id: fromTeam?.id ?? null,
      to_team_id: toTeamId || null,
      season_id: seasonId || null,
      transfer_type: type,
      transfer_date: date,
      notes,
      move_player: movePlayer,
    });

    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSuccess("Transfer logged.");
    setPlayerId("");
    setToTeamId("");
    setNotes("");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-zinc-900/70 backdrop-blur-xl rounded-2xl border border-white/10 p-6">
      <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300">Log Transfer</h2>

      <div>
        <label className="label">Player</label>
        <select className="input" value={playerId} onChange={(e) => { setPlayerId(e.target.value); setSuccess(""); }} required>
          <option value="">Select a player…</option>
          {playersByTeam.map(([teamName, group]) => (
            <optgroup key={teamName} label={teamName}>
              {group.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (#{p.jersey_number})
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">From Team</label>
          <input className="input" value={fromTeam?.name ?? (playerId ? "Free Agent" : "—")} disabled />
          <p className="text-[11px] text-gray-400 mt-1">Auto-filled from the player&apos;s current roster.</p>
        </div>
        <div>
          <label className="label">To Team</label>
          <select className="input" value={toTeamId} onChange={(e) => setToTeamId(e.target.value)}>
            <option value="">{type === "free" ? "Released / none" : "Select destination…"}</option>
            {teams
              .filter((t) => t.id !== fromTeam?.id)
              .map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Transfer Type</label>
          <select className="input" value={type} onChange={(e) => setType(e.target.value as TransferType)}>
            <option value="permanent">Permanent</option>
            <option value="loan">Loan</option>
            <option value="free">Free</option>
          </select>
        </div>
        <div>
          <label className="label">Date</label>
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
      </div>

      <div>
        <label className="label">League <span className="text-gray-400 font-normal">(shown under this league&apos;s filter tab)</span></label>
        <select className="input" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
          <option value="">No specific league</option>
          {seasons.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="label">Notes <span className="text-gray-400 font-normal">(optional)</span></label>
        <textarea
          className="input min-h-[70px]"
          value={notes}
          onChange={(e) => setNotes(e.target.value.slice(0, NOTES_MAX))}
          maxLength={NOTES_MAX}
          placeholder="e.g. Season-long loan with recall clause in January."
        />
        <p className={`text-[11px] mt-1 text-right ${notes.length >= NOTES_MAX ? "text-fenrix-crimson" : "text-gray-400"}`}>
          {notes.length} / {NOTES_MAX}
        </p>
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={movePlayer} onChange={(e) => setMovePlayer(e.target.checked)} className="w-4 h-4 rounded" />
        <span className="text-sm font-medium text-zinc-300">Also move the player to the destination team&apos;s roster</span>
      </label>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
      {success && <div className="text-sm text-emerald-400 bg-emerald-500/10 rounded-lg px-3 py-2">{success}</div>}

      <button type="submit" disabled={saving} className="btn-primary disabled:opacity-50">
        {saving ? "Logging…" : "Log Transfer"}
      </button>
    </form>
  );
}
