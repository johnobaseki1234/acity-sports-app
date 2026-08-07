"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft, Undo2, Redo2, Square, Play, X, AlertTriangle, Users, ClipboardList,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { enqueue, getQueue, dequeue } from "@/lib/scorer/offlineQueue";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";
import { notifyMatchStarted, notifyMatchEnded, generateRecapCard } from "@/lib/notifications/client";
import type { Match, Player, Sport, EventTypeConfig, MatchEvent } from "@/lib/supabase/types";
import type { Side, StartingLineup, RotationEvent } from "@/lib/volleyball/rotation";
import { deriveRotationState, positionsByNumber, COURT_ROWS, isLineupComplete } from "@/lib/volleyball/rotation";
import {
  pointToFor, computeSetScore, setResult, isDecidingSet, matchWinner, isSetPoint,
  TIMEOUTS_PER_SET, SUBS_PER_SET, MAX_SETS, POINTS_TO_WIN_SET, POINTS_TO_WIN_DECIDER,
} from "@/lib/volleyball/scoring";

export type ScorerRole = "full" | "official" | "home" | "away";

type Props = {
  match: Match;
  sport: Sport;
  homePlayers: Player[];
  awayPlayers: Player[];
  role?: ScorerRole;
  /** Present only for an anonymous /score/[token] session. Forwarded to the
   *  service-role notification routes, which have no session cookie to check
   *  on that path and authorize against the token instead. */
  scorerToken?: string;
};

type Selected = { side: Side; player: Player } | null;

const getPointTo = (ev: MatchEvent): Side | undefined => (ev.details as { point_to?: Side } | null)?.point_to;

/** Set/match-closing events — a queued point replayed after its set already
 *  ended (audit H10) would resurrect a rally into a finished set. */
const PERIOD_CLOSE_TYPES = new Set(["set_end", "match_end"]);

/** Mirrors useScorerEngine's offline detection so both consoles behave
 *  identically on a dropped connection (audit H10: volleyball never wired
 *  into the same offline queue football/basketball use). */
function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, []);
  return isOnline;
}

// Quick-event skills shown in the right panel (act on the selected player).
// Team-level events (generic point, timeout, sub, challenge) live in the centre.
const SKILL_ORDER = [
  "kill", "ace", "block", "block_assist", "dig", "assist", "free_ball",
  "attack_error", "service_error", "reception_error", "ball_handling_error",
  "net_fault", "foot_fault", "double_contact",
];

