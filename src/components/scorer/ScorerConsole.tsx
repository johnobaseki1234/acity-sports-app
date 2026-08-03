"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Play, Pause, Square, Undo2, Zap, Check, X, AlertTriangle, WifiOff, Wifi, Keyboard, Minus, Plus, RefreshCw, Ban, Crosshair, Hand, Copy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { enqueue, getQueue, dequeue } from "@/lib/scorer/offlineQueue";
import { KeyboardHelp } from "./KeyboardHelp";
import { type Keymap, loadKeymap, reverseKeymap } from "@/lib/scorer/hotkeys";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";
import { resolveMatchCaptain } from "@/lib/match/captaincy";
import type { Match, Player, Sport, EventTypeConfig, MatchEvent } from "@/lib/supabase/types";
import { computePeriodScores } from "@/lib/utils/periodScores";
import { currentFootballMinute } from "@/lib/utils/matchClock";
import { SportIcon } from "@/components/ui/SportIcon";
import { EventIcon } from "@/components/ui/EventIcon";
import { EventLog } from "./EventLog";
import { PlayerPicker } from "./PlayerPicker";
import { AssistPicker } from "./AssistPicker";
import { PickerShell, PickerOption } from "./PickerShell";
import { ShotOutcomePicker } from "./ShotOutcomePicker";
import { sortBasketballPlayers } from "@/lib/basketball/position";
import { ChaosMonkey } from "./ChaosMonkey";
import { ZonePicker } from "./ZonePicker";
import { notifyMatchStarted, notifyMatchEnded, notifyKeyMoment, generateRecapCard, advanceCompetitions as postCompetitionSync } from "@/lib/notifications/client";

const GOAL_EVENT_TYPES = new Set(["goal", "penalty_scored"]);

/** Period-close tokens that invalidate late-arriving score packets. */
const PERIOD_CLOSE_TYPES = ["quarter_end", "set_end", "half_end", "match_end"];

function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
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

/** Best-effort haptic pulse; no-ops on desktop / unsupported browsers. */
function haptic(pattern: number | number[] = 25) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(pattern);
  }
}

export type ScorerRole = "full" | "official" | "home" | "away";

type Props = {
  match: Match;
  sport: Sport;
  homePlayers: Player[];
  awayPlayers: Player[];
  role?: ScorerRole;
  /** Present only for an anonymous /score/[token] session — every mutating
   *  call routes through the scorer_token_* RPCs instead of a direct table
   *  write, since a token holder never gets a Supabase auth session for RLS
   *  to key off. Absent for the normal authenticated /scorer/[id] path. */
  scorerToken?: string;
};

type PendingEvent = {
  eventType: EventTypeConfig;
  teamId: string;
  side: "home" | "away";
  isMissed?: boolean;
  zone?: number;
};

