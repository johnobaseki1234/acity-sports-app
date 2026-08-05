"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Users, CalendarClock, ShieldAlert, Plus, Trash2, Pencil, Radar, Send, Lock, CheckCircle2, XCircle, Clock3 } from "lucide-react";
import { RemoteImage } from "@/components/ui/RemoteImage";

type Team = { id: string; name: string; short_name: string; logo_url: string | null; primary_color: string };
type Player = {
  id: string;
  name: string;
  jersey_number: number;
  position: string | null;
  secondary_position: string | null;
  photo_url: string | null;
  status: string;
};
type MatchRow = {
  id: string;
  scheduled_at: string;
  status: string;
  home_team_id: string;
  away_team_id: string;
  home_team?: { name: string } | null;
  away_team?: { name: string } | null;
  season?: { name: string; sport?: { slug: string } | null } | null;
};

export function CoachConsole({ token }: { token: string }) {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<Team | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [tab, setTab] = useState<"roster" | "matches" | "recruit">("roster");
  const [roster, setRoster] = useState<Player[]>([]);
  const [matches, setMatches] = useState<MatchRow[]>([]);

  useEffect(() => {
    async function load() {
      const { data: teamRows, error } = await supabase.rpc("coach_get_team", { p_token: token });
      const resolvedTeam = teamRows?.[0] as Team | undefined;
      if (error || !resolvedTeam) {
        setInvalid(true);
        setLoading(false);
        return;
      }
      setTeam(resolvedTeam);

      const [{ data: rosterRows }, { data: matchRows }] = await Promise.all([
        supabase.rpc("coach_list_roster", { p_token: token }),
        supabase
          .from("matches")
          .select(`
            id, scheduled_at, status, home_team_id, away_team_id,
            home_team:teams!matches_home_team_id_fkey(name),
            away_team:teams!matches_away_team_id_fkey(name),
            season:seasons(name, sport:sports(slug))
          `)
          .in("status", ["scheduled", "live", "halftime"])
          .or(`home_team_id.eq.${resolvedTeam.id},away_team_id.eq.${resolvedTeam.id}`)
          .order("scheduled_at"),
      ]);

      setRoster((rosterRows ?? []) as Player[]);
      setMatches((matchRows ?? []) as unknown as MatchRow[]);
      setLoading(false);
    }
    load();
  }, [token, supabase]);

  async function refreshRoster() {
    const { data } = await supabase.rpc("coach_list_roster", { p_token: token });
    setRoster((data ?? []) as Player[]);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-white/10 border-t-fenrix-volt rounded-full animate-spin" />
      </div>
    );
  }

  if (invalid || !team) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center">
        <ShieldAlert className="h-10 w-10 text-fenrix-crimson" />
        <h1 className="text-xl font-black text-white">Invalid or expired link</h1>
        <p className="text-sm text-zinc-400 max-w-sm">
          This coach link no longer works — ask your club admin for a fresh one.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center gap-3">
        {team.logo_url ? (
          <div className="relative h-12 w-12 rounded-2xl overflow-hidden bg-white/5 border border-white/10">
            <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="48px" />
          </div>
        ) : (
          <span
            className="grid place-items-center h-12 w-12 rounded-2xl text-sm font-black text-white shrink-0"
            style={{ background: team.primary_color }}
          >
            {team.short_name}
          </span>
        )}
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-fenrix-volt">Coach Console</p>
          <h1 className="text-xl font-black text-white">{team.name}</h1>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setTab("roster")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            tab === "roster" ? "bg-fenrix-volt text-black" : "bg-white/5 text-zinc-300"
          }`}
        >
          <Users className="h-4 w-4" /> Roster
        </button>
        <button
          onClick={() => setTab("matches")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            tab === "matches" ? "bg-fenrix-volt text-black" : "bg-white/5 text-zinc-300"
          }`}
        >
          <CalendarClock className="h-4 w-4" /> Matches
        </button>
        <button
          onClick={() => setTab("recruit")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            tab === "recruit" ? "bg-fenrix-volt text-black" : "bg-white/5 text-zinc-300"
          }`}
        >
          <Radar className="h-4 w-4" /> Recruit
        </button>
      </div>

      {tab === "roster" ? (
        <RosterTab token={token} roster={roster} onChange={refreshRoster} />
      ) : tab === "matches" ? (
        <MatchesTab matches={matches} teamId={team.id} token={token} />
      ) : (
        <RecruitTab token={token} />
      )}
    </div>
  );
}

function RosterTab({ token, roster, onChange }: { token: string; roster: Player[]; onChange: () => void }) {
  const supabase = createClient();
  const [editing, setEditing] = useState<Player | "new" | null>(null);
  const [error, setError] = useState("");

  const active = roster.filter((p) => p.status !== "retired");

  async function retire(playerId: string) {
    if (!confirm("Retire this player? They'll stay on record but drop out of future lineups.")) return;
    const { error } = await supabase.rpc("coach_retire_player", { p_token: token, p_player_id: playerId });
    if (error) {
      setError(error.message);
      return;
    }
    onChange();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300">Squad ({active.length})</h2>
        <button
          onClick={() => setEditing("new")}
          className="flex items-center gap-1.5 text-xs font-bold bg-fenrix-volt text-black px-3 py-1.5 rounded-lg"
        >
          <Plus className="h-3.5 w-3.5" /> Add Player
        </button>
      </div>

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      <div className="space-y-2">
        {active.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              {p.photo_url ? (
                <div className="relative h-9 w-9 rounded-lg overflow-hidden bg-zinc-800">
                  <RemoteImage src={p.photo_url} alt="" className="object-cover" sizes="36px" />
                </div>
              ) : (
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 text-xs font-black text-zinc-400">
                  #{p.jersey_number}
                </span>
              )}
              <div className="min-w-0">
                <p className="font-bold text-white text-sm truncate">{p.name}</p>
                <p className="text-[11px] text-zinc-500">{p.position ?? "—"} · #{p.jersey_number}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button onClick={() => setEditing(p)} className="p-2 text-zinc-400 hover:text-fenrix-volt transition" aria-label="Edit">
                <Pencil className="h-4 w-4" />
              </button>
              <button onClick={() => retire(p.id)} className="p-2 text-zinc-400 hover:text-fenrix-crimson transition" aria-label="Retire">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
        {active.length === 0 && <p className="text-sm text-zinc-500 italic py-4 text-center">No players yet — add your first one.</p>}
      </div>

      {editing && (
        <PlayerEditor
          token={token}
          player={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChange();
          }}
        />
      )}
    </div>
  );
}

function PlayerEditor({
  token,
  player,
  onClose,
  onSaved,
}: {
  token: string;
  player: Player | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = createClient();
  const [name, setName] = useState(player?.name ?? "");
  const [jersey, setJersey] = useState(player?.jersey_number != null ? String(player.jersey_number) : "");
  const [position, setPosition] = useState(player?.position ?? "");
  const [secondaryPosition, setSecondaryPosition] = useState(player?.secondary_position ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!name.trim() || !jersey.trim()) {
      setError("Name and jersey number are required.");
      return;
    }
    setSaving(true);
    setError("");
    const { error } = await supabase.rpc("coach_upsert_player", {
      p_token: token,
      p_player_id: player?.id ?? null,
      p_name: name.trim(),
      p_jersey_number: parseInt(jersey),
      p_position: position || null,
      p_secondary_position: secondaryPosition || null,
      p_photo_url: null,
    });
    setSaving(false);
    if (error) {
      setError(error.message);
      return;
    }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-sm bg-zinc-900 border border-white/10 rounded-2xl p-5 space-y-3">
        <h3 className="font-black text-white">{player ? "Edit Player" : "Add Player"}</h3>
        <input className="input" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" placeholder="Jersey Number" type="number" value={jersey} onChange={(e) => setJersey(e.target.value)} />
        <input className="input" placeholder="Position" value={position} onChange={(e) => setPosition(e.target.value)} />
        <input className="input" placeholder="Secondary Position (optional)" value={secondaryPosition} onChange={(e) => setSecondaryPosition(e.target.value)} />
        {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
        <div className="flex gap-2 pt-1">
          <button onClick={save} disabled={saving} className="flex-1 btn-primary disabled:opacity-50">
            {saving ? "Saving…" : "Save"}
          </button>
          <button onClick={onClose} className="btn-ghost">Cancel</button>
        </div>
      </div>
    </div>
  );
}

function MatchesTab({ matches, teamId, token }: { matches: MatchRow[]; teamId: string; token: string }) {
  if (matches.length === 0) {
    return <p className="text-sm text-zinc-500 italic py-8 text-center">No upcoming matches scheduled.</p>;
  }

  return (
    <div className="space-y-2">
      {matches.map((m) => {
        const opponent = m.home_team_id === teamId ? m.away_team?.name : m.home_team?.name;
        const venueSide = m.home_team_id === teamId ? "Home" : "Away";
        return (
          <Link
            key={m.id}
            href={`/coach/${token}/match/${m.id}`}
            className="flex items-center justify-between gap-3 p-4 rounded-xl bg-white/5 border border-white/10 hover:border-fenrix-volt/40 transition"
          >
            <div className="min-w-0">
              <p className="font-bold text-white text-sm truncate">vs {opponent ?? "TBD"}</p>
              <p className="text-[11px] text-zinc-500">
                {venueSide} · {m.season?.name} · {new Date(m.scheduled_at).toLocaleString()}
              </p>
            </div>
            <span className="text-[10px] font-black uppercase text-fenrix-volt shrink-0">Set Lineup</span>
          </Link>
        );
      })}
    </div>
  );
}

// ── Recruit: scout free agents, send invites, track their status ─────────────

type FreeAgent = {
  id: string;
  name: string;
  jersey_number: number;
  position: string | null;
  height_cm: number | null;
  photo_url: string | null;
};

type OutgoingRequest = {
  id: string;
  player_id: string;
  player_name: string;
  jersey_number: number;
  status: "pending" | "approved_by_player" | "rejected" | "completed";
  created_at: string;
};

const REQUEST_STATUS_META: Record<OutgoingRequest["status"], { label: string; className: string; Icon: typeof Clock3 }> = {
  pending: { label: "Pending league office", className: "bg-amber-400/10 text-amber-400 border-amber-400/25", Icon: Clock3 },
  approved_by_player: { label: "Player accepted", className: "bg-blue-500/10 text-blue-400 border-blue-500/25", Icon: CheckCircle2 },
  rejected: { label: "Rejected", className: "bg-fenrix-crimson/10 text-fenrix-crimson border-fenrix-crimson/25", Icon: XCircle },
  completed: { label: "Completed", className: "bg-fenrix-volt/10 text-fenrix-volt border-fenrix-volt/25", Icon: CheckCircle2 },
};

function RecruitTab({ token }: { token: string }) {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [windowOpen, setWindowOpen] = useState(true);
  const [freeAgents, setFreeAgents] = useState<FreeAgent[]>([]);
  const [requests, setRequests] = useState<OutgoingRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const [{ data: settings }, { data: agents }, { data: reqs }] = await Promise.all([
        supabase.from("site_settings").select("transfer_window_open").eq("id", 1).maybeSingle(),
        supabase
          .from("players")
          .select("id, name, jersey_number, position, height_cm, photo_url")
          .eq("is_free_agent", true)
          .eq("is_active", true)
          .order("name"),
        supabase.rpc("coach_list_transfer_requests", { p_token: token }),
      ]);
      setWindowOpen(settings?.transfer_window_open !== false);
      setFreeAgents((agents ?? []) as FreeAgent[]);
      setRequests((reqs ?? []) as OutgoingRequest[]);
      setLoading(false);
    }
    load();
  }, [token, supabase]);

  async function invite(playerId: string) {
    setError("");
    setBusyId(playerId);
    const { error } = await supabase.rpc("coach_send_transfer_request", {
      p_token: token,
      p_player_id: playerId,
    });
    setBusyId(null);
    if (error) {
      setError(error.message);
      return;
    }
    const { data: reqs } = await supabase.rpc("coach_list_transfer_requests", { p_token: token });
    setRequests((reqs ?? []) as OutgoingRequest[]);
  }

  if (loading) {
    return <p className="text-sm text-zinc-500 italic py-8 text-center">Loading available players…</p>;
  }

  const invitedIds = new Set(
    requests.filter((r) => r.status === "pending" || r.status === "approved_by_player").map((r) => r.player_id)
  );

  return (
    <div className="space-y-6">
      {!windowOpen && (
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/70 px-3.5 py-2.5 text-xs font-bold text-zinc-400">
          <Lock className="h-3.5 w-3.5" /> The transfer window is closed — invites reopen when the league office unlocks it.
        </div>
      )}

      {error && <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}

      {/* Open market */}
      <div>
        <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300 mb-2">
          Available Players ({freeAgents.length})
        </h2>
        {freeAgents.length === 0 ? (
          <p className="text-sm text-zinc-500 italic py-6 text-center">No unattached players available right now.</p>
        ) : (
          <div className="space-y-2">
            {freeAgents.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/5 border border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  {p.photo_url ? (
                    <div className="relative h-9 w-9 rounded-lg overflow-hidden bg-zinc-800">
                      <RemoteImage src={p.photo_url} alt="" className="object-cover" sizes="36px" />
                    </div>
                  ) : (
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 text-xs font-black text-zinc-400">
                      #{p.jersey_number}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-white text-sm truncate">{p.name}</p>
                    <p className="text-[11px] text-zinc-500">
                      {p.position ?? "—"}
                      {p.height_cm ? ` · ${p.height_cm}cm` : ""} · Unattached
                    </p>
                  </div>
                </div>
                {invitedIds.has(p.id) ? (
                  <span className="text-[10px] font-black uppercase text-zinc-500 shrink-0">Invited</span>
                ) : (
                  <button
                    onClick={() => invite(p.id)}
                    disabled={!windowOpen || busyId === p.id}
                    className="flex items-center gap-1.5 text-xs font-bold bg-fenrix-volt text-black px-3 py-1.5 rounded-lg shrink-0 disabled:opacity-40 active:scale-95 transition"
                  >
                    <Send className="h-3.5 w-3.5" /> {busyId === p.id ? "Sending…" : "Invite to Team"}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Outgoing requests */}
      <div>
        <h2 className="text-sm font-black uppercase tracking-wider text-zinc-300 mb-2">
          My Requests ({requests.length})
        </h2>
        {requests.length === 0 ? (
          <p className="text-sm text-zinc-500 italic py-6 text-center">
            No requests yet — invite a free agent above. The league office confirms each move with the player.
          </p>
        ) : (
          <div className="space-y-2">
            {requests.map((r) => {
              const meta = REQUEST_STATUS_META[r.status];
              return (
                <div key={r.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/5 border border-white/10">
                  <div className="min-w-0">
                    <p className="font-bold text-white text-sm truncate">
                      {r.player_name} <span className="text-zinc-500 font-semibold">#{r.jersey_number}</span>
                    </p>
                    <p className="text-[11px] text-zinc-500">{new Date(r.created_at).toLocaleDateString()}</p>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wide shrink-0 ${meta.className}`}>
                    <meta.Icon className="h-3 w-3" /> {meta.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