export function VolleyballScorerConsole({ match: initialMatch, sport, homePlayers, awayPlayers, role = "full", scorerToken }: Props) {
  const router = useRouter();
  const supabase = createClient();

  /** Identifies this device to the service-role notification routes. */
  const notifyTarget = useMemo(
    () => ({ matchId: initialMatch.id, scorerToken }),
    [initialMatch.id, scorerToken]
  );

  // ── Token-mode write path ────────────────────────────────────────────────
  // Mirrors ScorerConsole exactly. An anonymous /score/[token] device never
  // gets a Supabase auth session, so every RLS policy gating writes here
  // (can_score_match, which reads auth.uid()) can only ever evaluate false for
  // it. Before this, the token page happily RENDERED this console for a
  // volleyball match and then failed every single write — a courtside
  // volunteer could tap through a whole set and record nothing.
  //
  // These three helpers are the only mutating calls in this console; each
  // branches to the matching scorer_token_* RPC when a token is present and
  // otherwise falls through to the identical authenticated table write.
  const insertMatchEvent = useCallback(
    async (payload: {
      match_id: string;
      event_type: string;
      team_id: string | null;
      player_id?: string | null;
      period: number;
      details?: Record<string, unknown> | null;
    }) => {
      if (scorerToken) {
        const { data, error } = await supabase.rpc("scorer_token_insert_event", {
          p_token: scorerToken,
          p_event_type: payload.event_type,
          p_team_id: payload.team_id,
          p_player_id: payload.player_id ?? null,
          p_assist_player_id: null,
          p_period: payload.period,
          p_match_minute: null,
          p_details: payload.details ?? null,
        });
        if (error || !data) return { data: null, error };
        // Reads are public, so enriching needs no token.
        return supabase
          .from("match_events")
          .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
          .eq("id", (data as { id: string }).id)
          .single();
      }
      return supabase
        .from("match_events")
        .insert(payload)
        .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
        .single();
    },
    [scorerToken, supabase]
  );

  const patchMatch = useCallback(
    async (patch: Record<string, unknown>) => {
      if (scorerToken) {
        return supabase.rpc("scorer_token_update_match", { p_token: scorerToken, p_patch: patch });
      }
      return supabase.from("matches").update(patch).eq("id", initialMatch.id);
    },
    [scorerToken, supabase, initialMatch.id]
  );

  const setVoided = useCallback(
    async (id: string, voided: boolean) => {
      if (scorerToken) {
        return supabase.rpc(voided ? "scorer_token_void_event" : "scorer_token_restore_event", {
          p_token: scorerToken,
          p_event_id: id,
        });
      }
      return supabase
        .from("match_events")
        .update({ voided_at: voided ? new Date().toISOString() : null })
        .eq("id", id);
    },
    [scorerToken, supabase]
  );

  const showControls = role === "full" || role === "official";
  const canScoreHome = role === "full" || role === "home";
  const canScoreAway = role === "full" || role === "away";
  const visibleSides: Side[] = role === "home" ? ["home"] : role === "away" ? ["away"] : ["home", "away"];
  const isRoleScoped = role !== "full";

  const [match, setMatch] = useState(initialMatch);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [selected, setSelected] = useState<Selected>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: "info" | "error"; msg: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showLineupDialog, setShowLineupDialog] = useState(false);
  const [showTimeout, setShowTimeout] = useState<Side | null>(null);
  const [showSub, setShowSub] = useState<Side | null>(null);
  const [editing, setEditing] = useState<MatchEvent | null>(null);
  const isOnline = useOnlineStatus();
  const [queueSize, setQueueSize] = useState(0);

  const currentSet = match.current_period ?? 1;
  const eventTypes = (sport.event_types as EventTypeConfig[]) ?? [];
  const typeByName = useMemo(() => new Map(eventTypes.map((e) => [e.type, e])), [eventTypes]);

  const flashToast = useCallback((kind: "info" | "error", msg: string) => {
    setToast({ kind, msg });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // ── Data load + realtime ────────────────────────────────────
  useEffect(() => {
    supabase
      .from("match_events")
      .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
      .eq("match_id", match.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setEvents((data ?? []) as MatchEvent[]));
  }, [match.id, supabase]);

  useEffect(() => {
    const channel = supabase
      .channel(`vb-scorer-${match.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${match.id}` },
        (payload) => setMatch((prev) => ({ ...prev, ...payload.new })))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "match_events", filter: `match_id=eq.${match.id}` },
        async (payload) => {
          const { data } = await supabase.from("match_events")
            .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)").eq("id", payload.new.id).single();
          if (data) setEvents((prev) => prev.some((e) => e.id === data.id) ? prev : [data as MatchEvent, ...prev]);
        })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "match_events", filter: `match_id=eq.${match.id}` },
        async (payload) => {
          const { data } = await supabase.from("match_events")
            .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)").eq("id", payload.new.id).single();
          if (data) setEvents((prev) => prev.map((e) => (e.id === data.id ? (data as MatchEvent) : e)));
        })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "match_events" },
        (payload) => setEvents((prev) => prev.filter((e) => e.id !== payload.old.id)))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [match.id, supabase]);

  // Role-scoped devices leave to the public page at full time.
  useEffect(() => {
    if (isRoleScoped && match.status === "finished") router.push(`/match/${match.id}`);
  }, [isRoleScoped, match.status, match.id, router]);

  const orderedAsc = useMemo(() => reconcileMatchEvents(events, "asc"), [events]);
  const orderedDesc = useMemo(() => reconcileMatchEvents(events, "desc"), [events]);

  // Events belonging to the live set.
  const setEvents_ = useMemo(() => orderedAsc.filter((e) => e.period === currentSet && !e.voided_at), [orderedAsc, currentSet]);

  // Starting lineup for the current set (from its set_start event details).
  const lineup: StartingLineup | null = useMemo(() => {
    const start = setEvents_.find((e) => e.event_type === "set_start");
    const d = start?.details as { lineup?: StartingLineup } | null;
    return d?.lineup ?? null;
  }, [setEvents_]);

  // Rotation-affecting event stream for the current set → live rotation state.
  const rotationEvents: RotationEvent[] = useMemo(() => {
    const out: RotationEvent[] = [];
    for (const e of setEvents_) {
      const pt = getPointTo(e);
      if (pt) { out.push({ kind: "point", pointTo: pt }); continue; }
      if (e.event_type === "substitution") {
        const d = e.details as { player_out_id?: string } | null;
        const side: Side = e.team_id === match.home_team_id ? "home" : "away";
        if (d?.player_out_id && e.player_id) out.push({ kind: "sub", side, playerOut: d.player_out_id, playerIn: e.player_id });
      }
    }
    return out;
  }, [setEvents_, match.home_team_id]);

  const rotation = useMemo(() => (lineup ? deriveRotationState(lineup, rotationEvents) : null), [lineup, rotationEvents]);

  // Current set score from point_to tally.
  const setScore = useMemo(() => {
    const points: Side[] = [];
    for (const e of setEvents_) { const pt = getPointTo(e); if (pt) points.push(pt); }
    return computeSetScore(points);
  }, [setEvents_]);

  const homeSetsWon = match.home_score ?? 0;
  const awaySetsWon = match.away_score ?? 0;
  const decider = isDecidingSet(homeSetsWon, awaySetsWon);
  const setWinner = setResult(setScore.home, setScore.away, decider);
  const setPointSide = isSetPoint(setScore.home, setScore.away, decider);

  const timeoutsUsed = (side: Side) =>
    setEvents_.filter((e) => e.event_type === "timeout" && e.team_id === (side === "home" ? match.home_team_id : match.away_team_id)).length;
  const subsUsed = (side: Side) =>
    setEvents_.filter((e) => e.event_type === "substitution" && e.team_id === (side === "home" ? match.home_team_id : match.away_team_id)).length;

  const teamId = (side: Side) => (side === "home" ? match.home_team_id : match.away_team_id);
  const playersFor = (side: Side) => (side === "home" ? homePlayers : awayPlayers);

  // ── Event logging (optimistic + rollback) ───────────────────
  const logEvent = useCallback(async (
    eventType: string, side: Side, player: Player | null, extraDetails?: Record<string, unknown>,
  ) => {
    setSaving(true);
    const pt = pointToFor(eventType, side);
    const details: Record<string, unknown> = { ...(pt ? { point_to: pt } : {}), ...(extraDetails ?? {}) };
    const tempId = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: MatchEvent = {
      id: tempId, match_id: match.id, event_type: eventType, team_id: teamId(side),
      player_id: player?.id ?? null, assist_player_id: null, period: currentSet, match_minute: null,
      details: Object.keys(details).length ? details : null, created_at: new Date().toISOString(),
      created_by: "", player: player ?? undefined, team: side === "home" ? match.home_team : match.away_team,
    };
    setEvents((prev) => [optimistic, ...prev]);

    const payload = {
      match_id: match.id, event_type: eventType, team_id: teamId(side), player_id: player?.id ?? null,
      assist_player_id: null, period: currentSet, match_minute: null,
      details: Object.keys(details).length ? details : null,
    };

    // A dead spot mid-rally shouldn't lose the point — queue it in IndexedDB
    // and replay on reconnect, same as football/basketball (audit H10).
    if (!isOnline) {
      await enqueue({ tempId, matchId: match.id, payload, scoreEffect: null, createdAt: new Date().toISOString() });
      setQueueSize((n) => n + 1);
      flashToast("info", "Offline — event queued, will sync on reconnect.");
      setSaving(false);
      return;
    }

    const { data: inserted, error } = await insertMatchEvent(payload);

    if (error || !inserted) {
      setEvents((prev) => prev.filter((e) => e.id !== tempId));
      flashToast("error", `Save failed: ${error?.message ?? "unknown"}. Rolled back.`);
      setSaving(false);
      return;
    }
    setEvents((prev) => {
      const without = prev.filter((e) => e.id !== tempId);
      return without.some((e) => e.id === inserted.id) ? without : [inserted as MatchEvent, ...without];
    });
    setSaving(false);
  }, [match, currentSet, insertMatchEvent, flashToast, isOnline]);

  // Load queue count on mount (stale offline events from a previous session).
  useEffect(() => {
    getQueue(match.id).then((events) => setQueueSize(events.length));
  }, [match.id]);

  const flushQueue = useCallback(async () => {
    const queued = await getQueue(match.id);
    if (queued.length === 0) return;

    const { data: closers } = await supabase
      .from("match_events")
      .select("period, event_type")
      .eq("match_id", match.id)
      .in("event_type", [...PERIOD_CLOSE_TYPES]);
    const closedPeriods = new Set((closers ?? []).map((c) => c.period as number).filter((p) => p != null));

    for (const ev of queued) {
      if (closedPeriods.has(ev.payload.period)) {
        setEvents((prev) => prev.filter((e) => e.id !== ev.tempId));
        await dequeue(ev.id!);
        setQueueSize((n) => Math.max(0, n - 1));
        flashToast("error", "A queued event was dropped — its set had already ended before reconnect.");
        continue;
      }
      const { data: inserted, error } = await insertMatchEvent(ev.payload);
      if (error || !inserted) break; // stop on first failure; retry next reconnect
      setEvents((prev) => {
        const without = prev.filter((e) => e.id !== ev.tempId);
        return without.some((e) => e.id === (inserted as MatchEvent).id) ? without : [inserted as MatchEvent, ...without];
      });
      await dequeue(ev.id!);
      setQueueSize((n) => Math.max(0, n - 1));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id, supabase, insertMatchEvent, flashToast]);

  useEffect(() => {
    if (isOnline) flushQueue();
  }, [isOnline, flushQueue]);

  // A rally resolved via a skill/error tied to the selected player. Every
  // right-panel action attributes to the selected player, so a selection is
  // always required here (the forgot-to-select prompt).
  function logSkill(eventType: string) {
    if (!selected) {
      flashToast("info", "Select a player first, then tap the action.");
      return;
    }
    if (selected.side === "home" && !canScoreHome) return;
    if (selected.side === "away" && !canScoreAway) return;
    logEvent(eventType, selected.side, selected.player);
    setSelected(null);
  }

  // Generic point (no skill attribution).
  function logGenericPoint(side: Side) {
    if (side === "home" && !canScoreHome) return;
    if (side === "away" && !canScoreAway) return;
    logEvent("point", side, null);
  }

  // ── Undo / Redo (ledger void / restore) ─────────────────────
  async function voidEvent(id: string) {
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, voided_at: new Date().toISOString() } : e)));
    const { error } = await setVoided(id, true);
    if (error) { setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, voided_at: null } : e))); flashToast("error", `Void failed: ${error.message}`); }
  }
  async function restoreEvent(id: string) {
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, voided_at: null } : e)));
    const { error } = await setVoided(id, false);
    if (error) { setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, voided_at: new Date().toISOString() } : e))); flashToast("error", `Restore failed: ${error.message}`); }
  }
  async function undoLast() {
    const latest = orderedDesc.find((e) => !e.voided_at && !["set_start"].includes(e.event_type));
    if (!latest) { flashToast("info", "Nothing to undo."); return; }
    await voidEvent(latest.id);
  }
  async function redoLast() {
    const lastVoided = [...events].filter((e) => e.voided_at).sort((a, b) => (b.voided_at! > a.voided_at! ? 1 : -1))[0];
    if (!lastVoided) { flashToast("info", "Nothing to redo."); return; }
    await restoreEvent(lastVoided.id);
  }

  // ── Set / match lifecycle ───────────────────────────────────
  async function confirmLineup(newLineup: StartingLineup) {
    setSaving(true);
    const firstSet = match.status === "scheduled";
    if (firstSet) {
      await patchMatch({
        status: "live", current_period: 1, started_at: new Date().toISOString(),
        period_start_time: new Date().toISOString(), clock_running: true,
      });
      notifyMatchStarted(notifyTarget);
    }
    await insertMatchEvent({
      match_id: match.id, event_type: "set_start", team_id: match.home_team_id,
      period: firstSet ? 1 : currentSet, details: { lineup: newLineup },
    });
    setShowLineupDialog(false);
    setSaving(false);
  }

  async function endSet() {
    const winner = setWinner;
    if (!winner && !confirm("This set hasn't reached a winning score. End it anyway?")) return;
    setSaving(true);
    const newHome = homeSetsWon + (winner === "home" ? 1 : 0);
    const newAway = awaySetsWon + (winner === "away" ? 1 : 0);
    const homeSets = [...((match.home_sets ?? []) as number[]), setScore.home];
    const awaySets = [...((match.away_sets ?? []) as number[]), setScore.away];
    const over = matchWinner(newHome, newAway) !== null || currentSet >= MAX_SETS;

    await insertMatchEvent({ match_id: match.id, event_type: "set_end", team_id: match.home_team_id, period: currentSet });
    await patchMatch({
      status: over ? "finished" : "halftime", clock_running: false,
      home_score: newHome, away_score: newAway, home_sets: homeSets, away_sets: awaySets,
      ...(over ? { finished_at: new Date().toISOString() } : {}),
    });

    if (over) {
      await insertMatchEvent({ match_id: match.id, event_type: "match_end", team_id: match.home_team_id, period: currentSet });
      notifyMatchEnded(notifyTarget);
      generateRecapCard(notifyTarget);
      router.push(isRoleScoped ? `/match/${match.id}` : "/admin");
    }
    setSaving(false);
  }

  async function startNextSet() {
    setSaving(true);
    await patchMatch({
      status: "live", current_period: currentSet + 1, period_start_time: new Date().toISOString(), clock_running: true,
    });
    setSaving(false);
  }

  async function endMatchManual() {
    if (!confirm("End the match now? This finalizes the result.")) return;
    setSaving(true);
    await patchMatch({ status: "finished", clock_running: false, finished_at: new Date().toISOString() });
    await insertMatchEvent({ match_id: match.id, event_type: "match_end", team_id: match.home_team_id, period: currentSet });
    notifyMatchEnded(notifyTarget);
    generateRecapCard(notifyTarget);
    router.push(isRoleScoped ? `/match/${match.id}` : "/admin");
    setSaving(false);
  }

  // Prompt for a starting lineup whenever the live set has none yet.
  const needsLineup = match.status === "live" && !lineup;
  useEffect(() => { if (needsLineup && showControls) setShowLineupDialog(true); }, [needsLineup, showControls]);

  const homeName = match.home_team?.short_name ?? "HOME";
  const awayName = match.away_team?.short_name ?? "AWAY";

  return (
    <div className="min-h-screen bg-fenrix-charcoal text-zinc-100 flex flex-col">
      {/* Top bar */}
      <header className="flex items-center justify-between bg-zinc-900/80 border-b border-white/10 px-3 py-2 shrink-0">
        <button onClick={() => router.push(isRoleScoped ? `/match/${match.id}` : "/admin")} className="inline-flex items-center gap-1 text-zinc-400 hover:text-white text-sm">
          <ChevronLeft className="h-4 w-4" /> Back
        </button>
        <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">🏐 Volleyball · {match.season?.name}</span>
        <div className="flex items-center gap-2">
          {!isOnline && (
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-full px-2 py-0.5">
              Offline{queueSize > 0 ? ` · ${queueSize} queued` : ""}
            </span>
          )}
          <span className="text-xs text-zinc-500">{isRoleScoped ? `${role.toUpperCase()} SCORER` : match.venue}</span>
        </div>
      </header>

      {toast && (
        <div role="status" className={`px-4 py-2 text-sm font-semibold flex items-center gap-2 ${toast.kind === "error" ? "bg-fenrix-crimson text-white" : "bg-blue-600 text-white"}`}>
          {toast.kind === "error" && <AlertTriangle className="h-4 w-4" />}{toast.msg}
          <button onClick={() => setToast(null)} className="ml-auto"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Main 5-panel grid (landscape). Rows: [rosters | center | quick] then timeline. */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1fr)] gap-2 p-2 overflow-hidden">
        {/* LEFT — rosters + rotation */}
        <div className="flex flex-col gap-2 overflow-y-auto">
          {visibleSides.map((side) => (
            <RosterPanel
              key={side}
              side={side}
              teamName={side === "home" ? (match.home_team?.name ?? "Home") : (match.away_team?.name ?? "Away")}
              players={playersFor(side)}
              rotation={rotation ? (side === "home" ? rotation.home : rotation.away) : null}
              serverId={rotation?.servingSide === side ? rotation?.serverId ?? null : null}
              selectedId={selected?.side === side ? selected.player.id : null}
              onSelect={(p) => setSelected({ side, player: p })}
            />
          ))}
        </div>

        {/* CENTER — scoreboard + controls */}
        <div className="flex flex-col gap-2 min-h-0">
          <Scoreboard
            homeName={homeName} awayName={awayName}
            setScore={setScore} homeSetsWon={homeSetsWon} awaySetsWon={awaySetsWon}
            setNumber={currentSet} servingSide={rotation?.servingSide ?? null}
            status={match.status} decider={decider}
            timeouts={{ home: TIMEOUTS_PER_SET - timeoutsUsed("home"), away: TIMEOUTS_PER_SET - timeoutsUsed("away") }}
            subs={{ home: SUBS_PER_SET - subsUsed("home"), away: SUBS_PER_SET - subsUsed("away") }}
            setPointSide={setPointSide}
          />

          {match.status === "scheduled" && showControls && (
            <button onClick={() => setShowLineupDialog(true)} disabled={saving}
              className="mx-auto inline-flex items-center gap-2 bg-fenrix-volt hover:bg-fenrix-volt/90 text-black font-black px-6 py-3 rounded-2xl disabled:opacity-50">
              <ClipboardList className="h-5 w-5" /> Set Lineup & Start Match
            </button>
          )}

          {match.status === "halftime" && showControls && (
            <div className="text-center space-y-2">
              <p className="text-sm text-zinc-400">Set {currentSet} complete — {setScore.home}–{setScore.away}</p>
              {matchWinner(homeSetsWon, awaySetsWon) === null && currentSet < MAX_SETS ? (
                <button onClick={startNextSet} disabled={saving}
                  className="inline-flex items-center gap-2 bg-fenrix-volt hover:bg-fenrix-volt/90 text-black font-black px-6 py-3 rounded-2xl disabled:opacity-50">
                  <Play className="h-5 w-5" /> Start Set {currentSet + 1}
                </button>
              ) : (
                <p className="text-fenrix-volt font-black">Match complete</p>
              )}
            </div>
          )}

          {match.status === "live" && lineup && (
            <>
              {/* Point buttons */}
              <div className="grid grid-cols-2 gap-3">
                {(["home", "away"] as Side[]).map((side) => {
                  const canScore = side === "home" ? canScoreHome : canScoreAway;
                  if (!canScore) return <div key={side} />;
                  return (
                    <button key={side} onClick={() => logGenericPoint(side)} disabled={saving}
                      className="min-h-[64px] rounded-2xl bg-green-700 hover:bg-green-600 active:bg-green-500 text-white font-black text-lg disabled:opacity-40 transition-colors">
                      + {side === "home" ? homeName : awayName} POINT
                    </button>
                  );
                })}
              </div>

              {/* Undo / Redo (always visible) + set/match control */}
              <div className="grid grid-cols-2 gap-2">
                <button onClick={undoLast} disabled={saving} className="min-h-[56px] rounded-xl bg-zinc-700 hover:bg-zinc-600 text-white font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40">
                  <Undo2 className="h-5 w-5" /> Undo
                </button>
                <button onClick={redoLast} disabled={saving} className="min-h-[56px] rounded-xl bg-zinc-700 hover:bg-zinc-600 text-white font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40">
                  <Redo2 className="h-5 w-5" /> Redo
                </button>
              </div>

              {showControls && (
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={endSet} disabled={saving}
                    className={`min-h-[56px] rounded-xl font-black inline-flex items-center justify-center gap-2 disabled:opacity-40 ${setWinner ? "bg-fenrix-volt text-black animate-pulse" : "bg-amber-600 hover:bg-amber-500 text-white"}`}>
                    <Square className="h-5 w-5" /> End Set{setWinner ? ` (${setWinner === "home" ? homeName : awayName})` : ""}
                  </button>
                  <button onClick={endMatchManual} disabled={saving} className="min-h-[56px] rounded-xl bg-fenrix-crimson/80 hover:bg-fenrix-crimson text-white font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40">
                    End Match
                  </button>
                </div>
              )}

              {/* Team controls: timeout / sub / challenge */}
              {showControls && (
                <div className="flex flex-wrap gap-2 justify-center">
                  {(["home", "away"] as Side[]).map((side) => (
                    <div key={side} className="flex gap-1">
                      <button onClick={() => setShowTimeout(side)} disabled={saving || timeoutsUsed(side) >= TIMEOUTS_PER_SET}
                        className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold disabled:opacity-40">
                        ⏱ TO {side === "home" ? homeName : awayName}
                      </button>
                      <button onClick={() => setShowSub(side)} disabled={saving || subsUsed(side) >= SUBS_PER_SET}
                        className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold disabled:opacity-40">
                        🔄 Sub
                      </button>
                    </div>
                  ))}
                  <button onClick={() => logEvent("challenge", "home", null)} disabled={saving}
                    className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold disabled:opacity-40">📺 Challenge</button>
                </div>
              )}
            </>
          )}
        </div>

        {/* RIGHT — quick events (skills) */}
        <div className="flex flex-col min-h-0">
          {match.status === "live" && lineup ? (
            <QuickEvents
              eventTypes={eventTypes} order={SKILL_ORDER}
              selected={selected}
              onSkill={logSkill}
            />
          ) : (
            <div className="flex-1 grid place-items-center text-zinc-600 text-sm text-center px-4">
              {match.status === "live" ? "Set the starting lineup to begin scoring." : "Quick events appear during a live set."}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM — timeline */}
      <Timeline events={orderedDesc} typeByName={typeByName} homeTeamId={match.home_team_id} onSelect={showControls ? setEditing : undefined} />

      {/* Dialogs */}
      {showLineupDialog && (
        <StartingLineupDialog
          homePlayers={homePlayers} awayPlayers={awayPlayers}
          homeName={match.home_team?.name ?? "Home"} awayName={match.away_team?.name ?? "Away"}
          previous={lineup}
          onCancel={() => setShowLineupDialog(false)}
          onConfirm={confirmLineup}
        />
      )}
      {showTimeout && (
        <ConfirmDialog title={`Timeout — ${showTimeout === "home" ? homeName : awayName}`}
          onCancel={() => setShowTimeout(null)}
          onConfirm={() => { logEvent("timeout", showTimeout, null); setShowTimeout(null); }} />
      )}
      {showSub && (
        <SubstitutionDialog side={showSub}
          onCourt={rotation ? (showSub === "home" ? rotation.home.positions : rotation.away.positions).filter(Boolean) as string[] : []}
          players={playersFor(showSub)}
          teamName={showSub === "home" ? homeName : awayName}
          onCancel={() => setShowSub(null)}
          onConfirm={(playerOut, playerIn) => { logEvent("substitution", showSub, playerIn, { player_out_id: playerOut.id, player_out_name: playerOut.name }); setShowSub(null); }} />
      )}
      {editing && (
        <EventActionSheet event={editing} typeByName={typeByName}
          onClose={() => setEditing(null)}
          onVoid={() => { voidEvent(editing.id); setEditing(null); }}
          onRestore={() => { restoreEvent(editing.id); setEditing(null); }} />
      )}
    </div>
  );
}