export function ScorerConsole({ match: initialMatch, sport, homePlayers, awayPlayers, role = "full", scorerToken }: Props) {
  const router = useRouter();
  const supabase = createClient();

  // Role-based capabilities (3-device split: official / home / away).
  const showControls = role === "full" || role === "official"; // clock, period, undo
  const canScoreHome = role === "full" || role === "home";
  const canScoreAway = role === "full" || role === "away";
  const visibleSides: ("home" | "away")[] =
    role === "home" ? ["home"] : role === "away" ? ["away"] : role === "official" ? [] : ["home", "away"];
  const isRoleScoped = role !== "full";

  const [match, setMatch] = useState(initialMatch);

  /** Identifies this device to the service-role API routes. The authenticated
   *  path is proven by the session cookie; the anonymous /score/[token] path
   *  has no session, so it forwards the match-scoped token instead. */
  const notifyTarget = useMemo(
    () => ({ matchId: initialMatch.id, scorerToken }),
    [initialMatch.id, scorerToken]
  );

  // ── Token-mode write path ────────────────────────────────────────────────
  // An anonymous /score/[token] session never gets a Supabase auth session,
  // so the RLS policies that gate authenticated writes (can_score_match, which
  // reads auth.uid()) can never pass for it. These five helpers are the ONLY
  // mutating calls in this console; every one branches to the matching
  // scorer_token_* RPC when a token is present, and falls through to the
  // exact same direct table write used by the authenticated path otherwise.
  // The business logic that decides WHAT to write (which event, what patch)
  // is unchanged either way — only how the write reaches the database differs.
  async function insertMatchEvent(payload: {
    match_id: string;
    event_type: string;
    team_id: string | null;
    player_id?: string | null;
    assist_player_id?: string | null;
    period: number;
    match_minute?: number | null;
    details?: Record<string, unknown> | null;
  }) {
    if (scorerToken) {
      const { data, error } = await supabase.rpc("scorer_token_insert_event", {
        p_token: scorerToken,
        p_event_type: payload.event_type,
        p_team_id: payload.team_id,
        p_player_id: payload.player_id ?? null,
        p_assist_player_id: payload.assist_player_id ?? null,
        p_period: payload.period,
        p_match_minute: payload.match_minute ?? null,
        p_details: payload.details ?? null,
      });
      if (error || !data) return { data: null, error };
      // The RPC returns bare match_events columns; enrich with the same
      // player/team joins the authenticated insert gets in one round trip.
      // Reads are public (public_read_events), so this needs no token.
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
  }

  async function patchMatch(patch: Record<string, unknown>) {
    if (scorerToken) {
      return supabase.rpc("scorer_token_update_match", { p_token: scorerToken, p_patch: patch });
    }
    return supabase.from("matches").update(patch).eq("id", match.id);
  }

  async function voidMatchEventRow(id: string) {
    if (scorerToken) {
      return supabase.rpc("scorer_token_void_event", { p_token: scorerToken, p_event_id: id });
    }
    return supabase.from("match_events").update({ voided_at: new Date().toISOString() }).eq("id", id);
  }

  async function restoreMatchEventRow(id: string) {
    if (scorerToken) {
      return supabase.rpc("scorer_token_restore_event", { p_token: scorerToken, p_event_id: id });
    }
    return supabase.from("match_events").update({ voided_at: null }).eq("id", id);
  }

  async function reattributeMatchEventRow(id: string, playerId: string) {
    if (scorerToken) {
      return supabase.rpc("scorer_token_reattribute_event", { p_token: scorerToken, p_event_id: id, p_player_id: playerId });
    }
    return supabase.from("match_events").update({ player_id: playerId }).eq("id", id);
  }

  // Submitted goalkeeper per team (teamId -> playerId), for auto-attributing saves
  // and marking clean sheets. Populated from the submitted match lineup.
  const [gkByTeam, setGkByTeam] = useState<Record<string, string>>({});
  // Transient tap-feedback token — briefly flashes the pressed control so a
  // scorer sees the press land (guards against frantic double-taps).
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useCallback((key: string, ms = 25) => {
    haptic(ms);
    setFlashKey(key);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashKey((k) => (k === key ? null : k)), 260);
  }, []);
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [pending, setPending] = useState<PendingEvent | null>(null);
  const [pendingAssist, setPendingAssist] = useState<{
    scorer: Player;
    teamId: string;
    side: "home" | "away";
    eventType: EventTypeConfig;
    zone?: number;
  } | null>(null);
  // Substitution stage 2: the player coming ON was picked; now pick who goes OFF.
  const [pendingSubOut, setPendingSubOut] = useState<{
    playerIn: Player;
    teamId: string;
    side: "home" | "away";
    eventType: EventTypeConfig;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncAlert, setSyncAlert] = useState<string | null>(null);
  const alertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isOnline = useOnlineStatus();
  const [queueSize, setQueueSize] = useState(0);
  const [isFlushing, setIsFlushing] = useState(false);

  // Desktop hotkeys
  const [keymap, setKeymap] = useState<Keymap>(loadKeymap);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [pendingShotSide, setPendingShotSide] = useState<"home" | "away" | null>(null);
  const kbRef = useRef<(e: KeyboardEvent) => void>(() => {});

  // Ledger editing: the event whose action sheet is open, and (if re-attributing)
  // the event awaiting a new player selection.
  const [editingEvent, setEditingEvent] = useState<MatchEvent | null>(null);
  const [reattributing, setReattributing] = useState<MatchEvent | null>(null);

  const raiseSyncAlert = useCallback((message: string) => {
    setSyncAlert(message);
    if (alertTimer.current) clearTimeout(alertTimer.current);
    alertTimer.current = setTimeout(() => setSyncAlert(null), 5000);
  }, []);

  useEffect(() => () => { if (alertTimer.current) clearTimeout(alertTimer.current); }, []);

  // Escape closes the ledger action sheet — the one bespoke modal here (the
  // pickers below are their own components with their own key handling).
  useEffect(() => {
    if (!editingEvent) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditingEvent(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingEvent]);

  // Load queue count from IndexedDB on mount (handles stale offline events from previous sessions)
  useEffect(() => {
    getQueue(match.id).then((events) => setQueueSize(events.length));
  }, [match.id]);

  const flushQueue = useCallback(async () => {
    const queued = await getQueue(match.id);
    if (queued.length === 0) return;
    setIsFlushing(true);

    // Revalidate before replay: a scoring event queued in period N is stale if
    // that period was already closed (by another device, or by this one after
    // reconnect) before the queue drained. Replaying it would resurrect points
    // into a finished quarter. Fetch the period-close tokens once and drop any
    // queued scoring event whose period is already shut.
    const { data: closers } = await supabase
      .from("match_events")
      .select("period, event_type")
      .eq("match_id", match.id)
      .in("event_type", PERIOD_CLOSE_TYPES);
    const closedPeriods = new Set(
      (closers ?? []).map((c) => c.period as number).filter((p) => p != null)
    );

    for (const ev of queued) {
      const isScoring = ev.scoreEffect != null;
      if (isScoring && closedPeriods.has(ev.payload.period)) {
        // Stale — the period it belongs to is closed. Drop it and its ghost
        // rather than replaying a point into a finished period.
        setEvents((prev) => prev.filter((e) => e.id !== ev.tempId));
        await dequeue(ev.id!);
        setQueueSize((prev) => Math.max(0, prev - 1));
        raiseSyncAlert(
          "A queued score was dropped on reconnect — its period had already been closed. Re-enter it in the current period if it still stands."
        );
        continue;
      }
      const { data: inserted, error } = await insertMatchEvent(ev.payload);
      if (error || !inserted) break; // stop on first failure; retry next reconnect
      setEvents((prev) => {
        const withoutGhost = prev.filter((e) => e.id !== ev.tempId);
        return withoutGhost.some((e) => e.id === (inserted as MatchEvent).id)
          ? withoutGhost
          : [inserted as MatchEvent, ...withoutGhost];
      });
      await dequeue(ev.id!);
      setQueueSize((prev) => Math.max(0, prev - 1));
    }
    // No score patch here either — and this one was worse than a race, it was
    // a straight double-count. Replaying each queued event fires the ledger
    // trigger, which recomputes the score INCLUDING those events. The old code
    // then re-read that already-correct score and added the same deltas on top,
    // so reconnecting after logging three offline goals published six.
    //
    // The trigger's ledger sum is the only writer; the realtime subscription
    // delivers the result. See the longer note in logEvent().
    setIsFlushing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id, scorerToken, supabase, raiseSyncAlert]);

  useEffect(() => {
    if (isOnline) flushQueue();
  }, [isOnline, flushQueue]);

  // Basketball attempt funnel. One button per shot value opens this; the
  // outcome answer then routes on to the zone map (2PT/3PT) or straight to the
  // shooter (free throws). Mirrors football's Shot funnel exactly.
  const [shotFunnel, setShotFunnel] = useState<{
    kind: "2" | "3" | "ft";
    teamId: string;
    side: "home" | "away";
  } | null>(null);

  // Shot-location capture — shown after Made/Missed for field-goal attempts only.
  const [zoneAwaiting, setZoneAwaiting] = useState<{
    eventType: EventTypeConfig;
    teamId: string;
    side: "home" | "away";
    isMissed: boolean;
  } | null>(null);

  // Football "Shot" funnel: every attempt starts here, so there is exactly one
  // path into a goal, a save, or a miss and nothing can be double-logged.
  //
  //   Shot → Goal?  ── yes ──→ shooter → assist            (logs `goal`)
  //               └── no  ──→ How did it end?
  //                              ├── Saved   → shooter
  //                              │     (logs `shot_on_target` + a `save`
  //                              │      credited to the opposing keeper)
  //                              ├── Blocked → shooter
  //                              │     (logs `shot_blocked` — a defensive
  //                              │      action in its own right, never a
  //                              │      tackle and never an interception)
  //                              └── Off target → shooter (logs `shot_missed`)
  //
  // Only `goal` and `save` reach the play-by-play; the shot rows are telemetry
  // for the stats tables, so the public feed stays readable.
  type ShotStage = "outcome" | "stop";
  const [pendingShot, setPendingShot] = useState<{
    teamId: string;
    side: "home" | "away";
    stage: ShotStage;
  } | null>(null);
  /** Set while picking the shooter of an on-target attempt the keeper stopped,
   *  so the save is credited only after the shot itself is recorded. */
  const [shotWasSaved, setShotWasSaved] = useState(false);
  /** Fallback keeper picker, used when the defending side named no GK. */
  const [pendingSaveSide, setPendingSaveSide] = useState<"home" | "away" | null>(null);

  // Basketball live on-court 5 (player ids per team). Seeded from the submitted
  // lineup or the first five by jersey; edited only through the sub sheet.
  const [onCourt, setOnCourt] = useState<{ home: string[]; away: string[] }>({ home: [], away: [] });
  // Declared early — captaincyFor() (below) reads this on every render, so it
  // must exist before that block runs, not just before it's defined.
  const isBasketball = sport.slug === "basketball";
  // Lets the scorer wave off the captaincy prompt mid-play; it re-arms when a
  // different side needs one, so it can't be permanently lost.
  const [captaincyDismissed, setCaptaincyDismissed] = useState(false);
  const [subSide, setSubSide] = useState<"home" | "away" | null>(null);
  const [ejectionAlert, setEjectionAlert] = useState<string | null>(null);
  const ejectionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevEjectedRef = useRef<Set<string>>(new Set());
  useEffect(() => () => { if (ejectionTimer.current) clearTimeout(ejectionTimer.current); }, []);

  // Foul/technical tallies + ejection set, derived from the live ledger so they
  // survive reloads and stay identical across the 3-device split. A player with
  // 2 technical fouls in THIS match is ejected (match-scoped, not a global flag).
  const { personalFouls, ejectedIds } = useMemo(() => {
    const pf: Record<string, number> = {};
    const tf: Record<string, number> = {};
    for (const e of events) {
      if (e.voided_at || !e.player_id) continue;
      if (e.event_type === "foul") pf[e.player_id] = (pf[e.player_id] ?? 0) + 1;
      else if (e.event_type === "technical_foul") tf[e.player_id] = (tf[e.player_id] ?? 0) + 1;
    }
    const ej = new Set<string>(Object.entries(tf).filter(([, n]) => n >= 2).map(([id]) => id));
    return { personalFouls: pf, ejectedIds: ej };
  }, [events]);

  // Football sendings-off. A red card removes the player from the field just
  // as surely as a substitution does, so the armband must pass on when the
  // captain is dismissed — basketball keeps its own technical-foul ejection
  // path above and is unaffected.
  const sentOffIds = useMemo(() => {
    const off = new Set<string>();
    for (const e of events) {
      if (e.voided_at || !e.player_id) continue;
      if (e.event_type === "red_card") off.add(e.player_id);
    }
    return off;
  }, [events]);

  // ── Captaincy (phase-bf) ───────────────────────────────────────────────────
  // Who is off the field: subbed off and not since brought back on. Combined
  // with ejections this gives the eligible pool for a captaincy handover.
  //
  // Football substitutions are ONE-WAY: a player who leaves the pitch cannot
  // return, so being subbed off is permanent for the rest of the match. Only
  // voiding the substitution (the scorer's undo) puts them back, which works
  // because voided rows are skipped here. Basketball rotates freely, so there
  // a player coming back on clears the flag.
  const offFieldIds = useMemo(() => {
    const off = new Set<string>();
    for (const e of reconcileMatchEvents(events, "asc")) {
      if (e.voided_at || e.event_type !== "substitution") continue;
      const outId = (e.details as { player_out_id?: string } | null)?.player_out_id;
      if (outId) off.add(outId);
      if (!isBasketball) continue;
      if (e.player_id) off.delete(e.player_id); // basketball only: came back on
    }
    return off;
  }, [events, isBasketball]);

  const chronologicalEvents = useMemo(() => reconcileMatchEvents(events, "asc"), [events]);

  function captaincyFor(side: "home" | "away") {
    const roster = side === "home" ? homePlayers : awayPlayers;
    const teamId = side === "home" ? match.home_team_id : match.away_team_id;
    // Basketball tracks an explicit on-court five; football derives it.
    const onFieldIds =
      isBasketball && onCourt[side].length > 0
        ? onCourt[side].filter((id) => !ejectedIds.has(id))
        : roster
            .filter((p) => !offFieldIds.has(p.id) && !ejectedIds.has(p.id) && !sentOffIds.has(p.id))
            .map((p) => p.id);
    return {
      teamId,
      onFieldIds,
      state: resolveMatchCaptain({
        squad: roster,
        // Without a submitted lineup every rostered player is treated as
        // available, so the squad captain still holds the armband by default.
        starterIds: roster.map((p) => p.id),
        events: chronologicalEvents,
        teamId,
        onFieldIds,
      }),
    };
  }

  const homeCaptaincy = captaincyFor("home");
  const awayCaptaincy = captaincyFor("away");
  // Football only. In basketball, captain/vice-captain are standing squad roles,
  // not a live armband that transfers when someone leaves the floor — and with
  // constant rotation a handover prompt would fire relentlessly for no reason.
  const nominationSide: "home" | "away" | null = !isBasketball
    ? homeCaptaincy.state.needsNomination
      ? "home"
      : awayCaptaincy.state.needsNomination
        ? "away"
        : null
    : null;

  // Re-arm the prompt whenever the side needing a captain changes (or a new
  // handover arises after one was dismissed).
  useEffect(() => {
    setCaptaincyDismissed(false);
  }, [nominationSide]);

  /** Records an explicit armband handover. `captain_change` carries no score
   *  and is not part of the sport's configured event grid — it's a synthetic
   *  ledger entry the captaincy resolver understands. */
  async function nominateCaptain(side: "home" | "away", player: { id: string; name: string }) {
    const { teamId } = side === "home" ? homeCaptaincy : awayCaptaincy;
    await logEvent(
      { type: "captain_change", label: "Captain Change", affects_score: false, score_value: 0, color: "gray" },
      teamId,
      player,
      null,
      undefined,
      { captain_name: player.name }
    );
  }

  // Safe configurations with robust fallbacks to resolve any 
  // missing properties/types
  const sportPeriodsCount = (sport?.periods as any)?.count ?? 4;
  const sportPeriodsName = (sport?.periods as any)?.name ?? "period";
  const sportEventTypes = (sport?.event_types as EventTypeConfig[]) ?? [];
  const sportScoringRules = (sport as any)?.scoring_rules ?? {};

  const isLive = match.status === "live" || match.status === "halftime";
  const isVolleyball = sport.slug === "volleyball";
  const isBasketballTiedAtEnd =
    sport.slug === "basketball" &&
    match.status === "halftime" &&
    (match.current_period ?? 0) >= sportPeriodsCount &&
    match.home_score === match.away_score;

  useEffect(() => {
    supabase
      .from("match_events")
      .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
      .eq("match_id", match.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setEvents((data ?? []) as MatchEvent[]));
  }, [match.id, supabase]);

  // Resolve each side's goalkeeper from the submitted lineup so "+ Save" can
  // auto-attribute without a picker. Football only. Falls back to the picker
  // when no GK was set (handled by the Shot funnel's keeper fallback).
  useEffect(() => {
    if (sport.slug !== "football") return;
    supabase
      .from("match_lineups")
      .select("team_id, player_id, slot_id, position_in_formation, submitted_at")
      .eq("match_id", match.id)
      .not("submitted_at", "is", null)
      .then(({ data }) => {
        if (!data) return;
        const map: Record<string, string> = {};
        for (const row of data as { team_id: string; player_id: string; slot_id: string | null; position_in_formation: string | null }[]) {
          const isGk =
            (row.slot_id ?? "").toLowerCase() === "gk" ||
            (row.position_in_formation ?? "").toLowerCase() === "gk";
          if (isGk && row.team_id && row.player_id) map[row.team_id] = row.player_id;
        }
        setGkByTeam(map);
      });
  }, [match.id, sport.slug, supabase]);

  useEffect(() => {
    const channel = supabase
      .channel(`scorer-${match.id}`)
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${match.id}`,
      }, (payload) => setMatch((prev) => ({ ...prev, ...payload.new })))
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "match_events", filter: `match_id=eq.${match.id}`,
      }, async (payload) => {
        const { data } = await supabase
          .from("match_events")
          .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
          .eq("id", payload.new.id)
          .single();
        // Dedupe: our own optimistic insert already confirmed this row.
        if (data) setEvents((prev) =>
          prev.some((e) => e.id === data.id) ? prev : [data as MatchEvent, ...prev]
        );
      })
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "match_events", filter: `match_id=eq.${match.id}`,
      }, async (payload) => {
        // Voids and re-attributions arrive as UPDATEs — refresh the row in place.
        const { data } = await supabase
          .from("match_events")
          .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
          .eq("id", payload.new.id)
          .single();
        if (data) setEvents((prev) => prev.map((e) => (e.id === data.id ? (data as MatchEvent) : e)));
      })
      .on("postgres_changes", {
        event: "DELETE", schema: "public", table: "match_events",
      }, (payload) => {
        setEvents((prev) => prev.filter((e) => e.id !== payload.old.id));
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [match.id, supabase]);

  // Full time on a role-scoped device (home/away scorers don't press End
  // Match themselves — the status flips via realtime when the official does):
  // leave the console and land on the public page of the game just scored.
  useEffect(() => {
    if (isRoleScoped && match.status === "finished") {
      router.push(`/match/${match.id}`);
    }
  }, [isRoleScoped, match.status, match.id, router]);

  const getPeriodStartEventType = useCallback(() => {
    if (sport.slug === "basketball") return "quarter_start";
    if (sport.slug === "volleyball") return "set_start";
    return "half_start";
  }, [sport.slug]);

  const getPeriodEndEventType = useCallback(() => {
    if (sport.slug === "basketball") return "quarter_end";
    if (sport.slug === "volleyball") return "set_end";
    return "half_end";
  }, [sport.slug]);

  async function logSystemEvent(eventType: string) {
    await insertMatchEvent({
      match_id: match.id,
      event_type: eventType,
      team_id: match.home_team_id,
      period: match.current_period || 1,
    });
  }

  /**
   * Match-CONTROL writes (start / end period / next period) are handled
   * differently from event logging, on purpose.
   *
   * Events queue offline and replay later — a goal logged in a dead spot is
   * still a goal. But status/period is shared control state that the OTHER two
   * devices in the split are waiting on over realtime: a Home Scorer's event
   * buttons only appear once the Official flips the match to "live". Silently
   * queueing that flip (or worse, letting three offline devices each stage a
   * conflicting status and replaying them last-write-wins) desyncs the whole
   * table. So control writes require a live connection, fail LOUDLY when the
   * network drops, and are applied optimistically only after the write is
   * confirmed — which is exactly the bug this fixes: the old code never checked
   * the result, so a failed "Start Match" left the console frozen on "Not
   * started" while the scorer jabbed the button.
   *
   * Returns true on success; on failure it raises the sync banner and the
   * caller aborts without pretending the state changed.
   */
  async function commitControl(patch: Record<string, unknown>): Promise<boolean> {
    if (!isOnline) {
      raiseSyncAlert("You're offline — match control (start, end period, next period) needs a connection. Reconnect, then try again.");
      return false;
    }
    const { error } = await patchMatch(patch);
    if (error) {
      raiseSyncAlert(`That didn't save: ${error.message}. Nothing changed — check your connection and retry.`);
      return false;
    }
    // Confirmed — reflect it locally at once so the console never sits on a
    // stale status waiting for the realtime echo.
    setMatch((prev) => ({ ...prev, ...patch }));
    return true;
  }

  async function startMatch() {
    setSaving(true);
    const ok = await commitControl({
      status: "live",
      current_period: 1,
      started_at: new Date().toISOString(),
      // Anchors the continuous live clock overlay — this was never set, so
      // the Go/Start action had no ticking clock to drive (the "Go" bug).
      period_start_time: new Date().toISOString(),
      clock_running: true,
    });
    if (!ok) { setSaving(false); return; }
    await logSystemEvent(getPeriodStartEventType());
    notifyMatchStarted(notifyTarget);
    setSaving(false);
  }

  // Safely compute modern period data structures
  const periodScores =
    (sport.slug === "basketball" || sport.slug === "volleyball") && events.length > 0
      ? computePeriodScores({
          events,
          scoringRules: sportScoringRules,
          homeTeamId: match.home_team_id,
          awayTeamId: match.away_team_id,
          periodCount: sportPeriodsCount,
          sportSlug: sport.slug,
        })
      : [];

  const currentPeriodScore = periodScores.find((p) => p.period === match.current_period);

  async function endPeriod() {
    if (isVolleyball) {
      const setHome = currentPeriodScore?.home ?? 0;
      const setAway = currentPeriodScore?.away ?? 0;
      const homeWon = setHome > setAway;
      const awayWon = setAway > setHome;
      const prevHomeSets = (match.home_sets ?? []) as number[];
      const prevAwaySets = (match.away_sets ?? []) as number[];
      const newHomeSets = [...prevHomeSets, setHome];
      const newAwaySets = [...prevAwaySets, setAway];
      const newHomeSetsWon = (match.home_score ?? 0) + (homeWon ? 1 : 0);
      const newAwaySetsWon = (match.away_score ?? 0) + (awayWon ? 1 : 0);
      const matchOver =
        newHomeSetsWon >= 3 || newAwaySetsWon >= 3 || (match.current_period ?? 0) >= sportPeriodsCount;

      if (matchOver) {
        const winner = newHomeSetsWon >= newAwaySetsWon ? match.home_team?.name : match.away_team?.name;
        if (!confirm(`End match? ${winner} wins ${newHomeSetsWon}–${newAwaySetsWon} sets.`)) return;
        setSaving(true);
        const ok = await commitControl({
          status: "finished",
          clock_running: false,
          finished_at: new Date().toISOString(),
          home_score: newHomeSetsWon,
          away_score: newAwaySetsWon,
          home_sets: newHomeSets,
          away_sets: newAwaySets,
        });
        if (!ok) { setSaving(false); return; }
        await logSystemEvent("match_end");
        notifyMatchEnded(notifyTarget);
        generateRecapCard(notifyTarget);
        advanceCompetitions();
        setSaving(false);
        router.push(isRoleScoped ? `/match/${match.id}` : "/admin");
        return;
      }

      setSaving(true);
      const ok = await commitControl({
        status: "halftime",
        clock_running: false,
        home_score: newHomeSetsWon,
        away_score: newAwaySetsWon,
        home_sets: newHomeSets,
        away_sets: newAwaySets,
      });
      if (!ok) { setSaving(false); return; }
      await logSystemEvent("set_end");
      setSaving(false);
      return;
    }

    const isTied = match.home_score === match.away_score;
    const isLastScheduledPeriod = (match.current_period ?? 0) >= sportPeriodsCount;
    const canEndMatch =
      isLastScheduledPeriod &&
      (sport.slug === "football" || (sport.slug === "basketball" && !isTied));

    if (canEndMatch) {
      if (!confirm("End the match? This will finalize the score.")) return;
      setSaving(true);
      const ok = await commitControl({
        status: "finished",
        clock_running: false,
        finished_at: new Date().toISOString(),
      });
      if (!ok) { setSaving(false); return; }
      await logSystemEvent("match_end");
      notifyMatchEnded(notifyTarget);
      generateRecapCard(notifyTarget);
      advanceCompetitions();
      setSaving(false);
      router.push(isRoleScoped ? `/match/${match.id}` : "/admin");
      return;
    }
    setSaving(true);
    const ok = await commitControl({
      status: "halftime",
      clock_running: false,
    });
    if (!ok) { setSaving(false); return; }
    await logSystemEvent(getPeriodEndEventType());
    if (isBasketball) {
      notifyKeyMoment(notifyTarget, { eventType: "quarter_end", quarterNumber: match.current_period });
    }
    setSaving(false);
  }

  async function startNextPeriod() {
    setSaving(true);
    const ok = await commitControl({
      status: "live",
      current_period: (match.current_period ?? 1) + 1,
      period_start_time: new Date().toISOString(),
      clock_running: true,
    });
    if (!ok) { setSaving(false); return; }
    await logSystemEvent(getPeriodStartEventType());
    setSaving(false);
  }

  /**
   * Fire-and-forget: once a match is final, let the competition lifecycle catch
   * up — seed the cup/Champions League if this was the last league fixture, and
   * schedule any bracket tie whose teams have just resolved. Never blocks the
   * scorer; a failure here only means the admin has to press "Advance
   * competitions" manually.
   *
   * The route runs service-role (tournament_nodes is admin-only RLS) and so
   * re-checks this device's own write access to THIS match before doing
   * anything — hence passing the match id and, on the token path, the token.
   */
  function advanceCompetitions() {
    if (!match.season_id) return;
    postCompetitionSync(notifyTarget, match.season_id);
  }

  function handleEventButton(eventType: EventTypeConfig, teamId: string, side: "home" | "away") {
    // Haptic confirmation the tap registered — a longer pulse for goals.
    haptic(GOAL_EVENT_TYPES.has(eventType.type) ? [15, 30, 15] : 20);
    if (isBasketball) {
      // Every basketball attempt goes through the one funnel, whichever
      // control opened it, so there is exactly one path per point value.
      const kind =
        eventType.type === "points_2" ? "2" :
        eventType.type === "points_3" ? "3" :
        eventType.type === "free_throw_made" ? "ft" : null;
      if (kind) {
        setShotFunnel({ kind, teamId, side });
        return;
      }
    }

    if (eventType.requires_player) {
      setPending({ eventType, teamId, side });
    } else {
      logEvent(eventType, teamId, null);
    }
  }

  /** Credits a save to the goalkeeper of the team that did NOT take the shot.
   *  Only ever called from the Shot funnel, so a save cannot exist without the
   *  on-target attempt that produced it. Falls back to a picker when no GK was
   *  named in the lineup, rather than silently dropping the save. */
  function creditSaveToDefendingGk(shootingSide: "home" | "away") {
    const et = sportEventTypes.find((e) => e.type === "save");
    if (!et) return;
    const defSide = shootingSide === "home" ? "away" : "home";
    const teamId = defSide === "home" ? match.home_team_id : match.away_team_id;
    const gkId = gkByTeam[teamId];
    const roster = defSide === "home" ? homePlayers : awayPlayers;
    const gk = gkId ? roster.find((p) => p.id === gkId) : undefined;
    if (gk) {
      logEvent(et, teamId, gk);
    } else {
      setPendingSaveSide(defSide);
    }
  }

  function resolveZone(zone?: number) {
    if (!zoneAwaiting) return;
    setPending({
      eventType: zoneAwaiting.eventType,
      teamId: zoneAwaiting.teamId,
      side: zoneAwaiting.side,
      isMissed: zoneAwaiting.isMissed,
      zone,
    });
    setZoneAwaiting(null);
  }

  // ── Basketball 3-column HUD handlers ────────────────────────────────
  /** Synthesize the miss variant of a field-goal type (score-neutral). */
  function shotTypeFor(base: EventTypeConfig, made: boolean): EventTypeConfig {
    if (made) return base;
    const t: EventTypeConfig = { ...base, affects_score: false };
    if (base.type === "points_2") t.type = "missed_2pt";
    else if (base.type === "points_3") t.type = "missed_3pt";
    t.label = `Missed ${base.label}`;
    return t;
  }

  /**
   * Opens the attempt funnel from the HUD. One tap on 2PT / 3PT / FT — the
   * scorer never has to find a separate "made" and "missed" target, which is
   * what used to cost a look away from the court.
   */
  function startShot(kind: "2" | "3" | "ft", side: "home" | "away") {
    haptic(20);
    const teamId = side === "home" ? match.home_team_id : match.away_team_id;
    flash(`shot-${side}-${kind}`, 30);
    setShotFunnel({ kind, teamId, side });
  }

  /**
   * Answers the funnel's made/missed question and hands off to the next step:
   * 2PT/3PT → 14-zone map → shooter → assist (makes only); free throws skip the
   * zone map (always the line) and the assist step (FTs are never assisted).
   */
  function resolveShotOutcome(made: boolean) {
    if (!shotFunnel) return;
    const { kind, teamId, side } = shotFunnel;
    haptic(made ? [15, 30, 15] : 20);
    setShotFunnel(null);

    if (kind === "ft") {
      // FT make/miss are distinct configured types (not synthesized like
      // missed_2pt/missed_3pt) — player_stats derives free_throws_attempted
      // from free_throw_made + free_throw_missed, so both must be real events.
      const base = sportEventTypes.find((e) => e.type === (made ? "free_throw_made" : "free_throw_missed"));
      if (!base) return;
      setPending({ eventType: base, teamId, side }); // FT → shooter → commit
      return;
    }
    const base = sportEventTypes.find((e) => e.type === (kind === "2" ? "points_2" : "points_3"));
    if (!base) return;
    setZoneAwaiting({ eventType: shotTypeFor(base, made), teamId, side, isMissed: !made });
  }

  /** Non-shot metric (REB/TO/STL/BLK/PF/TF) → shooter picker scoped on-court. */
  function startMetric(type: string, side: "home" | "away") {
    haptic(20);
    const et = sportEventTypes.find((e) => e.type === type);
    if (!et) return;
    const teamId = side === "home" ? match.home_team_id : match.away_team_id;
    flash(`metric-${side}-${type}`, 25);
    setPending({ eventType: et, teamId, side });
  }

  /** +/- a team's timeout counter; a decrement also logs a timeout to the ledger. */
  async function adjustTimeout(side: "home" | "away", delta: number) {
    const col = side === "home" ? "home_timeouts_left" : "away_timeouts_left";
    const cur = (side === "home" ? match.home_timeouts_left : match.away_timeouts_left) ?? 5;
    const next = Math.max(0, Math.min(9, cur + delta));
    if (next === cur) return;
    haptic(20);
    setMatch((prev) => ({ ...prev, [col]: next }));
    await patchMatch({ [col]: next });
    if (delta < 0) {
      const et = sportEventTypes.find((e) => e.type === "timeout");
      if (et) logEvent(et, side === "home" ? match.home_team_id : match.away_team_id, null);
    }
  }

  /** Commit a new on-court 5 from the sub sheet, logging each swap to the ledger. */
  async function commitSub(side: "home" | "away", nextFive: string[]) {
    const prev = onCourt[side];
    const cameOff = prev.filter((id) => !nextFive.includes(id));
    const cameOn = nextFive.filter((id) => !prev.includes(id));
    setOnCourt((o) => ({ ...o, [side]: nextFive }));
    setSubSide(null);
    const et = sportEventTypes.find((e) => e.type === "substitution");
    if (!et) return;
    const teamId = side === "home" ? match.home_team_id : match.away_team_id;
    const roster = side === "home" ? homePlayers : awayPlayers;
    for (let i = 0; i < cameOn.length; i++) {
      const inP = roster.find((p) => p.id === cameOn[i]);
      const outP = cameOff[i] ? roster.find((p) => p.id === cameOff[i]) : undefined;
      if (inP) {
        await logEvent(et, teamId, inP, null, undefined, outP ? { player_out_id: outP.id, player_out_name: outP.name } : undefined);
      }
    }
  }

  async function logEvent(
    eventType: any,
    teamId: string,
    player: any,
    assistPlayer: any = null,
    zone?: number,
    extraDetails?: Record<string, unknown>
  ) {
    setSaving(true);

    const period = match.current_period || 1;
    const affectsScore = Boolean(eventType.affects_score && eventType.score_value);
    const isHome = teamId === match.home_team_id;
    // Own goals are logged against the scoring player's own team (correct for
    // box-score attribution) but the point goes to the opponent on the board.
    const creditsHome = eventType.type === "own_goal" ? !isHome : isHome;

    const detailParts: Record<string, unknown> = {
      ...(eventType.type.startsWith("missed_") ? { missed: true } : {}),
      ...(zone !== undefined ? { zone } : {}),
      ...(extraDetails ?? {}),
    };
    const details: Record<string, unknown> | null =
      Object.keys(detailParts).length > 0 ? detailParts : null;

    // ── Optimistic apply ────────────────────────────────────────────────
    const tempId = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: MatchEvent = {
      id: tempId,
      match_id: match.id,
      event_type: eventType.type,
      team_id: teamId,
      player_id: player?.id ?? null,
      assist_player_id: assistPlayer?.id ?? null,
      period,
      match_minute: currentFootballMinute({
        periodStartedAt: match.period_start_time ?? match.started_at,
        currentPeriod: period,
      }),
      details,
      created_at: new Date().toISOString(),
      created_by: "",
      player: player ?? undefined,
      team: isHome ? match.home_team : match.away_team,
    };
    const prevScores = { home: match.home_score ?? 0, away: match.away_score ?? 0 };
    setEvents((prev) => [optimistic, ...prev]);
    if (affectsScore) {
      setMatch((prev) => ({
        ...prev,
        home_score: creditsHome ? (prev.home_score ?? 0) + eventType.score_value : prev.home_score,
        away_score: !creditsHome ? (prev.away_score ?? 0) + eventType.score_value : prev.away_score,
      }));
    }

    const rollback = (reason: string) => {
      setEvents((prev) => prev.filter((e) => e.id !== tempId));
      if (affectsScore) {
        setMatch((prev) => ({ ...prev, home_score: prevScores.home, away_score: prevScores.away }));
      }
      raiseSyncAlert(reason);
      setSaving(false);
    };

    // Phase G: If offline, persist to IndexedDB queue and return early.
    // The optimistic UI update above already ran, so the scorer sees immediate feedback.
    if (!isOnline) {
      await enqueue({
        tempId,
        matchId: match.id,
        payload: {
          match_id: match.id,
          event_type: eventType.type,
          team_id: teamId,
          player_id: player?.id ?? null,
          assist_player_id: assistPlayer?.id ?? null,
          period,
          match_minute: currentFootballMinute({
            periodStartedAt: match.period_start_time ?? match.started_at,
            currentPeriod: period,
          }),
          details,
        },
        scoreEffect: affectsScore ? { isHome: creditsHome, value: eventType.score_value } : null,
        createdAt: new Date().toISOString(),
      });
      setQueueSize((prev) => prev + 1);
      setSaving(false);
      return;
    }

    // ── Backend business-logic check: a period-close token committed for
    // this period (e.g. another device already ended the quarter) rejects
    // late score packets. Verify against the server, not local state.
    if (affectsScore) {
      const { data: closers, error: checkError } = await supabase
        .from("match_events")
        .select("id, event_type, period")
        .eq("match_id", match.id)
        .eq("period", period)
        .in("event_type", PERIOD_CLOSE_TYPES)
        .limit(1);
      if (checkError) {
        rollback("Sync check failed — event rolled back. Verify your connection and retry.");
        return;
      }
      if (closers && closers.length > 0) {
        rollback(
          `Rejected: ${eventType.label ?? eventType.type} arrived after the period-end token was committed. State rolled back.`
        );
        return;
      }
    }

    // ── Commit ──────────────────────────────────────────────────────────
    const { data: inserted, error: insertError } = await insertMatchEvent({
      match_id: match.id,
      event_type: eventType.type,
      team_id: teamId,
      player_id: player?.id || null,
      assist_player_id: assistPlayer?.id || null,
      period,
      match_minute: currentFootballMinute({
        periodStartedAt: match.period_start_time ?? match.started_at,
        currentPeriod: period,
      }),
      details,
    });

    if (insertError || !inserted) {
      rollback(
        insertError?.message
          ? `Sync failed: ${insertError.message}. Event rolled back.`
          : "Sync failed — event rolled back."
      );
      return;
    }

    // Swap the optimistic ghost for the confirmed server row (dedupe against
    // the realtime channel which may have already delivered it).
    setEvents((prev) => {
      const withoutGhost = prev.filter((e) => e.id !== tempId);
      return withoutGhost.some((e) => e.id === inserted.id)
        ? withoutGhost
        : [inserted as MatchEvent, ...withoutGhost];
    });

    // ── The score is NOT written from here. Deliberately. ────────────────────
    //
    // `trg_update_match_score` (a SECURITY DEFINER trigger on match_events)
    // recomputes home_score/away_score by SUMMING THE WHOLE LEDGER the instant
    // the insert above lands. It is the single authority, and it is always
    // right by construction.
    //
    // This used to *also* patch the score from the client, as
    // `prevScores.home + score_value` — a value derived from a snapshot taken
    // before the insert. With the 3-device split that is a lost-update race:
    //
    //   Home device reads score 10–8, logs a 2pt basket.
    //   Away device reads score 10–8, logs a free throw.
    //   Trigger (correct, ledger-derived): 12–9.
    //   Home device then patches its stale arithmetic: 12–8.  ← away's point gone
    //
    // The public scoreboard silently loses points, and stays wrong until some
    // other event happens to fire the trigger again. Removing the patch closes
    // the race with no loss of function: optimistic local state still updates
    // instantly for the scorer, and the authoritative value arrives over the
    // realtime `matches` subscription a moment later.
    //
    // Volleyball is the one sport whose score the trigger does not derive (it
    // short-circuits on sport slug, because sets are not a ledger sum) — and
    // volleyball never reaches this component; it has its own console.

    if (sport.slug === "football" && GOAL_EVENT_TYPES.has(eventType.type)) {
      notifyKeyMoment(notifyTarget, { eventType: eventType.type, playerId: player?.id, playerName: player?.name });
    }

    setSaving(false);
  }

  // Undo the most recent active event.
  //
  // ONLINE: ask the database for the latest non-voided row and void it — this
  // is the authority, so undo stays correct across the 3-device split even if
  // another device logged the last event.
  //
  // OFFLINE: the DB is unreachable, so fall back to the newest active event in
  // local state (by the monotonic sequence, then commit time). This is exactly
  // when undo matters most — a scorer who just mis-tapped in a dead spot — and
  // the old code query-only, so undo was impossible with no signal. A locally
  // queued event (still an optimistic ghost) is simply dropped from the queue.
  async function undoLast() {
    if (!confirm("Void the most recent event?")) return;
    setSaving(true);

    if (!isOnline) {
      const newest = reconcileMatchEvents(events, "desc").find((e) => !e.voided_at);
      if (!newest) {
        raiseSyncAlert("Nothing to undo yet.");
        setSaving(false);
        return;
      }
      // An optimistic ghost hasn't reached the DB — pull it from the offline
      // queue so it never replays, instead of trying to void a row that
      // doesn't exist server-side.
      if (newest.id.startsWith("optimistic-")) {
        setEvents((prev) => prev.filter((e) => e.id !== newest.id));
        const q = await getQueue(match.id);
        const match_ = q.find((x) => x.tempId === newest.id);
        if (match_?.id != null) {
          await dequeue(match_.id);
          setQueueSize((n) => Math.max(0, n - 1));
        }
      } else {
        // A confirmed row: mark it voided locally and let voidEvent's own
        // offline handling reconcile on reconnect.
        await voidEvent(newest.id);
      }
      setSaving(false);
      return;
    }

    const { data: latest, error: findErr } = await supabase
      .from("match_events")
      .select("id")
      .eq("match_id", match.id)
      .is("voided_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (findErr || !latest) {
      if (findErr) raiseSyncAlert("Undo failed — could not reach the ledger. Retry.");
      setSaving(false);
      return;
    }
    await voidEvent(latest.id);
    setSaving(false);
  }

  /** Soft-delete (void) an event. The DB trigger recomputes the score. */
  async function voidEvent(id: string) {
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, voided_at: new Date().toISOString() } : e)));
    const { error } = await voidMatchEventRow(id);
    if (error) {
      setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, voided_at: null } : e)));
      raiseSyncAlert(`Void failed: ${error.message}. Rolled back.`);
    }
  }

  /** Restore a voided event back into the active ledger. */
  async function restoreEvent(id: string) {
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, voided_at: null } : e)));
    const { error } = await restoreMatchEventRow(id);
    if (error) {
      setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, voided_at: new Date().toISOString() } : e)));
      raiseSyncAlert(`Restore failed: ${error.message}. Rolled back.`);
    }
  }

  /** Re-attribute an event to a different player. */
  async function reattributeEvent(id: string, player: Player) {
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, player_id: player.id, player } : e)));
    const { error } = await reattributeMatchEventRow(id, player.id);
    if (error) raiseSyncAlert(`Re-attribution failed: ${error.message}.`);
  }

  const periodLabel = useCallback(() => {
    if (sport.slug === "football") return match.current_period === 1 ? "1st Half" : "2nd Half";
    if (sport.slug === "basketball") {
      if ((match.current_period ?? 1) <= sportPeriodsCount) return `Q${match.current_period}`;
      const ot = (match.current_period ?? 1) - sportPeriodsCount;
      return ot === 1 ? "OT" : `OT${ot}`;
    }
    return `Set ${match.current_period}`;
  }, [sport.slug, sportPeriodsCount, match.current_period]);

  const nextPeriodLabel = (() => {
    const next = (match.current_period ?? 1) + 1;
    if (sport.slug === "football") return next === 1 ? "1st Half" : "2nd Half";
    if (sport.slug === "basketball") {
      if (next <= sportPeriodsCount) return `Q${next}`;
      const ot = next - sportPeriodsCount;
      return ot === 1 ? "OT" : `OT${ot}`;
    }
    return `Set ${next}`;
  })();

  // Football routes goals through the Shot funnel, so `goal` gets no button of
  // its own — but own goals and penalties still do, since neither begins with
  // an open-play shot the scorer would have tapped.
  const scoreEventTypes = sportEventTypes.filter(
    (e) => e.affects_score && !(sport.slug === "football" && e.type === "goal")
  );
  const systemEventTypes = ["half_start","half_end","match_end","quarter_start","quarter_end","set_start","set_end"];
  // Rapid micro-events get their own HUD strip instead of the generic grid.
  const microTypes = ["corner", "free_kick", "penalty_awarded"];
  const microEventTypes = sportEventTypes.filter((e) => microTypes.includes(e.type));
  // save / shot_on_target / shot_missed are reachable ONLY through the Shot
  // funnel, so keeping them out of the generic grid means there is exactly one
  // path that can log each — a scorer can never double-log the same attempt.
  const SHOT_OUTCOME_TYPES = new Set(["shot_on_target", "shot_missed", "shot_blocked"]);
  const otherEventTypes = sportEventTypes.filter((e) => !e.affects_score && !systemEventTypes.includes(e.type) && !e.type.startsWith("missed_") && !microTypes.includes(e.type) && e.type !== "save" && !SHOT_OUTCOME_TYPES.has(e.type));

  // Canonical newest-first order by the monotonic sequence (Phase J) — never
  // trusts realtime/optimistic array insertion order.
  const orderedEvents = useMemo(() => reconcileMatchEvents(events, "desc"), [events]);

  // Seed each team's on-court 5 once — from the submitted lineup if present,
  // else the first five by jersey. Only for basketball.
  useEffect(() => {
    if (!isBasketball) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("match_lineups")
        .select("team_id, player_id, submitted_at")
        .eq("match_id", match.id)
        .not("submitted_at", "is", null);
      if (cancelled) return;
      const byTeam: Record<string, string[]> = {};
      for (const row of (data ?? []) as { team_id: string; player_id: string }[]) {
        (byTeam[row.team_id] ??= []).push(row.player_id);
      }
      setOnCourt((prev) => {
        const next = { ...prev };
        for (const side of ["home", "away"] as const) {
          if (next[side].length > 0) continue;
          const teamId = side === "home" ? match.home_team_id : match.away_team_id;
          const roster = side === "home" ? homePlayers : awayPlayers;
          const submitted = (byTeam[teamId] ?? []).filter((id) => roster.some((p) => p.id === id));
          const seed =
            submitted.length >= 5
              ? submitted.slice(0, 5)
              : [...submitted, ...roster.filter((p) => !submitted.includes(p.id)).map((p) => p.id)].slice(0, 5);
          next[side] = seed;
        }
        return next;
      });
    })();
    return () => { cancelled = true; };
  }, [isBasketball, match.id, match.home_team_id, match.away_team_id, homePlayers, awayPlayers, supabase]);

  // Ejection watch: when a player crosses 2 technical fouls, flash the warning
  // and force them off the court. Derived-set diff so it fires once per player.
  useEffect(() => {
    if (!isBasketball) return;
    const newly = [...ejectedIds].filter((id) => !prevEjectedRef.current.has(id));
    prevEjectedRef.current = new Set(ejectedIds);
    if (newly.length === 0) return;
    const roster = [...homePlayers, ...awayPlayers];
    const first = roster.find((p) => p.id === newly[0]);
    setEjectionAlert(
      `PLAYER EJECTED — 2 TECHNICAL FOULS${first ? `: #${first.jersey_number ?? "?"} ${first.name}` : ""}`
    );
    haptic([60, 40, 60, 40, 60]);
    setOnCourt((o) => ({
      home: o.home.filter((id) => !ejectedIds.has(id)),
      away: o.away.filter((id) => !ejectedIds.has(id)),
    }));
    if (ejectionTimer.current) clearTimeout(ejectionTimer.current);
    ejectionTimer.current = setTimeout(() => setEjectionAlert(null), 6000);
  }, [ejectedIds, isBasketball, homePlayers, awayPlayers]);

  // ── Desktop hotkeys ────────────────────────────────────────────────
  // kbRef always holds the latest closure; a single listener (mounted once)
  // delegates to it, so we avoid re-subscribing on every render.
  kbRef.current = (e: KeyboardEvent) => {
    if (!isBasketball || !isLive) return;
    const target = e.target as HTMLElement | null;
    if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
    // Those own the keyboard. shotFunnel is in this list because
    // ShotOutcomePicker binds made/miss itself — handling them here too would
    // resolve the same attempt twice.
    if (showKeyboard || pending || pendingAssist || pendingSubOut || shotFunnel) return;

    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

    // Shot-location capture — allow a quick keyboard skip
    if (zoneAwaiting) {
      if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); resolveZone(undefined); }
      return;
    }

    // Shot value selection (after a shot hotkey)
    if (pendingShotSide) {
      const side = pendingShotSide;
      const teamId = side === "home" ? match.home_team_id : match.away_team_id;
      if (key === (keymap.shot_2 || "2")) {
        e.preventDefault();
        const et = sportEventTypes.find((x) => x.type === "points_2");
        if (et) handleEventButton(et, teamId, side);
        setPendingShotSide(null);
      } else if (key === (keymap.shot_3 || "3")) {
        e.preventDefault();
        const et = sportEventTypes.find((x) => x.type === "points_3");
        if (et) handleEventButton(et, teamId, side);
        setPendingShotSide(null);
      } else if (e.key === "Escape") { e.preventDefault(); setPendingShotSide(null); }
      return;
    }

    // Idle: map key → team + event slot
    const action = reverseKeymap(keymap)[key];
    if (!action) return;
    const [sidePart, slot] = action.split("_");
    if (sidePart !== "home" && sidePart !== "away") return;
    const side = sidePart as "home" | "away";
    if (side === "home" && !canScoreHome) return;
    if (side === "away" && !canScoreAway) return;
    e.preventDefault();
    const teamId = side === "home" ? match.home_team_id : match.away_team_id;
    if (slot === "shot") { setPendingShotSide(side); return; }
    const et = sportEventTypes.find((x) => x.type === slot);
    if (et) handleEventButton(et, teamId, side);
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => kbRef.current(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div className="min-h-screen bg-fenrix-charcoal flex flex-col">
      {/* Sync rollback alert — Monaco Crimson */}
      {syncAlert && (
        <div
          role="alert"
          className="sticky top-0 z-50 flex items-center gap-3 bg-fenrix-crimson text-white px-4 py-3 shadow-lg shadow-fenrix-crimson/30 animate-in slide-in-from-top duration-200"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <p className="flex-1 text-sm font-semibold leading-snug">{syncAlert}</p>
          <button
            aria-label="Dismiss alert"
            onClick={() => setSyncAlert(null)}
            className="fx-tap grid place-items-center h-7 w-7 rounded-lg bg-white/15 hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Ejection warning — high-priority, pulsing crimson */}
      {ejectionAlert && (
        <div
          role="alert"
          className="sticky top-0 z-[51] flex items-center gap-3 bg-fenrix-crimson text-white px-4 py-3 shadow-lg shadow-fenrix-crimson/40 animate-pulse"
        >
          <Ban className="h-5 w-5 shrink-0" />
          <p className="flex-1 text-sm font-black uppercase tracking-wide leading-snug">{ejectionAlert}</p>
          <button
            aria-label="Dismiss"
            onClick={() => setEjectionAlert(null)}
            className="fx-tap grid place-items-center h-7 w-7 rounded-lg bg-white/15 hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {(!isOnline || isFlushing) && (
        <div
          role="status"
          className={`sticky top-0 z-[49] flex items-center gap-3 px-4 py-2.5 text-sm font-bold ${
            isFlushing
              ? "bg-amber-500 text-black"
              : "bg-[color:var(--fenrix-surface-solid)] border-b border-[color:var(--fenrix-line)] text-zinc-200"
          }`}
        >
          {isFlushing ? (
            <>
              <Wifi className="h-4 w-4 animate-pulse shrink-0" />
              <span>Syncing {queueSize} queued event{queueSize !== 1 ? "s" : ""}…</span>
            </>
          ) : (
            <>
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Offline{queueSize > 0
                  ? ` — ${queueSize} event${queueSize !== 1 ? "s" : ""} queued`
                  : ""}
              </span>
            </>
          )}
        </div>
      )}

      {/* Role banner (3-device split) */}
      {isRoleScoped && (
        <div
          className={`sticky top-0 z-[48] flex items-center justify-center gap-2 px-4 py-2 text-xs font-black uppercase tracking-wider ${
            role === "home"
              ? "bg-cyan-500 text-black"
              : role === "away"
              ? "bg-fenrix-crimson text-white"
              : "bg-fenrix-volt text-black"
          }`}
        >
          {role === "official"
            ? "Official — clock & game control"
            : `${role === "home" ? "Home" : "Away"} scorer — ${
                role === "home" ? match.home_team?.name : match.away_team?.name
              }`}
        </div>
      )}

      {/* Header */}
      <div className="bg-[color:var(--fenrix-surface-solid)] px-4 py-3 flex items-center justify-between gap-3">
        <button
          onClick={() => router.push(isRoleScoped ? `/match/${match.id}` : "/admin")}
          className="fx-btn fx-btn-sm fx-btn-ghost"
        >
          <ChevronLeft className="h-4 w-4" /> Back
        </button>
        <span className="inline-flex min-w-0 items-center gap-2 fx-meta">
          <SportIcon slug={sport.slug} className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{sport.name}</span>
          <span aria-hidden className="fx-dot" />
          <span className="truncate">{match.season?.name}</span>
        </span>
        <div className="flex items-center gap-3">
          {isBasketball && (
            <button
              onClick={() => setShowKeyboard(true)}
              title="Scoring hotkeys"
              className="fx-btn fx-btn-sm fx-btn-neutral hidden md:inline-flex"
            >
              <Keyboard className="h-4 w-4" /> Hotkeys
            </button>
          )}
          <span className="fx-meta truncate">{match.venue}</span>
        </div>
      </div>

      {/* Scoreboard */}
      <div className="bg-[color:var(--fenrix-surface-solid)] px-4 pb-4 text-center">
        <div className="flex items-center justify-center gap-4 mt-2">
          <div className="flex-1 text-right">
            <div className="font-bold text-white text-base leading-tight">{match.home_team?.name}</div>
            <div className="fx-meta">{match.home_team?.short_name}</div>
            {isBasketball && isLive && (
              <TimeoutCounter
                value={match.home_timeouts_left ?? 5}
                align="right"
                editable={showControls || canScoreHome}
                onAdjust={(d) => adjustTimeout("home", d)}
              />
            )}
          </div>
          <div className="shrink-0">
            <div className="text-4xl font-black text-white tabular-nums">
              {match.home_score} <span className="text-zinc-600">–</span> {match.away_score}
            </div>
            {isVolleyball && <div className="fx-label-sm text-center">Sets</div>}
            {isVolleyball && match.status === "live" && currentPeriodScore && (
              <div className="mt-0.5 flex items-center justify-center gap-2 fx-meta">
                Set {match.current_period}
                <span aria-hidden className="fx-dot" />
                <span className="font-bold tabular-nums text-white">
                  {currentPeriodScore.home}–{currentPeriodScore.away}
                </span>
              </div>
            )}
            {/* One badge silhouette for every status, so the scoreboard doesn't
                change height as the match moves through its states. */}
            <div className="mt-1.5 flex items-center justify-center gap-2">
              {match.status === "live" && (
                <>
                  <span className="fx-badge bg-fenrix-volt/10 border border-fenrix-volt/30 px-2.5 py-1 text-fenrix-volt">
                    <span className="h-1.5 w-1.5 rounded-full bg-fenrix-volt animate-pulse" />
                    Live
                  </span>
                  <span aria-hidden className="fx-dot" />
                  <span className="fx-meta">{periodLabel()}</span>
                </>
              )}
              {match.status === "halftime" && (
                <span className="fx-badge bg-amber-400/10 border border-amber-400/30 px-2.5 py-1 text-amber-300">
                  {sportPeriodsName} Break
                </span>
              )}
              {match.status === "scheduled" && (
                <span className="fx-badge bg-white/[0.06] border border-[color:var(--fenrix-line-soft)] px-2.5 py-1 text-zinc-400">
                  Not started
                </span>
              )}
            </div>
            {/* Continuous counting match clock — anchored to period_start_time */}
            {match.status === "live" && (
              <div className="flex justify-center mt-1.5">
                <LiveClock
                  startedAt={match.period_start_time ?? match.started_at}
                  running={match.clock_running}
                  period={match.current_period ?? 1}
                  sportSlug={sport.slug}
                />
              </div>
            )}
          </div>
          <div className="flex-1 text-left">
            <div className="font-bold text-white text-base leading-tight">{match.away_team?.name}</div>
            <div className="fx-meta">{match.away_team?.short_name}</div>
            {isBasketball && isLive && (
              <TimeoutCounter
                value={match.away_timeouts_left ?? 5}
                align="left"
                editable={showControls || canScoreAway}
                onAdjust={(d) => adjustTimeout("away", d)}
              />
            )}
          </div>
        </div>

        {periodScores.length > 0 && (
          <div className="flex justify-center gap-2 mt-3 flex-wrap">
            {periodScores.map((q) => (
              <div key={q.period} className="flex items-center gap-2 rounded-lg bg-white/5 border border-[color:var(--fenrix-line)] px-2.5 py-1">
                <span className="fx-label-sm">{q.label}</span>
                <span aria-hidden className="fx-dot" />
                <span className="text-xs font-bold tabular-nums text-zinc-200">{q.home}–{q.away}</span>
              </div>
            ))}
          </div>
        )}

        {/* Game controls — official / full only */}
        {showControls && (
        <div className="flex justify-center gap-3 mt-4">
          {match.status === "scheduled" && (
            <button onClick={startMatch} disabled={saving} className="fx-btn fx-btn-lg fx-btn-volt">
              <Play className="h-4 w-4" /> Start Match
            </button>
          )}
          {match.status === "live" && (
            <>
              {(() => {
                const isEndMatch =
                  !isVolleyball &&
                  (match.current_period ?? 0) >= sportPeriodsCount &&
                  !(sport.slug === "basketball" && match.home_score === match.away_score);
                return (
                  <button onClick={endPeriod} disabled={saving} className="fx-btn fx-btn-md fx-btn-amber">
                    {isEndMatch ? <Square className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {isVolleyball ? "End Set" : isEndMatch ? "End Match" : "End Period"}
                  </button>
                );
              })()}
              {events.length > 0 && (
                <button onClick={undoLast} disabled={saving} className="fx-btn fx-btn-md fx-btn-neutral">
                  <Undo2 className="h-4 w-4" /> Undo
                </button>
              )}
            </>
          )}
          {match.status === "halftime" && (
            isBasketballTiedAtEnd ? (
              <button onClick={startNextPeriod} disabled={saving} className="fx-btn fx-btn-lg fx-btn-amber animate-pulse">
                <Play className="h-4 w-4" /> Start {nextPeriodLabel} (Tied)
              </button>
            ) : (
              <button onClick={startNextPeriod} disabled={saving} className="fx-btn fx-btn-lg fx-btn-volt">
                <Play className="h-4 w-4" /> Start {nextPeriodLabel}
              </button>
            )
          )}
        </div>
        )}
      </div>

      {/* Device-assignment links — official/full only, and never inside a
          /score/[token] session: a Timekeeper's token has no Supabase auth
          session, so admin_list_scorer_tokens would only ever error for
          them, and a token holder should never be able to view or rotate
          the other two links anyway. */}
      {(role === "official" || role === "full") && !scorerToken && (
        <DeviceLinks matchId={match.id} />
      )}

      {/* Event buttons — only shown when live */}
      {match.status === "live" && (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {/* Basketball 3-column courtside HUD (per visible side) */}
          {isBasketball && visibleSides.length > 0 && (
            <div className="space-y-4">
              {visibleSides.map((side) => (
                <BasketballHud
                  key={side}
                  side={side}
                  team={side === "home" ? match.home_team! : match.away_team!}
                  roster={side === "home" ? homePlayers : awayPlayers}
                  onCourtIds={onCourt[side]}
                  personalFouls={personalFouls}
                  ejectedIds={ejectedIds}
                  saving={saving}
                  flashKey={flashKey}
                  onShot={startShot}
                  onMetric={startMetric}
                  onOpenSub={() => setSubSide(side)}
                />
              ))}
            </div>
          )}

          {/* Scoring events (non-basketball) */}
          {!isBasketball && visibleSides.length > 0 && scoreEventTypes.length > 0 && (
            <Section label="Scoring">
              <TeamButtons
                eventTypes={scoreEventTypes}
                homeTeam={match.home_team!}
                awayTeam={match.away_team!}
                onEvent={handleEventButton}
                saving={saving}
                sides={visibleSides}
              />
            </Section>
          )}

          {/* Rapid micro-event HUD — direct hit targets, no player attribution */}
          {sport.slug === "football" && visibleSides.length > 0 && microEventTypes.length > 0 && (
            <Section label="Rapid Micro-Events">
              <div className="space-y-2">
                {visibleSides.map((side) => {
                  const team = side === "home" ? match.home_team : match.away_team;
                  const teamId = side === "home" ? match.home_team_id : match.away_team_id;
                  return (
                    <div key={side} className="flex items-center gap-2">
                      <span className="w-12 shrink-0 truncate fx-label-sm">
                        {team?.short_name ?? side}
                      </span>
                      <div className="grid grid-cols-3 gap-2 flex-1">
                        {microEventTypes.map((et) => (
                          <button
                            key={et.type}
                            disabled={saving}
                            onClick={() => logEvent(et, teamId, null)}
                            className="fx-btn fx-btn-sm fx-btn-outline-volt h-11 uppercase tracking-wider"
                          >
                            {et.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Section>
          )}

          {/* Shot — the single entry point for every football attempt,
              including goals. There is no separate Goal button. */}
          {sport.slug === "football" && visibleSides.length > 0 && !pendingShot && (
            <Section label="Shot">
              <div className={`grid ${visibleSides.length === 1 ? "grid-cols-1" : "grid-cols-2"} gap-3`}>
                {visibleSides.map((side) => {
                  const team = side === "home" ? match.home_team : match.away_team;
                  const teamId = side === "home" ? match.home_team_id : match.away_team_id;
                  return (
                    <button
                      key={side}
                      disabled={saving}
                      onClick={() => setPendingShot({ teamId, side, stage: "outcome" })}
                      className="fx-btn fx-btn-volt flex-col items-start gap-0.5 rounded-2xl px-4 py-4 text-left"
                    >
                      <span className="text-[10px] uppercase tracking-wider opacity-80">{team?.short_name ?? side}</span>
                      {/* Lucide glyph, not an emoji — emoji render at a
                          platform-specific size/weight and can't inherit colour. */}
                      <span className="inline-flex items-center gap-2 text-lg font-black">
                        <Crosshair className="h-5 w-5" /> Shot
                      </span>
                    </button>
                  );
                })}
              </div>
            </Section>
          )}

          {/* Shot funnel — same PickerShell as every other scorer decision.
              Each answer either logs the attempt or asks the next question. */}
          {pendingShot && (
            <PickerShell
              title={pendingShot.stage === "outcome" ? "Shot — did it go in?" : "How did the attempt end?"}
              onCancel={() => {
                setPendingShot(null);
                setShotWasSaved(false);
              }}
            >
              {pendingShot.stage === "outcome" ? (
                <>
                  <PickerOption
                    tone="make"
                    onClick={() => {
                      const { teamId, side } = pendingShot;
                      const et = sportEventTypes.find((e) => e.type === "goal");
                      setPendingShot(null);
                      setShotWasSaved(false);
                      // The shooter picker routes `goal` straight on to the
                      // assist picker, exactly as the old Goal button did.
                      if (et) setPending({ eventType: et, teamId, side });
                    }}
                  >
                    <span className="text-lg font-black">GOAL</span>
                    <span className="block text-xs font-medium opacity-75 mt-0.5">Then pick scorer + assist</span>
                  </PickerOption>
                  <PickerOption onClick={() => setPendingShot({ ...pendingShot, stage: "stop" })}>
                    <span className="text-lg font-black">No Goal</span>
                    <span className="block text-xs font-medium text-gray-300 mt-0.5">Saved, blocked or wide</span>
                  </PickerOption>
                </>
              ) : (
                <>
                  <PickerOption
                    onClick={() => {
                      const { teamId, side } = pendingShot;
                      const et = sportEventTypes.find((e) => e.type === "shot_on_target");
                      setPendingShot(null);
                      // Save is credited after the shooter is chosen, so
                      // cancelling the picker cannot leave a stray save.
                      setShotWasSaved(true);
                      if (et) setPending({ eventType: et, teamId, side });
                    }}
                  >
                    <span className="inline-flex items-center gap-2"><Hand className="h-4 w-4" /> Saved</span>
                    <span className="block text-xs font-medium text-gray-300 mt-0.5">On target · credits keeper</span>
                  </PickerOption>
                  <PickerOption
                    onClick={() => {
                      const { teamId, side } = pendingShot;
                      const et = sportEventTypes.find((e) => e.type === "shot_blocked");
                      setPendingShot(null);
                      setShotWasSaved(false);
                      if (et) setPending({ eventType: et, teamId, side });
                    }}
                  >
                    Blocked
                    <span className="block text-xs font-medium text-gray-300 mt-0.5">Outfield block · not a tackle</span>
                  </PickerOption>
                  <PickerOption
                    onClick={() => {
                      const { teamId, side } = pendingShot;
                      const et = sportEventTypes.find((e) => e.type === "shot_missed");
                      setPendingShot(null);
                      setShotWasSaved(false);
                      if (et) setPending({ eventType: et, teamId, side });
                    }}
                  >
                    Off Target
                    <span className="block text-xs font-medium text-gray-300 mt-0.5">Missed the frame</span>
                  </PickerOption>
                </>
              )}
            </PickerShell>
          )}

          {/* No standalone "+ Save" button: every save is now produced by the
              Shot funnel (On Target → Save), which guarantees each save has the
              attempt that caused it and can't be double-logged alongside it. */}

          {/* Other events (non-basketball — basketball metrics live in the HUD) */}
          {!isBasketball && visibleSides.length > 0 && otherEventTypes.length > 0 && (
            <Section label="Events">
              <TeamButtons
                eventTypes={otherEventTypes}
                homeTeam={match.home_team!}
                awayTeam={match.away_team!}
                sides={visibleSides}
                onEvent={handleEventButton}
                saving={saving}
              />
            </Section>
          )}

          {/* Event log */}
          <Section label="Event Log">
            <EventLog events={orderedEvents} sport={sport} onSelectEvent={setEditingEvent} />
          </Section>

          {/* Chaos engineering panel — development builds only */}
          {process.env.NODE_ENV === "development" && <ChaosMonkey />}
        </div>
      )}

      {/* Halftime — show event log */}
      {match.status === "halftime" && (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {isBasketballTiedAtEnd && (
            <div className="fx-surface border-amber-400/40 bg-amber-400/[0.07] p-5 max-w-md mx-auto text-center">
              {/* Single leading glyph. The flanking pair of Zap icons was the
                  only mirrored-icon heading in the app. */}
              <div className="mb-2 flex items-center justify-center gap-2 fx-label text-amber-300">
                <Zap className="h-4 w-4" /> Overtime Required
              </div>
              <p className="fx-meta text-zinc-300 mb-4 leading-relaxed">
                {match.current_period === 4 ? "Regulation" : `OT${(match.current_period ?? 4) - 4}`} ended in a tie ({match.home_score} – {match.away_score}).
                Start the next overtime period to determine a winner.
              </p>
              <button onClick={startNextPeriod} disabled={saving} className="fx-btn fx-btn-lg fx-btn-amber w-full">
                <Play className="h-4 w-4" /> Start {nextPeriodLabel}
              </button>
            </div>
          )}
          <Section label={`${periodLabel()} Events`}>
            <EventLog events={orderedEvents} sport={sport} onSelectEvent={setEditingEvent} />
          </Section>
        </div>
      )}

      {/* Hotkey settings / help panel */}
      {showKeyboard && (
        <KeyboardHelp
          keymap={keymap}
          onChange={setKeymap}
          onClose={() => setShowKeyboard(false)}
          homeShort={match.home_team?.short_name ?? "Home"}
          awayShort={match.away_team?.short_name ?? "Away"}
        />
      )}

      {/* Shot-value picker — opened by the Shot hotkey (Q/A). Pick 2 or 3. */}
      {pendingShotSide && (
        <PickerShell
          title={`Shot — ${pendingShotSide === "home" ? match.home_team?.short_name : match.away_team?.short_name}`}
          hint={`press ${keymap.shot_2 || "2"} / ${keymap.shot_3 || "3"}`}
          onCancel={() => setPendingShotSide(null)}
        >
          {(["points_2", "points_3"] as const).map((slug) => {
            const et = sportEventTypes.find((x) => x.type === slug);
            if (!et) return null;
            const teamId = pendingShotSide === "home" ? match.home_team_id : match.away_team_id;
            return (
              <PickerOption
                key={slug}
                onClick={() => {
                  handleEventButton(et, teamId, pendingShotSide);
                  setPendingShotSide(null);
                }}
              >
                <span className="text-lg font-black">{et.label}</span>
              </PickerOption>
            );
          })}
        </PickerShell>
      )}

      {/* Attempt funnel step 1 — Made or Missed, for every basketball shot. */}
      {shotFunnel && (
        <ShotOutcomePicker
          title={`${shotFunnel.kind === "ft" ? "Free Throw" : `${shotFunnel.kind}PT`} — ${
            shotFunnel.side === "home" ? match.home_team?.short_name : match.away_team?.short_name
          }`}
          madeHint={shotFunnel.kind === "ft" ? "Then pick the shooter" : "Then tap the spot, shooter + assist"}
          missHint={shotFunnel.kind === "ft" ? "Then pick the shooter" : "Then tap the spot, then the shooter"}
          madeKey={keymap.made || "m"}
          missKey={keymap.miss || "x"}
          onResolve={resolveShotOutcome}
          onCancel={() => setShotFunnel(null)}
        />
      )}

      {/* Attempt funnel step 2 (2PT/3PT only) — where on the floor. */}
      {zoneAwaiting && (
        <PickerShell
          title={`${zoneAwaiting.isMissed ? "Missed" : "Made"} — where from?`}
          hint="Enter = skip"
          onCancel={() => setZoneAwaiting(null)}
        >
          <ZonePicker onSelect={resolveZone} onSkip={() => resolveZone(undefined)} />
        </PickerShell>
      )}

      {/* Player picker modal — basketball scopes to the on-court 5 (minus ejected) */}
      {pending && (
        <PlayerPicker
          players={(() => {
            const roster = pending.side === "home" ? homePlayers : awayPlayers;
            const oc = onCourt[pending.side];
            if (isBasketball && oc.length > 0) {
              return sortBasketballPlayers(
                roster.filter((p) => oc.includes(p.id) && !ejectedIds.has(p.id))
              );
            }
            // Football substitutions are one-way: someone already withdrawn or
            // sent off can never be the player coming ON.
            if (!isBasketball && pending.eventType.type === "substitution") {
              return roster.filter((p) => !offFieldIds.has(p.id) && !sentOffIds.has(p.id));
            }
            return roster;
          })()}
          teamName={pending.side === "home" ? (match.home_team?.name ?? "") : (match.away_team?.name ?? "")}
          eventLabel={pending.eventType.label}
          onSelect={(player) => {
            if (pending.eventType.type === "goal" || pending.eventType.type === "points_2" || pending.eventType.type === "points_3") {
              setPendingAssist({
                scorer: player,
                teamId: pending.teamId,
                side: pending.side,
                eventType: pending.eventType,
                zone: pending.zone,
              });
              setPending(null);
              return;
            }

            // Substitutions need both halves of the swap — the first pick is
            // the player coming ON, then a second picker asks who goes OFF.
            if (pending.eventType.type === "substitution") {
              setPendingSubOut({
                playerIn: player,
                teamId: pending.teamId,
                side: pending.side,
                eventType: pending.eventType,
              });
              setPending(null);
              return;
            }

            logEvent(pending.eventType, pending.teamId, player, null, pending.zone);
            // An on-target attempt the keeper stopped credits the save only
            // now, once the shot itself is on the ledger.
            if (pending.eventType.type === "shot_on_target" && shotWasSaved) {
              creditSaveToDefendingGk(pending.side);
            }
            setShotWasSaved(false);
            setPending(null);
          }}
          onCancel={() => {
            setShotWasSaved(false);
            setPending(null);
          }}
        />
      )}

      {/* Keeper fallback — the defending side named no GK in the lineup, so the
          scorer says who made the save rather than the save being lost. */}
      {pendingSaveSide && (
        <PlayerPicker
          players={pendingSaveSide === "home" ? homePlayers : awayPlayers}
          teamName={
            pendingSaveSide === "home"
              ? (match.home_team?.name ?? "Home")
              : (match.away_team?.name ?? "Away")
          }
          eventLabel="Who made the save?"
          onSelect={(keeper) => {
            const et = sportEventTypes.find((e) => e.type === "save");
            const teamId = pendingSaveSide === "home" ? match.home_team_id : match.away_team_id;
            if (et) logEvent(et, teamId, keeper);
            setPendingSaveSide(null);
          }}
          onCancel={() => setPendingSaveSide(null)}
        />
      )}

      {/* Substitution stage 2 — who came off? */}
      {pendingSubOut && (
        <PlayerPicker
          players={(pendingSubOut.side === "home" ? homePlayers : awayPlayers).filter(
            (p) =>
              p.id !== pendingSubOut.playerIn.id &&
              // Can't withdraw someone who is already off the pitch.
              (isBasketball || (!offFieldIds.has(p.id) && !sentOffIds.has(p.id)))
          )}
          teamName={pendingSubOut.side === "home" ? (match.home_team?.name ?? "") : (match.away_team?.name ?? "")}
          eventLabel={`Sub: ${pendingSubOut.playerIn.name} ON — who came OFF?`}
          onSelect={(playerOut) => {
            logEvent(pendingSubOut.eventType, pendingSubOut.teamId, pendingSubOut.playerIn, null, undefined, {
              player_out_id: playerOut.id,
              player_out_name: playerOut.name,
            });
            setPendingSubOut(null);
          }}
          onCancel={() => setPendingSubOut(null)}
        />
      )}

      {/* Captaincy handover — the armband holder went off and there's no
          vice-captain on the field, so the scorer nominates a replacement.
          Dismissible: play continues, and the prompt returns until resolved. */}
      {nominationSide && !captaincyDismissed && (
        <PlayerPicker
          players={(nominationSide === "home" ? homePlayers : awayPlayers).filter((p) =>
            (nominationSide === "home" ? homeCaptaincy : awayCaptaincy).onFieldIds.includes(p.id)
          )}
          teamName={
            nominationSide === "home"
              ? (match.home_team?.name ?? "Home")
              : (match.away_team?.name ?? "Away")
          }
          eventLabel="Captain went off — nominate a new captain"
          onSelect={(player) => {
            nominateCaptain(nominationSide, player);
          }}
          onCancel={() => setCaptaincyDismissed(true)}
        />
      )}

      {/* Assist picker modal placed inside main layout flow */}
      {pendingAssist && (
        <AssistPicker
          players={(() => {
            const roster = pendingAssist.side === "home" ? homePlayers : awayPlayers;
            const oc = onCourt[pendingAssist.side];
            return isBasketball && oc.length > 0
              ? sortBasketballPlayers(roster.filter((p) => oc.includes(p.id) && !ejectedIds.has(p.id)))
              : roster;
          })()}
          scorerId={pendingAssist.scorer.id}
          onSelect={(assistPlayer) => {
            logEvent(
              pendingAssist.eventType,
              pendingAssist.teamId,
              pendingAssist.scorer,
              assistPlayer,
              pendingAssist.zone
            );
            setPendingAssist(null);
          }}
          // The score itself was already decided at the previous step — this
          // sheet only ever asks WHO assisted. Escape/Cancel used to discard
          // the whole goal/basket along with the assist question, silently
          // wiping a score the scorer had already confirmed. Dismissing here
          // must only ever mean "no assist," matching the Enter-with-nothing-
          // typed keyboard path, never "undo the score."
          onCancel={() => {
            logEvent(
              pendingAssist.eventType,
              pendingAssist.teamId,
              pendingAssist.scorer,
              null,
              pendingAssist.zone
            );
            setPendingAssist(null);
          }}
        />
      )}

      {/* Ledger action sheet — void / restore / re-attribute an existing event */}
      {editingEvent && (
        <div
          className="fixed inset-0 bg-black/70 z-50 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Event actions"
          onClick={() => setEditingEvent(null)}
        >
          <div className="fx-surface-solid w-full rounded-t-2xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="text-center space-y-1">
              <p className="flex flex-wrap items-center justify-center gap-2 font-bold text-white">
                {sportEventTypes.find((e) => e.type === editingEvent.event_type)?.label ?? editingEvent.event_type}
                {editingEvent.player && (
                  <>
                    <span aria-hidden className="fx-dot" />
                    <span className="text-zinc-300">#{editingEvent.player.jersey_number} {editingEvent.player.name}</span>
                  </>
                )}
              </p>
              <p className="flex flex-wrap items-center justify-center gap-2 fx-meta">
                {editingEvent.team?.short_name}
                {editingEvent.voided_at && (
                  <>
                    <span aria-hidden className="fx-dot" />
                    <span className="fx-badge bg-fenrix-crimson/15 px-2 py-0.5 text-fenrix-crimson">Voided</span>
                  </>
                )}
              </p>
            </div>

            {!editingEvent.voided_at ? (
              <>
                <button
                  onClick={() => { setReattributing(editingEvent); setEditingEvent(null); }}
                  className="fx-btn fx-btn-md fx-btn-neutral w-full py-3"
                >
                  Change player
                </button>
                <button
                  onClick={() => { voidEvent(editingEvent.id); setEditingEvent(null); }}
                  className="fx-btn fx-btn-md fx-btn-crimson w-full py-3"
                >
                  Void event
                </button>
              </>
            ) : (
              <button
                onClick={() => { restoreEvent(editingEvent.id); setEditingEvent(null); }}
                className="fx-btn fx-btn-md fx-btn-volt w-full py-3"
              >
                Restore event
              </button>
            )}

            <button onClick={() => setEditingEvent(null)} className="fx-btn fx-btn-md fx-btn-ghost w-full">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Re-attribution player picker */}
      {reattributing && (
        <PlayerPicker
          players={reattributing.team_id === match.home_team_id ? homePlayers : awayPlayers}
          teamName={reattributing.team_id === match.home_team_id ? (match.home_team?.name ?? "") : (match.away_team?.name ?? "")}
          eventLabel={`Re-attribute: ${sportEventTypes.find((e) => e.type === reattributing.event_type)?.label ?? reattributing.event_type}`}
          onSelect={(player) => { reattributeEvent(reattributing.id, player); setReattributing(null); }}
          onCancel={() => setReattributing(null)}
        />
      )}

      {/* Substitution sheet — set the on-court 5 (basketball) */}
      {subSide && (
        <SubstitutionSheet
          teamName={subSide === "home" ? (match.home_team?.name ?? "Home") : (match.away_team?.name ?? "Away")}
          roster={(subSide === "home" ? homePlayers : awayPlayers).filter((p) => p.is_active !== false)}
          onCourtIds={onCourt[subSide]}
          personalFouls={personalFouls}
          ejectedIds={ejectedIds}
          onDone={(five) => commitSub(subSide, five)}
          onClose={() => setSubSide(null)}
        />
      )}
    </div>
  );
}

const DEVICE_ROLE_META: { role: "official" | "home" | "away"; label: string }[] = [
  { role: "official", label: "Timekeeper (clock & control)" },
  { role: "home", label: "Home scorer" },
  { role: "away", label: "Away scorer" },
];

/**
 * Secret, match-scoped links a scorer or admin hands to two more people —
 * no Fenrix account required. Each link is backed by a token in
 * match_scorer_tokens (phase-bk); the /score/[token] route resolves it
 * through scorer_token_resolve and every write from that session goes
 * through the matching scorer_token_* RPC instead of a direct table write,
 * since the recipient never gets a Supabase auth session for RLS to key off.
 */
function DeviceLinks({ matchId }: { matchId: string }) {
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [rotating, setRotating] = useState<string | null>(null);
  const [error, setError] = useState("");
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  useEffect(() => {
    if (!open || Object.keys(tokens).length > 0) return;
    supabase.rpc("admin_list_scorer_tokens", { p_match_id: matchId }).then(({ data, error: rpcError }) => {
      if (rpcError) {
        setError("Couldn't load device links — check your connection and reopen this panel.");
        return;
      }
      const next: Record<string, string> = {};
      for (const row of (data ?? []) as { role: string; token: string }[]) next[row.role] = row.token;
      setTokens(next);
    });
  }, [open, matchId, supabase, tokens]);

  async function copy(role: string, token: string) {
    try {
      await navigator.clipboard.writeText(`${origin}/score/${token}`);
      setCopied(role);
      setTimeout(() => setCopied(null), 2000);
    } catch { /* clipboard blocked — link is still shown */ }
  }

  async function rotate(role: string) {
    if (!confirm("Regenerate this link? The old one will stop working immediately.")) return;
    setRotating(role);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_rotate_scorer_token", {
      p_match_id: matchId,
      p_role: role,
    });
    if (rpcError || !data) {
      setError(`Regenerate failed: ${rpcError?.message ?? "unknown error"}.`);
    } else {
      setTokens((prev) => ({ ...prev, [role]: data as string }));
    }
    setRotating(null);
  }

  return (
    <div className="border-t border-[color:var(--fenrix-line)] bg-white/[0.02]">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="fx-tap w-full flex items-center justify-between px-4 py-2.5 fx-label hover:text-zinc-100"
      >
        <span className="inline-flex items-center gap-2">
          <Keyboard className="h-3.5 w-3.5" /> Assign scoring devices (3-person mode)
        </span>
        {/* Vector chevron. "▲"/"▼" are text glyphs — they render at a
            font-dependent size and can't be rotated or animated. */}
        <ChevronLeft className={`h-4 w-4 shrink-0 transition-transform duration-150 ${open ? "rotate-90" : "-rotate-90"}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2">
          <p className="fx-meta">
            Send each link to that person&apos;s phone — no Fenrix login needed. All three score the same live game together.
          </p>
          {error && <div className="text-xs text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{error}</div>}
          {DEVICE_ROLE_META.map(({ role, label }) => {
            const token = tokens[role];
            return (
              <div key={role} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-zinc-200">{label}</div>
                  <div className="fx-meta truncate">{token ? `${origin}/score/${token}` : "Loading…"}</div>
                </div>
                <button
                  onClick={() => token && copy(role, token)}
                  disabled={!token}
                  className="fx-btn fx-btn-sm fx-btn-neutral shrink-0"
                >
                  {copied === role ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied === role ? "Copied" : "Copy"}
                </button>
                <button
                  onClick={() => rotate(role)}
                  disabled={!token || rotating === role}
                  aria-label={`Regenerate ${label} link`}
                  title="Regenerate — invalidates the current link"
                  className="fx-btn fx-btn-sm fx-btn-ghost shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${rotating === role ? "animate-spin" : ""}`} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Continuous counting match clock — ticks every second while clock_running,
 * anchored to period_start_time. Football shows the cumulative match minute
 * (45' carried into the second half); basketball/volleyball count the period.
 */
function LiveClock({
  startedAt,
  running,
  period,
  sportSlug,
}: {
  startedAt: string | null;
  running: boolean;
  period: number;
  sportSlug: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  // Render only after mount — Date.now() output can't be server-rendered safely.
  if (!mounted || !startedAt) return null;

  const elapsedMs = Math.max(0, Date.now() - new Date(startedAt).getTime());
  const baseMs = sportSlug === "football" ? Math.max(0, period - 1) * 45 * 60 * 1000 : 0;
  const totalMs = baseMs + elapsedMs;
  const mins = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);

  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg bg-fenrix-volt/10 border border-fenrix-volt/25 px-2.5 py-1">
      <span className={`h-1.5 w-1.5 rounded-full bg-fenrix-volt ${running ? "animate-pulse" : "opacity-40"}`} />
      <span className="font-mono font-black text-fenrix-volt tabular-nums text-sm leading-none">
        {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
      </span>
      {!running && <span className="text-[9px] font-bold text-fenrix-volt/60 uppercase">paused</span>}
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      {/* Label + hairline rule — the structural divider the section headers
          previously implied with a bare margin. */}
      <div className="mb-2 flex items-center gap-3">
        <p className="fx-label shrink-0">{label}</p>
        <span aria-hidden className="fx-rule-x flex-1" />
      </div>
      {children}
    </div>
  );
}

type TeamButtonsProps = {
  eventTypes: EventTypeConfig[];
  homeTeam: { id: string; name: string; short_name: string };
  awayTeam: { id: string; name: string; short_name: string };
  onEvent: (et: EventTypeConfig, teamId: string, side: "home" | "away") => void;
  saving: boolean;
  sides: ("home" | "away")[];
};

function TeamButtons({ eventTypes, homeTeam, awayTeam, onEvent, saving, sides }: TeamButtonsProps) {
  // Tinted surfaces rather than five saturated fills. The previous map pulled
  // from five unrelated Tailwind hues at 600–700 weight, which made this grid
  // read as a different product from the rest of the console.
  const colorMap: Record<string, string> = {
    green: "bg-fenrix-volt/10 text-fenrix-volt border-fenrix-volt/30 hover:bg-fenrix-volt/20",
    yellow: "bg-amber-400/10 text-amber-300 border-amber-400/30 hover:bg-amber-400/20",
    red: "bg-fenrix-crimson/10 text-fenrix-crimson border-fenrix-crimson/30 hover:bg-fenrix-crimson/20",
    blue: "bg-cyan-400/10 text-cyan-300 border-cyan-400/30 hover:bg-cyan-400/20",
    gray: "bg-white/5 text-zinc-300 border-[color:var(--fenrix-line)] hover:bg-white/10",
  };
  const teamFor = (side: "home" | "away") => (side === "home" ? homeTeam : awayTeam);
  // Single-team view (home/away scorer) gets one wide column; full view keeps 2.
  const gridCols = sides.length === 1 ? "grid-cols-1" : "grid-cols-2";

  return (
    <div className={`grid ${gridCols} gap-x-3 gap-y-2`}>
      {eventTypes.map((et) => (
        <div key={et.type} className="contents">
          {sides.map((side) => {
            const team = teamFor(side);
            return (
              <button
                key={side}
                onClick={() => onEvent(et, team.id, side)}
                disabled={saving}
                className={`fx-btn fx-btn-md flex-col items-start gap-0.5 border px-3 py-3 text-left ${colorMap[et.color] ?? colorMap.gray}`}
              >
                <EventIcon type={et.type} className="h-4 w-4" />
                <span className="fx-label-sm block">{team.short_name}</span>
                <span className="text-sm font-bold">{et.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Header timeout tracker — "TO left [X]" with +/- controls (basketball). */
function TimeoutCounter({
  value,
  align,
  editable,
  onAdjust,
}: {
  value: number;
  align: "left" | "right";
  editable: boolean;
  onAdjust: (delta: number) => void;
}) {
  // The +/- controls keep their slots when not editable. Previously they were
  // unmounted entirely, so the timeout row changed width — and the team block
  // above it visibly re-centred — the moment a scorer's permissions differed.
  const step =
    "grid place-items-center h-6 w-6 rounded-lg bg-white/10 text-white hover:bg-white/20 " +
    "transform transition-all duration-150 cursor-pointer active:scale-90";

  return (
    <div className={`mt-1 flex items-center gap-1 ${align === "right" ? "flex-row-reverse justify-start" : "justify-start"}`}>
      <span className="fx-label-sm">TO</span>
      <button
        onClick={() => onAdjust(-1)}
        aria-label="Use a timeout"
        aria-hidden={!editable}
        tabIndex={editable ? 0 : -1}
        className={`${step} ${editable ? "" : "invisible"}`}
      >
        <Minus className="h-3 w-3" />
      </button>
      <span className="w-5 text-center text-sm font-black tabular-nums text-fenrix-volt">{value}</span>
      <button
        onClick={() => onAdjust(1)}
        aria-label="Restore a timeout"
        aria-hidden={!editable}
        tabIndex={editable ? 0 : -1}
        className={`${step} ${editable ? "" : "invisible"}`}
      >
        <Plus className="h-3 w-3" />
      </button>
    </div>
  );
}

const HUD_METRICS: { type: string; label: string; tone: "neutral" | "tech" | "danger" }[] = [
  { type: "rebound", label: "REB", tone: "neutral" },
  { type: "technical_foul", label: "TF", tone: "tech" },
  { type: "turnover", label: "TO", tone: "neutral" },
  { type: "steal", label: "STL", tone: "neutral" },
  { type: "block", label: "BLK", tone: "neutral" },
  { type: "foul", label: "PF", tone: "danger" },
];

/**
 * Basketball 3-column courtside HUD for one team: 2PT column, center metrics
 * grid (Free Throw + 2×3), 3PT column, and the on-court 5 slot row.
 */
function BasketballHud({
  side,
  team,
  roster,
  onCourtIds,
  personalFouls,
  ejectedIds,
  saving,
  flashKey,
  onShot,
  onMetric,
  onOpenSub,
}: {
  side: "home" | "away";
  team: { id: string; name: string; short_name: string };
  roster: Player[];
  onCourtIds: string[];
  personalFouls: Record<string, number>;
  ejectedIds: Set<string>;
  saving: boolean;
  flashKey: string | null;
  onShot: (kind: "2" | "3" | "ft", side: "home" | "away") => void;
  onMetric: (type: string, side: "home" | "away") => void;
  onOpenSub: () => void;
}) {
  // On-court rail reads PG → SG → SF → PF → C, the order a coach calls a
  // lineup, so a scorer finds the same player in the same place every time.
  const onCourt = sortBasketballPlayers(
    onCourtIds.map((id) => roster.find((p) => p.id === id)).filter(Boolean) as Player[]
  );
  const ejected = roster.filter((p) => ejectedIds.has(p.id));
  const emptyCount = Math.max(0, 5 - onCourt.length);

  /* One tap per shot VALUE, not per outcome. Made/missed is answered in the
     funnel that opens next, so the HUD is three big targets instead of six —
     less to scan mid-possession, and no way to hit "miss" meaning "make". */
  const SHOT = "bg-fenrix-volt/15 text-fenrix-volt border-fenrix-volt/40 hover:bg-fenrix-volt/25";
  const FLASH = "bg-fenrix-volt text-black border-fenrix-volt scale-[1.02]";

  const shotBtn = (kind: "2" | "3", label: string) => (
    <button
      disabled={saving}
      onClick={() => onShot(kind, side)}
      className={`fx-btn h-full min-h-[7rem] w-full rounded-2xl border text-2xl font-black tracking-tight ${
        flashKey === `shot-${side}-${kind}` ? FLASH : SHOT
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="fx-surface p-3 space-y-3">
      <p className="flex items-center gap-2 fx-label-sm tracking-widest">
        {team.short_name}
        <span aria-hidden className="fx-dot" />
        Court
      </p>

      <div className="grid grid-cols-3 gap-2">
        {/* Left — 2PT */}
        {shotBtn("2", "2PT")}

        {/* Center — Free Throw + 2×3 metrics */}
        <div className="space-y-2">
          <button
            disabled={saving}
            onClick={() => onShot("ft", side)}
            className={`fx-btn h-14 w-full rounded-2xl border text-sm font-black tracking-tight ${
              flashKey === `shot-${side}-ft` ? FLASH : SHOT
            }`}
          >
            FREE THROW
          </button>
          <div className="grid grid-cols-2 gap-2">
            {HUD_METRICS.map((m) => {
              const flashing = flashKey === `metric-${side}-${m.type}`;
              const tone =
                m.tone === "tech"
                  ? "bg-fenrix-crimson/10 text-fenrix-crimson border-fenrix-crimson/30 hover:bg-fenrix-crimson/20"
                  : m.tone === "danger"
                    ? "bg-amber-400/10 text-amber-300 border-amber-400/30 hover:bg-amber-400/20"
                    : "bg-white/5 text-zinc-200 border-[color:var(--fenrix-line)] hover:bg-white/10";
              return (
                <button
                  key={m.type}
                  disabled={saving}
                  onClick={() => onMetric(m.type, side)}
                  className={`fx-btn h-14 rounded-2xl border text-sm font-black ${flashing ? FLASH : tone}`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right — 3PT */}
        {shotBtn("3", "3PT")}
      </div>

      {/* On-court 5 + substitution. Every chip in this rail is w-14/h-14 and
          rounded-xl — the sub control was a rounded-full h-12 circle sitting
          in a row of boxy tiles, which is the mismatch the audit calls out. */}
      <div className="flex items-center gap-2 overflow-x-auto pt-1">
        <button
          onClick={onOpenSub}
          aria-label="Substitution"
          className="fx-btn h-14 w-14 shrink-0 rounded-xl border border-fenrix-volt/40 bg-fenrix-volt/15 text-fenrix-volt hover:bg-fenrix-volt/25"
        >
          <RefreshCw className="h-5 w-5" />
        </button>
        {onCourt.map((p) => (
          <div key={p.id} className="h-14 w-14 shrink-0 grid content-center rounded-xl bg-white/5 border border-[color:var(--fenrix-line)] px-1 text-center">
            <div className="text-sm font-black text-white tabular-nums leading-none">#{p.jersey_number ?? "?"}</div>
            <div className="mt-1 text-[9px] font-bold text-zinc-400 truncate">{p.name.split(" ").slice(-1)[0]}</div>
            <div className={`mt-0.5 text-[9px] font-black ${(personalFouls[p.id] ?? 0) >= 5 ? "text-fenrix-crimson" : "text-zinc-500"}`}>
              {personalFouls[p.id] ?? 0} PF
            </div>
          </div>
        ))}
        {Array.from({ length: emptyCount }).map((_, i) => (
          <button
            key={`empty-${i}`}
            onClick={onOpenSub}
            className="fx-btn h-14 w-14 shrink-0 rounded-xl border border-dashed border-white/20 text-[9px] font-bold uppercase tracking-wider text-zinc-500 hover:border-fenrix-volt/40 hover:text-zinc-300"
          >
            Sub in
          </button>
        ))}
        {ejected.map((p) => (
          <div key={`ej-${p.id}`} className="h-14 w-14 shrink-0 grid content-center rounded-xl bg-fenrix-crimson/15 border border-fenrix-crimson/50 px-1 text-center">
            <Ban className="h-3.5 w-3.5 text-fenrix-crimson mx-auto" />
            <div className="mt-0.5 text-[9px] font-black text-fenrix-crimson tabular-nums leading-none">#{p.jersey_number ?? "?"}</div>
            <div className="text-[9px] font-black uppercase tracking-wider text-fenrix-crimson">Ejected</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Slide-up substitution sheet — pick exactly 5 on-court players. Ejected
 * players are locked out and can never be re-selected.
 */
function SubstitutionSheet({
  teamName,
  roster,
  onCourtIds,
  personalFouls,
  ejectedIds,
  onDone,
  onClose,
}: {
  teamName: string;
  roster: Player[];
  onCourtIds: string[];
  personalFouls: Record<string, number>;
  ejectedIds: Set<string>;
  onDone: (five: string[]) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(onCourtIds.filter((id) => !ejectedIds.has(id)))
  );

  function toggle(id: string) {
    if (ejectedIds.has(id)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const valid = selected.size === 5;

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-end" onClick={onClose}>
      <div
        className="fx-surface-solid w-full rounded-t-2xl max-h-[85vh] flex flex-col animate-in slide-in-from-bottom duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: Bench All / team / Done */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[color:var(--fenrix-line)]">
          <button onClick={() => setSelected(new Set())} className="fx-btn fx-btn-sm fx-btn-ghost">
            Bench All
          </button>
          <span className="text-sm font-bold uppercase tracking-wider text-white truncate">{teamName}</span>
          <button
            onClick={() => valid && onDone([...selected])}
            disabled={!valid}
            className={`fx-btn fx-btn-sm uppercase tracking-wider ${valid ? "fx-btn-volt" : "fx-btn-neutral"}`}
          >
            Done
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 overflow-y-auto">
          {sortBasketballPlayers(roster, onCourtIds).map((p) => {
            const isEjected = ejectedIds.has(p.id);
            const isOn = selected.has(p.id);
            /* Every state uses a 1px border, so toggling a player no longer
               shifts the tile by a pixel (the selected state was `border-2`).
               Bench tiles were `bg-white border-gray-300` with `text-gray-900`
               — a light-mode card shipped inside a dark-only console. */
            const skin = isEjected
              ? "bg-fenrix-crimson/10 border-fenrix-crimson/40 opacity-60 cursor-not-allowed"
              : isOn
                ? "bg-fenrix-volt/15 border-fenrix-volt/50"
                : "bg-white/5 border-[color:var(--fenrix-line)] hover:bg-white/10";
            return (
              <button
                key={p.id}
                onClick={() => toggle(p.id)}
                disabled={isEjected}
                className={`fx-btn relative flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left ${skin}`}
              >
                <div className="flex items-center gap-2">
                  <span className={`text-lg font-black tabular-nums ${isEjected ? "text-fenrix-crimson" : isOn ? "text-fenrix-volt" : "text-white"}`}>
                    #{p.jersey_number ?? "?"}
                  </span>
                  {isOn && !isEjected && <Check className="h-4 w-4 text-fenrix-volt" />}
                  {isEjected && <Ban className="h-4 w-4 text-fenrix-crimson" />}
                </div>
                <div className={`text-xs font-bold truncate max-w-full ${isEjected ? "text-fenrix-crimson" : "text-zinc-100"}`}>
                  {p.name}
                </div>
                <div className={`fx-label-sm ${isEjected ? "text-fenrix-crimson" : isOn ? "text-fenrix-volt/70" : "text-zinc-500"}`}>
                  {isEjected ? "Ejected" : `${personalFouls[p.id] ?? 0} PF`}
                </div>
              </button>
            );
          })}
        </div>

        <div className="px-4 py-3 border-t border-[color:var(--fenrix-line)] text-center">
          <span className={`text-xs font-bold ${valid ? "text-fenrix-volt" : "text-zinc-400"}`}>
            {selected.size}/5 selected{valid ? "" : " — pick exactly 5 to continue"}
          </span>
        </div>
      </div>
    </div>
  );
}