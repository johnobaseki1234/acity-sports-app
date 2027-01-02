import { clockPatch, periodLimit, playingTime } from "@/lib/basketball/playingTime";
import { expectedResult } from "./finish";
import { correctOwnGoals } from "@/lib/match/headerStats";
import { controlBlockReason } from "./controlGate";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { replayQueue, withQueueLock } from "./replay";
import { enqueue, getQueue, dequeue, type QueuedEvent } from "@/lib/scorer/offlineQueue";
import { type Keymap, loadKeymap, reverseKeymap } from "@/lib/scorer/hotkeys";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";
import { resolveMatchCaptain } from "@/lib/match/captaincy";
import { computeShootoutState, type ShootoutKick, type ShootoutSide } from "@/lib/football/shootout";
import { FOOTBALL_SHOOTOUT_PERIOD, FOOTBALL_EXTRA_TIME_PERIODS } from "@/lib/football/matchPhases";
import type { Match, Player, Sport, EventTypeConfig, MatchEvent } from "@/lib/supabase/types";
import { computePeriodScores } from "@/lib/utils/periodScores";
import { currentFootballMinute, footballPeriodLengthMinutes } from "@/lib/utils/matchClock";
import { notifyMatchStarted, notifyMatchEnded, notifyKeyMoment, generateRecapCard, advanceCompetitions as postCompetitionSync } from "@/lib/notifications/client";

const GOAL_EVENT_TYPES = new Set(["goal", "penalty_scored"]);

/** Shootout kick outcomes. `penalty_missed` is a legacy spelling still read by
 *  lib/football/matchPhases.ts, so it's accepted here too. */
const SHOOTOUT_KICK_TYPES = new Set(["penalty_scored", "penalty_miss", "penalty_missed"]);

/** Period-close tokens that invalidate late-arriving score packets. */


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

/** Resolved server-side (this match's own row has no idea it's part of a
 *  two-legged tie — that linkage lives on `tournament_nodes`). Absent for
 *  every match that isn't leg 1 or leg 2 of a `two_legged` bracket node:
 *  league fixtures and single-match knockouts keep deciding "level at full
 *  time" from their own score, unchanged. */
export type TwoLeggedContext =
  | { isFirstLeg: true }
  | {
      isFirstLeg: false;
      leg1HomeTeamId: string;
      leg1AwayTeamId: string;
      leg1HomeScore: number;
      leg1AwayScore: number;
    };

export type ScorerProps = {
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
  twoLeggedContext?: TwoLeggedContext | null;
};

type PendingEvent = {
  eventType: EventTypeConfig;
  teamId: string;
  side: "home" | "away";
  isMissed?: boolean;
  zone?: number;
};

/**
 * Shared scoring engine for the football and basketball scorer consoles
 * (volleyball has its own fully separate console — see VolleyballScorerConsole).
 *
 * Everything cross-cutting lives here, unchanged from the pre-split
 * ScorerConsole.tsx: the offline queue, realtime sync, event commit/undo/void,
 * match control (start/end period), and captaincy resolution. The two
 * per-sport console components (FootballScorerConsole, BasketballScorerConsole)
 * each call this once and render only the fields relevant to their sport —
 * the sport-specific state (e.g. `shotFunnel` for basketball, `pendingShot`
 * for football) is still produced here so the underlying event-submission
 * logic (`logEvent`, `commitControl`, ledger void/restore) stays a single
 * source of truth instead of being duplicated per sport.
 */