// ============================================================
// Presentational components
// ============================================================

function Scoreboard({
  homeName, awayName, setScore, homeSetsWon, awaySetsWon, setNumber, servingSide, status, decider, timeouts, subs, setPointSide,
}: {
  homeName: string; awayName: string; setScore: { home: number; away: number };
  homeSetsWon: number; awaySetsWon: number; setNumber: number; servingSide: Side | null;
  status: string; decider: boolean; timeouts: { home: number; away: number }; subs: { home: number; away: number };
  setPointSide: Side | null;
}) {
  const target = decider ? POINTS_TO_WIN_DECIDER : POINTS_TO_WIN_SET;
  const Team = ({ side, name, sets }: { side: Side; name: string; sets: number }) => {
    const serving = servingSide === side;
    return (
      <div className={`flex-1 rounded-2xl p-3 border ${serving ? "border-green-500 bg-green-500/10" : "border-white/10 bg-black/20"}`}>
        <div className="flex items-center justify-center gap-2">
          {serving && <span className="w-2.5 h-2.5 rounded-full bg-green-400 animate-pulse" />}
          <span className="font-black text-white truncate">{name}</span>
        </div>
        <div className="text-6xl font-black text-white text-center tabular-nums leading-none my-1">
          {side === "home" ? setScore.home : setScore.away}
        </div>
        <div className="flex items-center justify-center gap-3 text-[10px] uppercase tracking-wider text-zinc-400">
          <span>Sets <b className="text-fenrix-volt">{sets}</b></span>
          <span>TO {timeouts[side]}</span>
          <span>Sub {subs[side]}</span>
        </div>
      </div>
    );
  };
  return (
    <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-2">
      <div className="flex items-center justify-between px-2 pb-2 text-xs font-bold uppercase tracking-wider text-zinc-400">
        <span>{decider ? "Deciding Set" : `Set ${setNumber}`} · to {target}</span>
        <span>{status === "live" ? <span className="text-green-400">● LIVE</span> : status.toUpperCase()}</span>
        <span>Best of {MAX_SETS}</span>
      </div>
      <div className="flex items-stretch gap-2">
        <Team side="home" name={homeName} sets={homeSetsWon} />
        <div className="grid place-items-center px-1 text-zinc-600 font-black">–</div>
        <Team side="away" name={awayName} sets={awaySetsWon} />
      </div>
      {setPointSide && (
        <p className="text-center text-xs font-black text-fenrix-volt uppercase tracking-wider mt-2 animate-pulse">
          {decider ? "Match" : "Set"} point — {setPointSide === "home" ? homeName : awayName}
        </p>
      )}
    </div>
  );
}

