"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, ClipboardList, ShieldCheck } from "lucide-react";
import { addTeamStaff, removeTeamStaff, setSquadRole } from "@/app/admin/teams/staffActions";
import type { Player, StaffRole, TeamStaff } from "@/lib/supabase/types";

const ROLE_LABELS: Record<StaffRole, string> = {
  head_coach: "Head Coach",
  assistant_coach: "Assistant Coach",
  manager: "Manager",
  physio: "Physio",
};

const ROLE_ORDER: StaffRole[] = ["head_coach", "assistant_coach", "manager", "physio"];

export function TeamStaffPanel({
  teamId,
  staff,
  roster,
}: {
  teamId: string;
  staff: TeamStaff[];
  roster: Player[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>("head_coach");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const captain = roster.find((p) => p.squad_role === "captain") ?? null;
  const vice = roster.find((p) => p.squad_role === "vice_captain") ?? null;

  async function add() {
    setError(null);
    setBusy(true);
    const res = await addTeamStaff({ teamId, name, role });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setName("");
    router.refresh();
  }

  async function assign(playerId: string, r: "captain" | "vice_captain") {
    setError(null);
    setBusy(true);
    const res = await setSquadRole({ playerId, teamId, role: playerId ? r : null });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  async function clearRole(playerId: string) {
    setBusy(true);
    await setSquadRole({ playerId, teamId, role: null });
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-lg bg-fenrix-crimson/10 px-3 py-2 text-sm font-semibold text-fenrix-crimson">{error}</p>
      )}

      {/* Coaching staff */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 p-5">
        <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3">
          <ClipboardList className="h-4 w-4 text-fenrix-volt" /> Coaching Staff
        </h2>

        {staff.length === 0 ? (
          <p className="text-sm text-zinc-500 mb-4">No staff added yet.</p>
        ) : (
          <div className="space-y-1.5 mb-4">
            {[...staff]
              .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
              .map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-black/[0.03] dark:bg-white/5 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-zinc-900 dark:text-white truncate">{s.name}</p>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-fenrix-volt">
                      {ROLE_LABELS[s.role]}
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      if (!confirm(`Remove ${s.name}?`)) return;
                      setBusy(true);
                      await removeTeamStaff(s.id, teamId);
                      setBusy(false);
                      router.refresh();
                    }}
                    className="shrink-0 grid h-8 w-8 place-items-center rounded-lg text-fenrix-crimson hover:bg-fenrix-crimson/10 transition"
                    aria-label={`Remove ${s.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex-1 min-w-[10rem]">
            <label className="label">Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kwame Mensah" />
          </div>
          <div>
            <label className="label">Role</label>
            <select className="input" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
              {ROLE_ORDER.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>
          <button onClick={add} disabled={busy || !name.trim()} className="btn-primary gap-2 disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
          </button>
        </div>
      </section>

      {/* Captaincy */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 p-5">
        <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
          <ShieldCheck className="h-4 w-4 text-fenrix-volt" /> Captaincy
        </h2>
        <p className="text-xs text-zinc-500 mb-3">
          Permanent squad roles. If the captain is substituted off, the armband passes to the
          vice-captain automatically for that match.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <RolePicker
            label="Captain"
            current={captain}
            roster={roster}
            excludeId={vice?.id}
            busy={busy}
            onAssign={(id) => assign(id, "captain")}
            onClear={() => captain && clearRole(captain.id)}
          />
          <RolePicker
            label="Vice-Captain"
            current={vice}
            roster={roster}
            excludeId={captain?.id}
            busy={busy}
            onAssign={(id) => assign(id, "vice_captain")}
            onClear={() => vice && clearRole(vice.id)}
          />
        </div>
      </section>
    </div>
  );
}

function RolePicker({
  label,
  current,
  roster,
  excludeId,
  busy,
  onAssign,
  onClear,
}: {
  label: string;
  current: Player | null;
  roster: Player[];
  excludeId?: string;
  busy: boolean;
  onAssign: (playerId: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 dark:border-white/10 p-3">
      <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500 mb-1.5">{label}</p>
      <select
        className="input"
        value={current?.id ?? ""}
        disabled={busy}
        onChange={(e) => (e.target.value ? onAssign(e.target.value) : onClear())}
      >
        <option value="">— None —</option>
        {roster
          .filter((p) => p.id !== excludeId)
          .map((p) => (
            <option key={p.id} value={p.id}>
              #{p.jersey_number} {p.name}
            </option>
          ))}
      </select>
    </div>
  );
}
