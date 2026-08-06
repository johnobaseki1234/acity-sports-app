"use client";

import { useState, useEffect, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { Users, Save, ShieldAlert, CheckCircle, Lock, Send } from "lucide-react";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { fetchSuspendedPlayerIds } from "@/lib/discipline/suspensions";

type Player = {
  id: string;
  name: string;
  jersey_number: number;
  position: string | null;
  photo_url?: string | null;
  status?: string | null;
  is_active?: boolean | null;
};

type PositionSlot = { id: string; label: string; x: number; y: number };

type Props = {
  token: string;
  matchId: string;
  sportSlug: "football" | "basketball";
  squadSize?: number | null;
  scheduledAt?: string | null;
  /** Season this match belongs to — scopes the card-accumulation suspension check. */
  seasonId?: string | null;
};

const BASKETBALL_LOCK_MS = 15 * 60 * 1000;

const FOOTBALL_FORMATIONS: Record<number, PositionSlot[]> = {
  11: [
    { id: "gk", label: "GK", x: 50, y: 88 },
    { id: "lb", label: "LB", x: 15, y: 68 },
    { id: "lcb", label: "LCB", x: 38, y: 70 },
    { id: "rcb", label: "RCB", x: 62, y: 70 },
    { id: "rb", label: "RB", x: 85, y: 68 },
    { id: "lcm", label: "LCM", x: 25, y: 45 },
    { id: "cm", label: "CM", x: 50, y: 48 },
    { id: "rcm", label: "RCM", x: 75, y: 45 },
    { id: "lw", label: "LW", x: 20, y: 20 },
    { id: "st", label: "ST", x: 50, y: 15 },
    { id: "rw", label: "RW", x: 80, y: 20 },
  ],
  10: [
    { id: "gk", label: "GK", x: 50, y: 88 },
    { id: "lb", label: "LB", x: 18, y: 68 },
    { id: "cb", label: "CB", x: 50, y: 72 },
    { id: "rb", label: "RB", x: 82, y: 68 },
    { id: "lcm", label: "LCM", x: 25, y: 45 },
    { id: "cm", label: "CM", x: 50, y: 48 },
    { id: "rcm", label: "RCM", x: 75, y: 45 },
    { id: "lw", label: "LW", x: 22, y: 20 },
    { id: "st", label: "ST", x: 50, y: 15 },
    { id: "rw", label: "RW", x: 78, y: 20 },
  ],
  9: [
    { id: "gk", label: "GK", x: 50, y: 88 },
    { id: "lb", label: "LB", x: 18, y: 68 },
    { id: "cb", label: "CB", x: 50, y: 72 },
    { id: "rb", label: "RB", x: 82, y: 68 },
    { id: "lcm", label: "LCM", x: 30, y: 45 },
    { id: "rcm", label: "RCM", x: 70, y: 45 },
    { id: "lw", label: "LW", x: 25, y: 20 },
    { id: "st", label: "ST", x: 50, y: 15 },
    { id: "rw", label: "RW", x: 75, y: 20 },
  ],
};

const BASKETBALL_FORMATION: PositionSlot[] = [
  { id: "pg", label: "PG", x: 50, y: 78 },
  { id: "sg", label: "SG", x: 20, y: 60 },
  { id: "sf", label: "SF", x: 80, y: 60 },
  { id: "pf", label: "PF", x: 35, y: 35 },
  { id: "c", label: "C", x: 65, y: 25 },
];

function isLineupEligible(p: Player): boolean {
  return p.is_active !== false && p.status !== "alumni" && p.status !== "retired";
}

/** Same UI/logic as the admin LineupBuilder, but every read/write goes through
 * token-gated RPCs (phase-u) instead of direct table access, since the coach
 * console has no login session for RLS to key off of. */
export default function CoachLineupBuilder({ token, matchId, sportSlug, squadSize, scheduledAt, seasonId }: Props) {
  const supabase = createClient();

  const slots = useMemo<PositionSlot[]>(() => {
    if (sportSlug === "basketball") return BASKETBALL_FORMATION;
    const size = squadSize && FOOTBALL_FORMATIONS[squadSize] ? squadSize : 11;
    return FOOTBALL_FORMATIONS[size];
  }, [sportSlug, squadSize]);

  const [roster, setRoster] = useState<Player[]>([]);
  const [suspendedPlayers, setSuspendedPlayers] = useState<Player[]>([]);
  const [lineup, setLineup] = useState<Record<string, string>>({});
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (sportSlug !== "basketball" || !scheduledAt) return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [sportSlug, scheduledAt]);

  const locked =
    sportSlug === "basketball" &&
    !!scheduledAt &&
    now >= new Date(scheduledAt).getTime() - BASKETBALL_LOCK_MS;

  useEffect(() => {
    async function loadLineupData() {
      const { data: players } = await supabase.rpc("coach_list_roster", { p_token: token });
      const eligible = (players as Player[] | null)?.filter(isLineupEligible) ?? [];
      const suspendedIds = await fetchSuspendedPlayerIds(supabase, seasonId);
      setRoster(eligible.filter((p) => !suspendedIds.has(p.id)));
      setSuspendedPlayers(eligible.filter((p) => suspendedIds.has(p.id)));

      const { data: savedLineup } = await supabase.rpc("coach_get_lineup", { p_token: token, p_match_id: matchId });
      if (savedLineup) {
        const initialMap: Record<string, string> = {};
        (savedLineup as { player_id: string; slot_id: string | null; submitted_at: string | null }[]).forEach((row) => {
          if (row.slot_id) initialMap[row.slot_id] = row.player_id;
        });
        setLineup(initialMap);
        setSubmittedAt((savedLineup as { submitted_at: string | null }[]).find((r) => r.submitted_at)?.submitted_at ?? null);
      }
    }
    loadLineupData();
  }, [token, matchId, seasonId, supabase]);

  const handleAssignPlayer = (playerId: string) => {
    if (!selectedSlot || locked) return;
    setLineup((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((key) => {
        if (next[key] === playerId) delete next[key];
      });
      next[selectedSlot] = playerId;
      return next;
    });
    setSelectedSlot(null);
  };

  const handleSaveLineup = async (submit: boolean) => {
    if (locked) {
      setToast({ type: "error", msg: "Lineup is locked — starting five froze 15 minutes before kick-off." });
      return;
    }
    const assigned = Object.keys(lineup).length;
    if (sportSlug === "basketball" && submit && assigned !== 5) {
      setToast({ type: "error", msg: `Basketball requires exactly 5 starters — ${assigned} assigned.` });
      return;
    }
    if (sportSlug === "football" && submit && assigned !== slots.length) {
      setToast({ type: "error", msg: `Fill all ${slots.length} positions before submitting — ${assigned} assigned.` });
      return;
    }
    if (assigned === 0) {
      setToast({ type: "error", msg: "Assign at least one player first." });
      return;
    }

    setSaving(true);
    setToast(null);

    const entries = Object.entries(lineup).map(([slotId, playerId]) => {
      const slot = slots.find((s) => s.id === slotId);
      const player = roster.find((p) => p.id === playerId);
      return {
        player_id: playerId,
        slot_id: slotId,
        position_in_formation: slot?.label ?? slotId.toUpperCase(),
        jersey_number: player?.jersey_number ?? null,
        x: slot?.x ?? null,
        y: slot?.y ?? null,
      };
    });

    const { error } = await supabase.rpc("coach_save_lineup", {
      p_token: token,
      p_match_id: matchId,
      p_entries: entries,
      p_submit: submit,
    });

    setSaving(false);
    if (error) {
      setToast({ type: "error", msg: `Could not save lineup: ${error.message}` });
    } else {
      if (submit) setSubmittedAt(new Date().toISOString());
      setToast({
        type: "success",
        msg: submit
          ? "Lineup submitted — it is now live on the public match page."
          : "Draft saved. It stays hidden from fans until you submit.",
      });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 bg-zinc-900/70 border border-white/10 rounded-2xl p-6 shadow-2xl">
      <div className="lg:col-span-2 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-wider text-zinc-200 flex items-center gap-2">
            <Users className="h-4 w-4 text-fenrix-volt" /> Tactical Pitch Layout
            <span className="text-[10px] font-bold text-zinc-500 normal-case tracking-normal">
              {sportSlug === "basketball" ? "5 starters" : `${slots.length}-aside`}
            </span>
            {submittedAt && (
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 px-2 py-0.5 rounded-full normal-case tracking-normal">
                <CheckCircle className="h-3 w-3" /> Public
              </span>
            )}
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleSaveLineup(false)}
              disabled={saving || locked}
              className="flex items-center gap-2 bg-white/10 hover:bg-white/15 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-200 font-bold text-xs uppercase px-4 py-2 rounded-xl transition-colors border border-white/10"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving…" : "Save Draft"}
            </button>
            <button
              onClick={() => handleSaveLineup(true)}
              disabled={saving || locked}
              className="flex items-center gap-2 bg-fenrix-volt hover:bg-fenrix-volt/90 disabled:bg-zinc-700 disabled:text-zinc-400 text-black font-bold text-xs uppercase px-4 py-2 rounded-xl transition-colors shadow-md shadow-fenrix-volt/20"
            >
              {locked ? <Lock className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
              {locked ? "Locked" : submittedAt ? "Re-Submit" : "Submit Lineup"}
            </button>
          </div>
        </div>

        {locked && (
          <div className="p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border bg-fenrix-crimson/10 border-fenrix-crimson/20 text-fenrix-crimson">
            <Lock className="h-4 w-4" />
            Starting five locked — lineups freeze 15 minutes before kick-off.
          </div>
        )}

        {toast && (
          <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
            toast.type === "success" ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-fenrix-crimson/10 border-fenrix-crimson/20 text-fenrix-crimson"
          }`}>
            {toast.type === "success" ? <CheckCircle className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
            {toast.msg}
          </div>
        )}

        <div className="relative w-full aspect-[4/5] bg-gradient-to-b from-[#0f2419] to-[#07110c] border border-emerald-700/30 rounded-2xl overflow-hidden shadow-inner">
          <div className="absolute inset-x-0 top-0 bottom-1/2 border-b border-white/10" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 rounded-full border border-white/10" />

          {slots.map((slot) => {
            const assignedPlayerId = lineup[slot.id];
            const assignedPlayer = roster.find((p) => p.id === assignedPlayerId);
            const isSelected = selectedSlot === slot.id;

            return (
              <button
                key={slot.id}
                onClick={() => !locked && setSelectedSlot(slot.id)}
                disabled={locked}
                style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group focus:outline-none disabled:cursor-not-allowed"
              >
                <div className={`h-9 w-9 rounded-full flex items-center justify-center font-black text-xs border transition-all ${
                  assignedPlayer
                    ? "bg-zinc-950 text-white border-fenrix-volt scale-105 shadow-[0_0_12px_rgba(204,255,0,0.25)]"
                    : isSelected
                    ? "bg-fenrix-volt text-black border-white animate-bounce"
                    : "bg-white/10 text-white/60 border-white/20 hover:bg-white/20 hover:text-white"
                }`}>
                  {assignedPlayer ? `#${assignedPlayer.jersey_number}` : slot.label}
                </div>
                <span className="mt-1 text-[10px] font-bold text-white bg-black/60 backdrop-blur-sm px-1.5 py-0.5 rounded border border-white/5 whitespace-nowrap max-w-[80px] truncate">
                  {assignedPlayer ? assignedPlayer.name : "Unassigned"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bg-black/30 border border-white/10 rounded-2xl p-4 flex flex-col h-full min-h-[350px]">
        <div className="border-b border-white/10 pb-3 mb-4">
          <h4 className="text-xs font-black uppercase tracking-wider text-zinc-400">
            {locked ? "Lineup Locked" : selectedSlot ? `Assigning ${selectedSlot.toUpperCase()}` : "Select Node on Pitch"}
          </h4>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            {locked
              ? "Kick-off is inside 15 minutes — the starting lineup is frozen."
              : selectedSlot
              ? "Click a candidate below to slot them into position."
              : "Click an open position circle to assign a player. Alumni are excluded automatically."}
          </p>
        </div>

        {suspendedPlayers.length > 0 && (
          <div className="mb-3 p-2.5 rounded-xl text-[11px] font-semibold border bg-fenrix-crimson/10 border-fenrix-crimson/20 text-fenrix-crimson">
            <ShieldAlert className="h-3.5 w-3.5 inline mr-1.5 -mt-0.5" />
            Suspended (card accumulation), unavailable this match:{" "}
            {suspendedPlayers.map((p) => `#${p.jersey_number} ${p.name}`).join(", ")}
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-1 pr-1 max-h-[450px]">
          {roster.map((player) => {
            const currentAssignedSlot = Object.keys(lineup).find((k) => lineup[k] === player.id);
            return (
              <button
                key={player.id}
                disabled={!selectedSlot || locked}
                onClick={() => handleAssignPlayer(player.id)}
                className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left border transition-all text-xs ${
                  !selectedSlot || locked
                    ? "opacity-50 border-transparent cursor-not-allowed"
                    : "border-white/10 hover:border-fenrix-volt bg-zinc-900/70"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {player.photo_url ? (
                    <div className="relative h-7 w-7 shrink-0 rounded-lg overflow-hidden bg-zinc-800 border border-white/10">
                      <RemoteImage src={player.photo_url} alt="" className="object-cover" sizes="28px" />
                    </div>
                  ) : (
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/10 text-[9px] font-black text-zinc-400">
                      #{player.jersey_number}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-zinc-200 truncate">{player.name}</p>
                    <p className="text-[10px] text-zinc-500 mt-0.5">{player.position ?? "—"} · #{player.jersey_number}</p>
                  </div>
                </div>
                {currentAssignedSlot && (
                  <span className="text-[9px] font-black uppercase bg-fenrix-volt/10 border border-fenrix-volt/20 text-fenrix-volt px-1.5 py-0.5 rounded-md">
                    {currentAssignedSlot}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