function RosterPanel({
  side, teamName, players, rotation, serverId, selectedId, onSelect,
}: {
  side: Side; teamName: string; players: Player[];
  rotation: { positions: (string | null)[]; libero: string | null } | null;
  serverId: string | null; selectedId: string | null; onSelect: (p: Player) => void;
}) {
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const onCourt = new Set((rotation?.positions ?? []).filter(Boolean) as string[]);
  const bench = players.filter((p) => !onCourt.has(p.id) && p.id !== rotation?.libero);
  const accent = side === "home" ? "text-blue-400" : "text-fenrix-crimson";

  const PlayerChip = ({ p, tag }: { p: Player; tag?: string }) => {
    const isServer = p.id === serverId;
    const isSel = p.id === selectedId;
    return (
      <button onClick={() => onSelect(p)}
        className={`flex items-center gap-2 min-h-[44px] w-full px-2 rounded-lg border text-left transition ${
          isSel ? "bg-fenrix-volt text-black border-fenrix-volt" : isServer ? "bg-green-500/15 border-green-500/50 text-white" : "bg-black/30 border-white/10 text-zinc-200 hover:border-white/30"}`}>
        <span className={`grid place-items-center h-7 w-7 rounded-md font-black text-xs shrink-0 ${isSel ? "bg-black/20" : "bg-white/10"}`}>{p.jersey_number ?? "–"}</span>
        <span className="truncate text-sm font-semibold flex-1">{p.name}</span>
        {tag && <span className="text-[9px] font-black uppercase opacity-70">{tag}</span>}
        {isServer && <span className="text-[9px] font-black text-green-400 uppercase">SRV</span>}
      </button>
    );
  };

  return (
    <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-2 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className={`text-xs font-black uppercase tracking-wider ${accent} truncate`}><Users className="h-3.5 w-3.5 inline mr-1" />{teamName}</h3>
      </div>

      {/* Rotation court */}
      {rotation && (
        <div className="rounded-lg bg-black/30 border border-white/5 p-1.5">
          {[COURT_ROWS.front, COURT_ROWS.back].map((row, ri) => (
            <div key={ri} className="grid grid-cols-3 gap-1 mb-1 last:mb-0">
              {row.map((posNum) => {
                const pid = positionsByNumber(rotation)[posNum];
                const p = pid ? byId.get(pid) : null;
                const isServer = pid === serverId;
                return (
                  <div key={posNum} className={`rounded-md px-1 py-1 text-center border ${isServer ? "bg-green-500/20 border-green-500/60" : "bg-white/5 border-white/10"}`}>
                    <div className="text-[8px] text-zinc-500 font-bold">P{posNum}</div>
                    <div className="text-xs font-black text-white truncate">{p?.jersey_number ?? "–"}</div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* On-court list (tap to select) */}
      <div className="flex flex-col gap-1">
        {rotation
          ? (rotation.positions.filter(Boolean) as string[]).map((pid) => { const p = byId.get(pid); return p ? <PlayerChip key={pid} p={p} /> : null; })
          : players.slice(0, 12).map((p) => <PlayerChip key={p.id} p={p} />)}
        {rotation?.libero && byId.get(rotation.libero) && <PlayerChip p={byId.get(rotation.libero)!} tag="LIB" />}
      </div>

      {/* Bench */}
      {rotation && bench.length > 0 && (
        <details className="text-xs">
          <summary className="text-zinc-500 cursor-pointer py-1">Bench ({bench.length})</summary>
          <div className="flex flex-col gap-1 mt-1">{bench.map((p) => <PlayerChip key={p.id} p={p} />)}</div>
        </details>
      )}
    </div>
  );
}

function QuickEvents({ eventTypes, order, selected, onSkill }: {
  eventTypes: EventTypeConfig[]; order: string[]; selected: Selected; onSkill: (t: string) => void;
}) {
  const byType = new Map(eventTypes.map((e) => [e.type, e]));
  const skills = order.map((t) => byType.get(t)).filter(Boolean) as EventTypeConfig[];
  const colorMap: Record<string, string> = {
    green: "bg-green-700 hover:bg-green-600 active:bg-green-500",
    blue: "bg-blue-700 hover:bg-blue-600 active:bg-blue-500",
    red: "bg-fenrix-crimson/80 hover:bg-fenrix-crimson active:bg-fenrix-crimson",
    gray: "bg-zinc-700 hover:bg-zinc-600",
    yellow: "bg-amber-600 hover:bg-amber-500",
  };
  return (
    <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-2 flex flex-col min-h-0 flex-1">
      <div className="text-xs font-black uppercase tracking-wider text-zinc-400 px-1 pb-2">
        {selected ? <>Action for <span className="text-fenrix-volt">#{selected.player.jersey_number} {selected.player.name}</span></> : "Select a player, then an action"}
      </div>
      <div className="grid grid-cols-2 gap-2 overflow-y-auto content-start">
        {skills.map((et) => (
          <button key={et.type} onClick={() => onSkill(et.type)}
            className={`min-h-[56px] rounded-xl text-white font-bold text-sm px-2 py-2 text-left transition-colors ${colorMap[et.color] ?? colorMap.gray} ${!selected ? "opacity-60" : ""}`}>
            <span className="mr-1">{et.icon}</span>{et.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Timeline({ events, typeByName, homeTeamId, onSelect }: {
  events: MatchEvent[]; typeByName: Map<string, EventTypeConfig>; homeTeamId: string; onSelect?: (e: MatchEvent) => void;
}) {
  const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="shrink-0 border-t border-white/10 bg-zinc-900/80 px-2 py-2">
      <div className="flex items-center gap-2 overflow-x-auto">
        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500 shrink-0">Timeline</span>
        {events.slice(0, 30).map((e) => {
          const cfg = typeByName.get(e.event_type);
          const isHome = e.team_id === homeTeamId;
          return (
            <button key={e.id} onClick={onSelect ? () => onSelect(e) : undefined}
              className={`shrink-0 rounded-lg px-2 py-1 text-xs border ${e.voided_at ? "opacity-40 line-through" : ""} ${isHome ? "border-blue-500/30 bg-blue-500/5" : "border-fenrix-crimson/30 bg-fenrix-crimson/5"}`}>
              <span className="text-zinc-500 mr-1">{time(e.created_at)}</span>
              <span className="mr-1">{cfg?.icon}</span>
              {e.player && <span className="text-zinc-300">#{e.player.jersey_number} </span>}
              <span className="font-semibold">{cfg?.label ?? e.event_type}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Dialogs ──────────────────────────────────────────────────

function ConfirmDialog({ title, onCancel, onConfirm }: { title: string; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/70 z-50 grid place-items-center p-4" onClick={onCancel}>
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-5 w-full max-w-sm space-y-4" onClick={(e) => e.stopPropagation()}>
        <p className="font-black text-white text-center">{title}</p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onCancel} className="py-3 rounded-xl bg-zinc-700 hover:bg-zinc-600 font-bold">Cancel</button>
          <button onClick={onConfirm} className="py-3 rounded-xl bg-fenrix-volt text-black font-black">Confirm</button>
        </div>
      </div>
    </div>
  );
}

function SubstitutionDialog({ side: _side, onCourt, players, teamName, onCancel, onConfirm }: {
  side: Side; onCourt: string[]; players: Player[]; teamName: string; onCancel: () => void; onConfirm: (out: Player, inn: Player) => void;
}) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const courtPlayers = onCourt.map((id) => byId.get(id)).filter(Boolean) as Player[];
  const benchPlayers = players.filter((p) => !onCourt.includes(p.id));
  const [out, setOut] = useState<Player | null>(null);
  const [inn, setInn] = useState<Player | null>(null);
  return (
    <div className="fixed inset-0 bg-black/70 z-50 grid place-items-center p-4" onClick={onCancel}>
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-4 w-full max-w-2xl space-y-3" onClick={(e) => e.stopPropagation()}>
        <p className="font-black text-white text-center">Substitution — {teamName}</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs font-bold uppercase text-zinc-500 mb-1">Player OUT (on court)</p>
            <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
              {courtPlayers.map((p) => (
                <button key={p.id} onClick={() => setOut(p)} className={`px-2 py-2 rounded-lg text-left text-sm ${out?.id === p.id ? "bg-fenrix-crimson text-white" : "bg-black/30 hover:bg-white/10"}`}>#{p.jersey_number} {p.name}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-zinc-500 mb-1">Player IN (bench)</p>
            <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
              {benchPlayers.map((p) => (
                <button key={p.id} onClick={() => setInn(p)} className={`px-2 py-2 rounded-lg text-left text-sm ${inn?.id === p.id ? "bg-green-600 text-white" : "bg-black/30 hover:bg-white/10"}`}>#{p.jersey_number} {p.name}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onCancel} className="py-3 rounded-xl bg-zinc-700 hover:bg-zinc-600 font-bold">Cancel</button>
          <button disabled={!out || !inn} onClick={() => out && inn && onConfirm(out, inn)} className="py-3 rounded-xl bg-fenrix-volt text-black font-black disabled:opacity-40">Confirm Sub</button>
        </div>
      </div>
    </div>
  );
}

function EventActionSheet({ event, typeByName, onClose, onVoid, onRestore }: {
  event: MatchEvent; typeByName: Map<string, EventTypeConfig>; onClose: () => void; onVoid: () => void; onRestore: () => void;
}) {
  const cfg = typeByName.get(event.event_type);
  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end" onClick={onClose}>
      <div className="bg-zinc-900 w-full rounded-t-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
        <p className="text-center font-bold text-white">{cfg?.label ?? event.event_type}{event.player && <span className="text-zinc-300"> · #{event.player.jersey_number} {event.player.name}</span>}{event.voided_at ? " · VOIDED" : ""}</p>
        {event.voided_at
          ? <button onClick={onRestore} className="w-full bg-green-700 hover:bg-green-600 text-white font-bold rounded-xl py-3">Restore event</button>
          : <button onClick={onVoid} className="w-full bg-fenrix-crimson hover:bg-fenrix-crimson/90 text-white font-bold rounded-xl py-3">Void event</button>}
        <button onClick={onClose} className="w-full text-zinc-400 hover:text-white text-sm py-2">Cancel</button>
      </div>
    </div>
  );
}

function StartingLineupDialog({ homePlayers, awayPlayers, homeName, awayName, previous, onCancel, onConfirm }: {
  homePlayers: Player[]; awayPlayers: Player[]; homeName: string; awayName: string;
  previous: StartingLineup | null; onCancel: () => void; onConfirm: (l: StartingLineup) => void;
}) {
  const [home, setHome] = useState<(string | null)[]>(previous?.home.positions ?? Array(6).fill(null));
  const [away, setAway] = useState<(string | null)[]>(previous?.away.positions ?? Array(6).fill(null));
  const [homeLib, setHomeLib] = useState<string | null>(previous?.home.libero ?? null);
  const [awayLib, setAwayLib] = useState<string | null>(previous?.away.libero ?? null);
  const [firstServer, setFirstServer] = useState<Side>(previous?.firstServer ?? "home");

  const build = (): StartingLineup => ({
    home: { positions: home, libero: homeLib }, away: { positions: away, libero: awayLib }, firstServer,
  });
  const complete = isLineupComplete(build());

  const TeamGrid = ({ side, players, positions, setPositions, lib, setLib }: {
    side: Side; players: Player[]; positions: (string | null)[]; setPositions: (p: (string | null)[]) => void; lib: string | null; setLib: (id: string | null) => void;
  }) => {
    const used = new Set(positions.filter(Boolean) as string[]);
    return (
      <div className="flex-1">
        <p className="text-xs font-black uppercase text-zinc-400 mb-2">{side === "home" ? homeName : awayName}</p>
        <div className="space-y-1.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-[10px] font-black text-zinc-500 w-6">P{i + 1}</span>
              <select value={positions[i] ?? ""} onChange={(e) => { const next = [...positions]; next[i] = e.target.value || null; setPositions(next); }}
                className="flex-1 bg-black/40 border border-white/10 rounded-lg px-2 py-2 text-sm">
                <option value="">— select —</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id} disabled={used.has(p.id) && positions[i] !== p.id}>#{p.jersey_number} {p.name}</option>
                ))}
              </select>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black text-zinc-500 w-6">LIB</span>
            <select value={lib ?? ""} onChange={(e) => setLib(e.target.value || null)} className="flex-1 bg-black/40 border border-white/10 rounded-lg px-2 py-2 text-sm">
              <option value="">— none —</option>
              {players.map((p) => <option key={p.id} value={p.id}>#{p.jersey_number} {p.name}</option>)}
            </select>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-black/80 z-50 grid place-items-center p-3 overflow-y-auto">
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-4 w-full max-w-3xl space-y-3 my-4">
        <p className="font-black text-white text-center flex items-center justify-center gap-2"><ClipboardList className="h-5 w-5 text-fenrix-volt" /> Starting Rotation (P1 = first server position)</p>
        <div className="flex gap-4">
          <TeamGrid side="home" players={homePlayers} positions={home} setPositions={setHome} lib={homeLib} setLib={setHomeLib} />
          <TeamGrid side="away" players={awayPlayers} positions={away} setPositions={setAway} lib={awayLib} setLib={setAwayLib} />
        </div>
        <div className="flex items-center justify-center gap-3">
          <span className="text-xs font-bold uppercase text-zinc-400">First serve:</span>
          {(["home", "away"] as Side[]).map((s) => (
            <button key={s} onClick={() => setFirstServer(s)} className={`px-4 py-2 rounded-lg font-bold text-sm ${firstServer === s ? "bg-green-600 text-white" : "bg-black/40 text-zinc-300"}`}>{s === "home" ? homeName : awayName}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onCancel} className="py-3 rounded-xl bg-zinc-700 hover:bg-zinc-600 font-bold">Cancel</button>
          <button disabled={!complete} onClick={() => onConfirm(build())} className="py-3 rounded-xl bg-fenrix-volt text-black font-black disabled:opacity-40">
            {complete ? "Confirm & Start" : "Fill all 6 positions"}
          </button>
        </div>
      </div>
    </div>
  );
}