export function useScorerEngine({ match: initialMatch, sport, homePlayers, awayPlayers, role = "full", scorerToken, twoLeggedContext = null }: ScorerProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  // Role-based capabilities (3-device split: official / home / away).
  const showControls = role === "full" || role === "official"; // clock, period, undo
  const canScoreHome = role === "full" || role === "home";
  const canScoreAway = role === "full" || role === "away";
  const visibleSides: ("home" | "away")[] =
    role === "home" ? ["home"] : role === "away" ? ["away"] : role === "official" ? [] : ["home", "away"];
  const isRoleScoped = role !== "full";

  const [storedMatch, setMatch] = useState(initialMatch);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const match = useMemo(() => sport.slug === "football" ? correctOwnGoals(storedMatch, events) : storedMatch,
    [storedMatch, events, sport.slug]);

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
    return supabase.from("matches").update(patch).eq("id", match.id).select("id").single();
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

  const [review, setReview] = useState<QueuedEvent | null>(null);
  const refreshQueue = useCallback(async () => {
    const pending = await getQueue(match.id);
    setQueueSize(pending.length);
    setReview(pending[0] ?? null);
    if (pending.length) {
      setEvents(prev => {
        const ids = new Set(prev.flatMap(e => [e.id, (e.details as Record<string, unknown> | null)?.client_event_id]));
        const ghosts = pending.filter(e => !ids.has(e.tempId)).map(e => ({
          ...e.payload, id: e.tempId, created_at: e.createdAt, created_by: "",
        } as MatchEvent));
        return ghosts.length ? [...ghosts, ...prev] : prev;
      });
    }
  }, [match.id]);

  const flushQueue = useCallback(async (retryId?: number, freshId?: string) => {
    let confirmed = false;
    let replayed = false;
    setIsFlushing(true);
    try {
      if (isOnline) await replayQueue(supabase, match.id, insertMatchEvent, (ev, row) => {
        if (ev.tempId === freshId) confirmed = true;
        else replayed = true;
        setEvents(prev => [row, ...prev.filter(e => e.id !== ev.tempId && e.id !== row.id)]);
      }, retryId);
      if (replayed) {
        const { data } = await supabase.from("matches").select("home_score,away_score,home_shootout_score,away_shootout_score").eq("id", match.id).single();
        if (data) setMatch(prev => ({ ...prev, ...data }));
      }
    } catch {
      raiseSyncAlert("Sync paused. Check the event log and period before retrying. Pending events are kept.");
    } finally {
      setIsFlushing(false);
      await refreshQueue().catch(() => raiseSyncAlert("Cannot read local events. Check browser storage."));
    }
    return confirmed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id, isOnline, scorerToken, supabase, refreshQueue, raiseSyncAlert]);

  useEffect(() => {
    void flushQueue();
    const sync = () => { if (document.visibilityState === "visible") void flushQueue(); };
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [flushQueue]);

  async function resolveQueued(remove: boolean) {
    if (!review?.id || isFlushing) return;
    if (remove) {
      if (!confirm("Remove this local entry only? Verify the official record first. This cannot be undone.")) return;
      try { await withQueueLock(match.id, () => dequeue(review.id!)); }
      catch { raiseSyncAlert("Unable to update local storage."); return; }
      window.location.reload();
    } else {
      if (review.attempted && !confirm("Check the match log first. Retry only if this event is missing.")) return;
      await flushQueue(review.id);
    }
  }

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
  const [pendingSave, setPendingSave] = useState<{ side: "home" | "away"; pairId: string } | null>(null);

  // Editable before tipoff. Once live, replay the opening five and swaps.
  const [startingFive, setStartingFive] = useState<{ home: string[]; away: string[] }>({ home: [], away: [] });
  // Declared early — captaincyFor() (below) reads this on every render, so it
  // must exist before that block runs, not just before it's defined.
  const isBasketball = sport.slug === "basketball";
  const rotation = useMemo(() => isBasketball ? playingTime(match, events, Date.now()) : null,
    [isBasketball, match, events]);
  const onCourt = rotation?.court ?? startingFive;
  const openingReady = onCourt.home.length === 5 && onCourt.away.length === 5;
  const clockAtTap = () => isBasketball ? playingTime(match, events, Date.now())?.clock : undefined;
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sportPeriodsCount = (sport?.periods as any)?.count ?? 4;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sportPeriodsName = (sport?.periods as any)?.name ?? "period";
  const sportEventTypes = (sport?.event_types as EventTypeConfig[]) ?? [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
      .then(({ data, error }) => {
        if (error || !data) return;
        const rows = data as MatchEvent[];
        setEvents(prev => {
          const ids = new Set(rows.flatMap(e => [e.id, (e.details as Record<string, unknown> | null)?.client_event_id]));
          return [...prev.filter(e => e.match_id === match.id && !ids.has(e.id)), ...rows];
        });
      });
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

  async function logSystemEvent(eventType: string, period = match.current_period || 1, details?: Record<string, unknown>) {
    const { data, error } = await insertMatchEvent({
      match_id: match.id,
      event_type: eventType,
      team_id: match.home_team_id,
      period, details,
    });
    if (isBasketball) {
      if (error || !data) {
        raiseSyncAlert("Quarter marker not confirmed. Refresh and check minutes before continuing.");
        return;
      }
      setEvents(prev => [data as MatchEvent, ...prev.filter(e => e.id !== data.id)]);
    }
  }

  async function toggleClock() {
    const clock = clockAtTap();
    if (!showControls || saving || !clock || match.status !== "live") return;
    setSaving(true);
    try {
      await commitControl(clockPatch(clock, !match.clock_running, Date.now()));
    } finally {
      setSaving(false);
    }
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
    const reason = await controlBlockReason(match.id, isOnline);
    if (reason) { raiseSyncAlert(reason); return false; }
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
    if (isBasketball && !openingReady) return;
    const tip = Date.now();
    setSaving(true);
    const ok = await commitControl({
      status: "live",
      current_period: 1,
      started_at: new Date(tip).toISOString(),
      // Anchors the continuous live clock overlay — this was never set, so
      // the Go/Start action had no ticking clock to drive (the "Go" bug).
      period_start_time: new Date(tip).toISOString(),
      clock_running: true,
    });
    if (!ok) { setSaving(false); return; }
    await logSystemEvent(getPeriodStartEventType(), 1, isBasketball ? {
      home_five: onCourt.home, away_five: onCourt.away, tip_ms: tip, limit_ms: periodLimit(sport, 1),
    } : undefined);
    notifyMatchStarted(notifyTarget);
    setSaving(false);
  }

  /**
   * Sets how long one regulation period runs for THIS match. Merged into the
   * existing `details` JSONB so the live clock and every auto-stamped minute
   * count in the right units (30-minute halves, 40-minute schools games, …).
   */
  async function setPeriodLength(minutes: number) {
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    setSaving(true);
    await commitControl({ period_length_minutes: minutes });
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

    const stop = clockAtTap();
    const isTied = match.home_score === match.away_score;
    const isLastScheduledPeriod = (match.current_period ?? 0) >= sportPeriodsCount;
    const canEndMatch =
      isLastScheduledPeriod &&
      (sport.slug === "football" || (sport.slug === "basketball" && !isTied));

    if (canEndMatch) {
      if (!confirm("End the match? This will finalize the score.")) return;
      if (stop && match.clock_running) {
        setSaving(true);
        const saved = await commitControl(clockPatch(stop, false, Date.now()));
        setSaving(false);
        if (!saved) return;
      }
      await finishGame();
      return;
    }
    setSaving(true);
    const ok = await commitControl({
      ...(stop ? clockPatch(stop, false, Date.now()) : {}),
      status: "halftime",
      clock_running: false,
    });
    if (!ok) { setSaving(false); return; }
    await logSystemEvent(getPeriodEndEventType(), match.current_period, stop ? { played_ms: stop.elapsed } : undefined);
    if (isBasketball) {
      notifyKeyMoment(notifyTarget, { eventType: "quarter_end", quarterNumber: match.current_period });
    }
    setSaving(false);
  }

  async function startNextPeriod() {
    const tip = Date.now();
    const period = (match.current_period ?? 1) + 1;
    setSaving(true);
    const ok = await commitControl({
      status: "live",
      current_period: period,
      period_start_time: new Date(tip).toISOString(),
      clock_running: true,
    });
    if (!ok) { setSaving(false); return; }
    await logSystemEvent(getPeriodStartEventType(), isBasketball ? period : undefined, isBasketball ? {
      tip_ms: tip, limit_ms: periodLimit(sport, period), previous_ms: rotation?.clock.elapsed,
    } : undefined);
    setSaving(false);
  }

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
  function creditSaveToDefendingGk(shootingSide: "home" | "away", pairId: string) {
    const et = sportEventTypes.find((e) => e.type === "save");
    if (!et) return;
    const defSide = shootingSide === "home" ? "away" : "home";
    const teamId = defSide === "home" ? match.home_team_id : match.away_team_id;
    const gkId = gkByTeam[teamId];
    const roster = defSide === "home" ? homePlayers : awayPlayers;
    const gk = gkId ? roster.find((p) => p.id === gkId) : undefined;
    if (gk) {
      logEvent(et, teamId, gk, null, undefined, { shot_pair_id: pairId });
    } else {
      setPendingSave({ side: defSide, pairId });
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
    if (nextFive.length !== 5 || nextFive.some(id => ejectedIds.has(id))) return;
    if (match.status === "scheduled") {
      setStartingFive(o => ({ ...o, [side]: nextFive }));
      setSubSide(null);
      return;
    }
    const played = clockAtTap()?.elapsed;
    const prev = onCourt[side];
    const cameOff = prev.filter((id) => !nextFive.includes(id));
    const cameOn = nextFive.filter((id) => !prev.includes(id));
    if (!rotation) setStartingFive((o) => ({ ...o, [side]: nextFive }));
    setSubSide(null);
    const et = sportEventTypes.find((e) => e.type === "substitution") ?? { type: "substitution", affects_score: false };
    const teamId = side === "home" ? match.home_team_id : match.away_team_id;
    const roster = side === "home" ? homePlayers : awayPlayers;
    for (let i = 0; i < cameOn.length; i++) {
      const inP = roster.find((p) => p.id === cameOn[i]);
      const outP = cameOff[i] ? roster.find((p) => p.id === cameOff[i]) : undefined;
      if (inP) {
        await logEvent(et, teamId, inP, null, undefined, {
          ...(outP ? { player_out_id: outP.id, player_out_name: outP.name } : {}),
          ...(played != null ? { played_ms: played } : {}),
        });
      }
    }
  }

  async function logEvent(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    eventType: any,
    teamId: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    player: any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    assistPlayer: any = null,
    zone?: number,
    extraDetails?: Record<string, unknown>
  ) {
    setSaving(true);

    const period = match.current_period || 1;
    // A shootout kick never moves the match score — the DB trigger excludes
    // period >= 5 for football, so bumping it optimistically here would show a
    // wrong scoreline until realtime corrected it back a moment later.
    const isShootoutKick = sport.slug === "football" && period >= FOOTBALL_SHOOTOUT_PERIOD;
    const affectsScore = Boolean(eventType.affects_score && eventType.score_value) && !isShootoutKick;
    const isHome = teamId === match.home_team_id;
    // Own goals are logged against the scoring player's own team (correct for
    // box-score attribution) but the point goes to the opponent on the board.
    const creditsHome = eventType.type === "own_goal" ? !isHome : isHome;

    const detailParts: Record<string, unknown> = {
      ...(isBasketball && eventType.type === "technical_foul" && rotation ? { played_ms: clockAtTap()?.elapsed } : {}),
      ...(eventType.type.startsWith("missed_") ? { missed: true } : {}),
      ...(zone !== undefined ? { zone } : {}),
      ...(extraDetails ?? {}),
    };
    const details: Record<string, unknown> | null =
      Object.keys(detailParts).length > 0 ? detailParts : null;

    // ── Optimistic apply ────────────────────────────────────────────────
    const tempId = `optimistic-${crypto.randomUUID()}`;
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
        periodLengthMinutes: footballPeriodLengthMinutes(match),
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

    const queued: QueuedEvent = {
      tempId, matchId: match.id, createdAt: optimistic.created_at,
      scoreEffect: affectsScore ? { isHome: creditsHome, value: eventType.score_value } : null,
      payload: {
        match_id: match.id, event_type: eventType.type, team_id: teamId,
        player_id: player?.id ?? null, assist_player_id: assistPlayer?.id ?? null,
        period, match_minute: optimistic.match_minute ?? null, details,
      },
    };
    // Commit locally before attempting a network write, including when the
    // browser still reports online during a connectivity interruption.
    try {
      await enqueue(queued);
    } catch {
      rollback("Local save failed. Check browser storage before entering this event again.");
      return;
    }
    if (!await flushQueue(undefined, tempId)) {
      setSaving(false);
      return;
    }
    if (
      sport.slug === "football" &&
      GOAL_EVENT_TYPES.has(eventType.type) &&
      period < FOOTBALL_SHOOTOUT_PERIOD
    ) {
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
    if (review || isFlushing) {
      raiseSyncAlert("Review pending events before undoing a saved event.");
      return;
    }
    if (!confirm("Void the most recent event?")) return;
    setSaving(true);

    if (!isOnline) {
      const newest = reconcileMatchEvents(events, "desc").find((e) => !e.voided_at && !(isBasketball && e.event_type.startsWith("quarter_")));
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

    let undoQuery = supabase
      .from("match_events")
      .select("id")
      .eq("match_id", match.id)
      .is("voided_at", null);
    if (isBasketball) undoQuery = undoQuery.not("event_type", "in", "(quarter_start,quarter_end,match_end)");
    const { data: latest, error: findErr } = await undoQuery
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
    if (sport.slug === "football") {
      const period = match.current_period || 1;
      if (period >= FOOTBALL_SHOOTOUT_PERIOD) return "Penalties";
      if (period > 2) return `Extra time ${period - 2}`;
      return period === 1 ? "1st Half" : "2nd Half";
    }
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
  // its own. Own goals are chosen from that same goal flow: the scorer selects
  // the responsible player and the ledger flip credits the opponent.
  const scoreEventTypes = sportEventTypes.filter(
    (e) => e.affects_score && !(sport.slug === "football" && (e.type === "goal" || e.type === "own_goal"))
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

  // ── Extra time & penalty shootout (football, phase-bw) ──────
  // Uses the period convention already defined in lib/football/matchPhases.ts
  // and already read by FootballMatchHero / FootballMatchSummary:
  //   periods 1-2 regulation · 3-4 extra time · 5+ shootout,
  //   a kick being a penalty_scored / penalty_miss event in period >= 5.
  // Nothing could produce those periods before this — the console ended every
  // football match at period 2 — so this is the writer for a reader that was
  // built and waiting. Everything is derived from the ledger, so voiding a
  // mis-tapped kick rewinds the score, the turn order and sudden death at once.
  const inShootoutPeriod = (match.current_period ?? 1) >= FOOTBALL_SHOOTOUT_PERIOD;

  const shootoutKicks: ShootoutKick[] = useMemo(() => {
    return reconcileMatchEvents(events, "asc")
      .filter(
        (ev) =>
          !ev.voided_at &&
          (ev.period ?? 1) >= FOOTBALL_SHOOTOUT_PERIOD &&
          SHOOTOUT_KICK_TYPES.has(ev.event_type)
      )
      .map((ev) => ({
        side: (ev.team_id === match.home_team_id ? "home" : "away") as ShootoutSide,
        scored: ev.event_type === "penalty_scored",
      }));
  }, [events, match.home_team_id]);

  const shootoutState = useMemo(() => computeShootoutState(shootoutKicks), [shootoutKicks]);

  const isShootoutActive =
    sport.slug === "football" && inShootoutPeriod && match.status !== "finished";

  /** Leg 1 of a two-legged tie is never decided on the night — a level (or
   *  even a losing) scoreline just carries into leg 2 on aggregate, so ET/
   *  penalties are never offered there regardless of the score. Leg 2 checks
   *  the AGGREGATE across both legs, not its own scoreline alone: a leg 2
   *  that's 1-2 on the night can still be level overall if leg 1 swung the
   *  other way — this mirrors the aggregate math the phase-bw bracket
   *  trigger already uses to decide a winner. */
  const { effectiveHomeScore, effectiveAwayScore } = useMemo(() => {
    if (!twoLeggedContext || twoLeggedContext.isFirstLeg) {
      return { effectiveHomeScore: match.home_score, effectiveAwayScore: match.away_score };
    }
    const leg1HomeIsThisHome = twoLeggedContext.leg1HomeTeamId === match.home_team_id;
    const leg1ScoreForThisHome = leg1HomeIsThisHome
      ? twoLeggedContext.leg1HomeScore
      : twoLeggedContext.leg1AwayScore;
    const leg1ScoreForThisAway = leg1HomeIsThisHome
      ? twoLeggedContext.leg1AwayScore
      : twoLeggedContext.leg1HomeScore;
    return {
      effectiveHomeScore: leg1ScoreForThisHome + (match.home_score ?? 0),
      effectiveAwayScore: leg1ScoreForThisAway + (match.away_score ?? 0),
    };
  }, [twoLeggedContext, match.home_team_id, match.home_score, match.away_score]);

  const isFirstLegOfTwoLeggedTie = twoLeggedContext?.isFirstLeg === true;

  /** Extra time and penalties are only offered once regulation is done and the
   *  sides are level — a cup tie needs a decider, a league draw doesn't. */
  const isFootballLevelAtEnd =
    sport.slug === "football" &&
    !isFirstLegOfTwoLeggedTie &&
    match.status !== "finished" &&
    effectiveHomeScore === effectiveAwayScore &&
    (match.current_period ?? 0) >= sportPeriodsCount;

  const canStartExtraTime =
    isFootballLevelAtEnd && (match.current_period ?? 0) < FOOTBALL_EXTRA_TIME_PERIODS[0];
  const canStartShootout = isFootballLevelAtEnd && !inShootoutPeriod;

  async function startExtraTime() {
    if (!confirm("Play extra time? Two further periods will be added.")) return;
    setSaving(true);
    const ok = await commitControl({
      status: "live",
      current_period: FOOTBALL_EXTRA_TIME_PERIODS[0],
      period_start_time: new Date().toISOString(),
      clock_running: true,
    });
    if (!ok) { setSaving(false); return; }
    await logSystemEvent("half_start");
    setSaving(false);
  }

  async function startShootout() {
    if (!confirm("Take this tie to a penalty shootout? The match score stays as it is.")) return;
    setSaving(true);
    // Moving to the shootout period is what makes it a shootout — the whole
    // display layer keys off `period >= 5`. The match stays live (it isn't
    // decided yet) with the clock stopped.
    const ok = await commitControl({
      status: "live",
      current_period: FOOTBALL_SHOOTOUT_PERIOD,
      clock_running: false,
    });
    if (!ok) { setSaving(false); return; }
    setSaving(false);
  }

  async function logShootoutKick(side: ShootoutSide, scored: boolean, player: Player | null) {
    const et = sportEventTypes.find((x) => x.type === (scored ? "penalty_scored" : "penalty_miss"));
    if (!et) {
      raiseSyncAlert("Penalty event types aren't configured for football.");
      return;
    }
    const teamId = side === "home" ? match.home_team_id : match.away_team_id;
    await logEvent(et, teamId, player);
  }

  /** Finalises a decided shootout. The match score is untouched — the winner
   *  is carried by the shootout tally, which the bracket trigger reads. */
  async function endMatchAfterShootout() {
    if (!shootoutState.isComplete) return;
    const winnerName =
      shootoutState.winner === "home" ? match.home_team?.name : match.away_team?.name;
    if (!confirm(
      `End the match? ${winnerName} win ${shootoutState.homeScore}-${shootoutState.awayScore} on penalties.`
    )) return;
    await finishGame();
  }

  const finishing = useRef(false);
  async function finishGame() {
    if (finishing.current || saving) return;
    if (match !== storedMatch) {
      raiseSyncAlert("Own goal credited to the wrong team in the saved score. Verify the official result before finishing.");
      return;
    }
    finishing.current = true;
    setSaving(true);
    try {
      const reason = await controlBlockReason(match.id, isOnline);
      if (reason) { raiseSyncAlert(reason); return; }
      const response = await fetch("/api/matches/finish", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...notifyTarget, expected: expectedResult(match) }),
      });
      const result = await response.json();
      if (!response.ok || result.finished !== true) {
        raiseSyncAlert("Finish not confirmed. Refresh and verify the match, score and permissions.");
        return;
      }
      setMatch(prev => ({ ...prev, status: "finished", clock_running: false }));
      if (result.pending?.length) {
        window.alert("Result saved. Ask an admin to check: " + result.pending.join(", ") + ".");
      }
      router.push(isRoleScoped ? `/match/${match.id}` : "/admin");
    } catch {
      raiseSyncAlert("No confirmation received. Refresh and check the match before trying again.");
    } finally {
      setSaving(false);
      finishing.current = false;
    }
  }

  // Seed each team's on-court 5 once — from the submitted lineup if present,
  // else the first five by jersey. Only for basketball.
  useEffect(() => {
    if (!isBasketball) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("match_lineups")
        .select("team_id, player_id, submitted_at")
        .eq("is_starter", true)
        .eq("match_id", match.id)
        .not("submitted_at", "is", null);
      if (cancelled) return;
      const byTeam: Record<string, string[]> = {};
      for (const row of (data ?? []) as { team_id: string; player_id: string }[]) {
        (byTeam[row.team_id] ??= []).push(row.player_id);
      }
      setStartingFive((prev) => {
        const next = { ...prev };
        for (const side of ["home", "away"] as const) {
          if (next[side].length > 0) continue;
          const teamId = side === "home" ? match.home_team_id : match.away_team_id;
          const roster = (side === "home" ? homePlayers : awayPlayers).filter(p => p.is_active !== false);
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
    setStartingFive((o) => ({
      home: o.home.filter((id) => !ejectedIds.has(id)),
      away: o.away.filter((id) => !ejectedIds.has(id)),
    }));
    if (ejectionTimer.current) clearTimeout(ejectionTimer.current);
    ejectionTimer.current = setTimeout(() => setEjectionAlert(null), 6000);
  }, [ejectedIds, isBasketball, homePlayers, awayPlayers]);

  // ── Desktop hotkeys (basketball only) ────────────────────────────────
  // kbRef always holds the latest closure; a single listener (mounted once)
  // delegates to it, so we avoid re-subscribing on every render.
  kbRef.current = (e: KeyboardEvent) => {
    if (!isBasketball || !isLive || document.querySelector("dialog[open]")) return;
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

  return {
    // Environment / routing
    router, isRoleScoped, role, scorerToken,
    // Role capabilities
    showControls, canScoreHome, canScoreAway, visibleSides,
    // Core match + sport state
    match, sport, homePlayers, awayPlayers,
    isBasketball, isVolleyball, isLive, isBasketballTiedAtEnd,
    sportPeriodsCount, sportPeriodsName, sportEventTypes,
    // Alerts / connectivity
    syncAlert, setSyncAlert, ejectionAlert, setEjectionAlert, isOnline, queueSize, isFlushing, review, resolveQueued,
    // Saving / generic pickers
    saving, pending, setPending, pendingAssist, setPendingAssist, pendingSubOut, setPendingSubOut,
    editingEvent, setEditingEvent, reattributing, setReattributing,
    // Hotkeys (basketball only, harmless to expose to football)
    keymap, setKeymap, showKeyboard, setShowKeyboard, pendingShotSide, setPendingShotSide,
    // Scoreboard derived values
    periodScores, currentPeriodScore, periodLabel, nextPeriodLabel,
    // Control actions
    startMatch, endPeriod, startNextPeriod, undoLast,
    setPeriodLength, periodLengthMinutes: footballPeriodLengthMinutes(match),
    // Event grids
    scoreEventTypes, microEventTypes, otherEventTypes, orderedEvents,
    handleEventButton, logEvent,
    // Football-specific
    pendingShot, setPendingShot, shotWasSaved, setShotWasSaved, pendingSave, setPendingSave,
    creditSaveToDefendingGk,
    // Extra time + penalty shootout (football)
    shootoutState, isShootoutActive, canStartShootout, canStartExtraTime,
    startExtraTime, startShootout, logShootoutKick, endMatchAfterShootout,
    isFirstLegOfTwoLeggedTie,
    // Basketball-specific
    onCourt, personalFouls, ejectedIds, flashKey, subSide, setSubSide,
    shotFunnel, setShotFunnel, zoneAwaiting, setZoneAwaiting, resolveZone, resolveShotOutcome, startShot, startMetric,
    adjustTimeout, commitSub, toggleClock, openingReady,
    // Ledger edit actions
    voidEvent, restoreEvent, reattributeEvent,
    // Captaincy + substitution eligibility
    homeCaptaincy, awayCaptaincy, nominationSide, captaincyDismissed, setCaptaincyDismissed, nominateCaptain,
    offFieldIds, sentOffIds,
    // Offline queue write helpers (rarely needed directly, but kept available)
    gkByTeam,
  };
}
