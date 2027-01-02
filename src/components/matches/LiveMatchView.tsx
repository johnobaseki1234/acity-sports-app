"use client";

import { buildRecapCardUrl, publicRecapUrl } from "@/lib/cloudinary/recapCard";
import { useState, useEffect, useMemo, useRef, memo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Clock } from "lucide-react";
import { BackButton } from "@/components/ui/BackButton";
import { createClient } from "@/lib/supabase/client";
import type { Match, MatchEvent, MatchLineup, MatchPhoto, Player, Sport } from "@/lib/supabase/types";
import { computePeriodScores } from "@/lib/utils/periodScores";
import { correctOwnGoals } from "@/lib/match/headerStats";
import { EventIcon } from "@/components/ui/EventIcon";
import { PlayerDrawer } from "@/components/matches/PlayerDrawer";
import { BoxScore } from "@/components/matches/BoxScore";
import { MatchCenter } from "@/components/matches/MatchCenter";
import { BasketballMatchSummary } from "@/components/matches/BasketballMatchSummary";
import { FootballMatchSummary } from "@/components/matches/FootballMatchSummary";
import { MatchHeader } from "@/components/matches/MatchHeader";
import type { MatchTab, TeamRecord } from "@/components/matches/MatchHeader";
import { openingLineups } from "@/lib/match/openingLineups";
import { MatchLineups } from "@/components/matches/MatchLineups";
import { MatchPhotoGallery } from "@/components/matches/MatchPhotoGallery";
import { RecapShareButton } from "@/components/matches/RecapShareButton";
import { scoreValueFor } from "@/lib/utils/singleGameStats";
import { formatMatchTime } from "@/lib/utils/match";
import { humanizeEventType } from "@/lib/utils/humanizeEventType";
import { buildPlayByPlay, formatPlayByPlayLine } from "@/lib/match/playByPlay";
import { foulDescription } from "@/lib/match/teamFouls";
import { missingForTab, readMatch, type MissingMatchData } from "@/lib/match/readMatch";
import { MatchRetry } from "./MatchRetry";

type Props = {
  missing?: MissingMatchData[];
  match: Match;
  initialEvents: MatchEvent[];
  sport: Sport;
  roster?: Player[];
  lineups?: MatchLineup[];
  standings?: Record<string, TeamRecord> | null;
  /** Knockout round label ("Semi-Final", "Final") when this fixture is a
   *  bracket tie — football cups are single matches, never a series. */
  knockoutRound?: string | null;
  /** Admin-uploaded post-match photos (audit Fix 20). Section is omitted
   *  entirely when empty. */
  photos?: MatchPhoto[];
};

/** Tab identity is owned by MatchHeader, which renders the rail. */
type Tab = MatchTab;

const VALID_TABS: Tab[] = ["center", "box", "feed", "lineups"];

export function LiveMatchView({ match: initialMatch, initialEvents, sport, roster = [], lineups: initialLineups = [], standings = null, knockoutRound = null, photos = [], missing = [] }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [storedMatch, setMatch] = useState(initialMatch);
  const [events, setEvents] = useState<MatchEvent[]>(initialEvents);
  const eventsUnavailable = missing.includes("events");
  const match = useMemo(() => sport.slug === "football" && !eventsUnavailable ? correctOwnGoals(storedMatch, events) : storedMatch,
    [storedMatch, events, sport.slug, eventsUnavailable]);
  const [submitted, setLineups] = useState<MatchLineup[]>(initialLineups);
  const lineups = useMemo(() => openingLineups(match, sport.slug, submitted, events, roster),
    [match, sport.slug, submitted, events, roster]);
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);

  // Kept current every render (not just at subscribe-time) so the realtime
  // handlers below can hydrate a new event's player/team from data already in
  // memory instead of re-querying Supabase — with a live derby drawing
  // hundreds of concurrent viewers, one goal used to mean one enrichment
  // query PER VIEWER (audit M5). The roster + home/away team objects are
  // already loaded client-side; they don't need a round trip to re-join.
  const hydrationRef = useRef({ roster, homeTeam: match.home_team, awayTeam: match.away_team });
  hydrationRef.current = { roster, homeTeam: match.home_team, awayTeam: match.away_team };

  function hydrateEvent(raw: MatchEvent): MatchEvent {
    const { roster, homeTeam, awayTeam } = hydrationRef.current;
    const player = raw.player_id ? roster.find((p) => p.id === raw.player_id) : undefined;
    const team = raw.team_id === homeTeam?.id ? homeTeam : raw.team_id === awayTeam?.id ? awayTeam : undefined;
    return { ...raw, player: player ?? raw.player, team: team ?? raw.team };
  }

  const urlTab = searchParams.get("tab");
  const [tab, setTabState] = useState<Tab>(
    VALID_TABS.includes(urlTab as Tab) ? (urlTab as Tab) : "center"
  );

  function setTab(next: Tab) {
    setTabState(next);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`/match/${match.id}?${params.toString()}`, { scroll: false });
  }

  const isLive = match.status === "live" || match.status === "halftime";

  const lineupRefetch = useRef<ReturnType<typeof setTimeout> | null>(null);
  // "connected" | "reconnecting" | "offline" — surfaced to fans so a dropped
  // socket on a flaky mobile connection reads as "reconnecting", not a frozen
  // scoreboard. Realtime does not backfill missed events, so every successful
  // reconnect triggers a full resync rather than trusting the gap is empty.
  const [connectionState, setConnectionState] = useState<"connected" | "reconnecting" | "offline">("connected");
  const [stale, setStale] = useState(false);
  const retrySync = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempt = 0;
    let revision = 0;

    async function resync() {
      const request = ++revision;
      const [{ data: freshMatch }, { data: freshEvents }, { data: freshLineups }] = await Promise.all([
        readMatch(supabase.from("matches").select("*").eq("id", match.id).single()),
        readMatch(supabase
          .from("match_events")
          .select("*, player:players!match_events_player_id_fkey(*), team:teams(*)")
          .eq("match_id", match.id)
          .order("created_at", { ascending: false })),
        readMatch(supabase
          .from("match_lineups")
          .select("*, player:players(*)")
          .eq("match_id", match.id)
          .not("submitted_at", "is", null)),
      ]);
      if (cancelled || request !== revision) return;
      setStale(!freshMatch || !freshEvents || !freshLineups);
      if (freshMatch) setMatch((prev) => ({ ...prev, ...freshMatch }));
      if (freshEvents) setEvents(freshEvents as MatchEvent[]);
      if (freshLineups) setLineups(freshLineups as MatchLineup[]);
    }
    retrySync.current = resync;

    function scheduleReconnect() {
      if (reconnectTimer || cancelled) return;
      reconnectAttempt += 1;
      // 1s, 2s, 4s, 8s, ... capped at 30s — avoids hammering Supabase while a
      // phone's signal is genuinely gone, but recovers fast once it's back.
      const delay = Math.min(30000, 1000 * 2 ** (reconnectAttempt - 1));
      setConnectionState(reconnectAttempt >= 3 ? "offline" : "reconnecting");
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (cancelled) return;
        if (channel) supabase.removeChannel(channel);
        subscribe();
      }, delay);
    }

    function subscribe() {
      channel = supabase
        .channel(`match-view-${match.id}`)
        .on("postgres_changes", {
          event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${match.id}`,
        }, (payload) => setMatch((prev) => ({ ...prev, ...payload.new })))
        .on("postgres_changes", {
          event: "INSERT", schema: "public", table: "match_events", filter: `match_id=eq.${match.id}`,
        }, (payload) => {
          const hydrated = hydrateEvent(payload.new as MatchEvent);
          setEvents((prev) =>
            prev.some((e) => e.id === hydrated.id) ? prev : [hydrated, ...prev]
          );
        })
        // Void / re-attribution edits arrive as UPDATEs — patch the row in place
        // so the timeline and derived box scores stay in sync with the ledger.
        .on("postgres_changes", {
          event: "UPDATE", schema: "public", table: "match_events", filter: `match_id=eq.${match.id}`,
        }, (payload) => {
          const hydrated = hydrateEvent(payload.new as MatchEvent);
          setEvents((prev) => prev.map((e) => (e.id === hydrated.id ? hydrated : e)));
        })
        .on("postgres_changes", {
          event: "DELETE", schema: "public", table: "match_events",
        }, (payload) => {
          setEvents((prev) => prev.filter((e) => e.id !== payload.old.id));
        })
        // Lineup submissions are replace-all writes (delete + insert burst), so a
        // debounced refetch of the submitted set is simpler and safer than
        // patching rows one by one.
        .on("postgres_changes", {
          event: "*", schema: "public", table: "match_lineups", filter: `match_id=eq.${match.id}`,
        }, () => {
          if (lineupRefetch.current) clearTimeout(lineupRefetch.current);
          lineupRefetch.current = setTimeout(async () => {
            const { data } = await readMatch(supabase
              .from("match_lineups")
              .select("*, player:players(*)")
              .eq("match_id", match.id)
              .not("submitted_at", "is", null));
            if (cancelled) return;
            if (data) setLineups(data as MatchLineup[]);
            else setStale(true);
          }, 400);
        })
        .subscribe((status) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") {
            const wasDown = reconnectAttempt > 0;
            reconnectAttempt = 0;
            setConnectionState("connected");
            if (wasDown) resync();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            scheduleReconnect();
          }
        });
    }

    subscribe();

    // A backgrounded tab's socket can die silently — force a resync the
    // moment a fan comes back rather than trusting a stale scoreboard.
    function handleVisibility() {
      if (document.visibilityState === "visible") resync();
    }
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", resync);

    return () => {
      cancelled = true;
      if (lineupRefetch.current) clearTimeout(lineupRefetch.current);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", resync);
      if (channel) supabase.removeChannel(channel);
    };
  }, [match.id]);

  const periodLabel = () => {
    if (!sport) return "";
    if (sport.slug === "football") {
      if (match.status === "halftime") return "Half-time";
      // Periods beyond regulation are extra time — say so explicitly rather
      // than mislabelling ET as "2nd Half".
      const regulation = sport.periods?.count ?? 2;
      if (match.current_period > regulation) {
        const et = match.current_period - regulation;
        return et === 1 ? "Extra Time" : `Extra Time ${et}`;
      }
      return match.current_period === 1 ? "1st Half" : "2nd Half";
    }
    if (sport.slug === "basketball") {
      const ended = match.status === "halftime";
      if (match.current_period <= sport.periods.count) {
        if (ended && match.current_period === sport.periods.count && match.home_score === match.away_score) {
          return "Regulation Tied (Break)";
        }
        return ended ? `End of Q${match.current_period}` : `Quarter ${match.current_period}`;
      }
      const ot = match.current_period - sport.periods.count;
      if (ended && match.home_score === match.away_score) {
        return `${ot === 1 ? "OT" : `OT${ot}`} Tied (Break)`;
      }
      return ended ? `End of ${ot === 1 ? "OT" : `OT${ot}`}` : (ot === 1 ? "Overtime" : `OT${ot}`);
    }
    return `Set ${match.current_period}`;
  };

  const periodScores =
    !eventsUnavailable && (sport?.slug === "basketball" || sport?.slug === "volleyball") && events.length > 0
      ? computePeriodScores({
          events,
          scoringRules: sport.scoring_rules,
          homeTeamId: match.home_team_id,
          awayTeamId: match.away_team_id,
          periodCount: sport.periods.count,
          sportSlug: sport.slug,
        })
      : [];

  const currentPeriodScore = periodScores.find((p) => p.period === match.current_period);

  // Memoized so the 1-second LiveClock tick (and other unrelated re-renders)
  // don't rebuild the whole feed or re-render every row.
  const playByPlay = useMemo(
    () => buildPlayByPlay(events, sport, match),
    [events, sport, match]
  );

  const homeRoster = roster.filter((p) => p.team_id === match.home_team_id);
  const awayRoster = roster.filter((p) => p.team_id === match.away_team_id);
  const selectedTeam =
    selectedPlayer?.team_id === match.home_team_id ? match.home_team
    : selectedPlayer?.team_id === match.away_team_id ? match.away_team
    : undefined;

  return (
    <div className="space-y-4">
      {/* Back — pops the navigation stack to the exact previous screen */}
      <div className="flex items-center justify-between">
        <BackButton
          fallbackHref="/"
          label="Back"
          className="fx-tap inline-flex items-center gap-1 rounded-lg px-2 py-1 -mx-2 text-sm font-bold text-zinc-400 hover:text-fenrix-volt"
        />
        {match.status === "finished" && (
          <RecapShareButton recapUrl={match.recap_card_url ? publicRecapUrl(match.recap_card_url, match.id) : buildRecapCardUrl(match.id)} />
        )}
      </div>

      {/* Live socket dropped — say so rather than let the scoreboard go
          silently stale, which is the worst failure mode for a live product. */}
      {isLive && connectionState !== "connected" && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-400"
        >
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
          {connectionState === "offline"
            ? "Connection lost — retrying… scores may be behind"
            : "Reconnecting…"}
        </div>
      )}

      {/* ESPN-style fixed score strip + segmented tabs.
          Presentation lives in MatchHeader; this file owns data only. */}
      <MatchHeader
        match={match}
        sport={sport}
        isLive={isLive}
        periodLabel={periodLabel()}
        currentPeriodScore={currentPeriodScore}
        standings={standings}
        knockoutRound={knockoutRound}
        tab={tab}
        onTabChange={setTab}
        events={eventsUnavailable ? [] : events}
        eventsUnavailable={eventsUnavailable}
        roster={roster}
      />

      {missing.length > 0 ? (
        <MatchRetry message={`Could not load match data (${missing.join(", ")}).`} />
      ) : stale && (
        <MatchRetry message="Some match data may be out of date." retry={() => retrySync.current()} />
      )}
      {!missingForTab(tab, missing) && tab === "center" && (
        <>
          <MatchCenter
            homeTeam={match.home_team}
            awayTeam={match.away_team}
            homeRoster={homeRoster}
            awayRoster={awayRoster}
            events={events}
            sport={sport}
            match={match}
            lineups={lineups}
          />

          {/* Full match report, below the comparison. Presentation only — every
              figure is derived from the same ledger the box score reads. */}
          {sport.slug === "basketball" && (
            <BasketballMatchSummary
              match={match}
              sport={sport}
              homeTeam={match.home_team}
              awayTeam={match.away_team}
              events={events}
            />
          )}
          {sport.slug === "football" && (
            <FootballMatchSummary
              match={match}
              sport={sport}
              homeTeam={match.home_team}
              awayTeam={match.away_team}
              homeRoster={homeRoster}
              awayRoster={awayRoster}
              events={events}
              lineups={lineups}
              onSelectPlayer={setSelectedPlayer}
            />
          )}
        </>
      )}

      {!missingForTab(tab, missing) && tab === "lineups" && (
        <MatchLineups
          homeTeam={match.home_team}
          awayTeam={match.away_team}
          lineups={lineups}
          roster={roster}
          events={events}
          sport={sport}
          onSelectPlayer={setSelectedPlayer}
        />
      )}

      {!missingForTab(tab, missing) && tab === "box" && (
        <BoxScore
          homeTeam={match.home_team}
          awayTeam={match.away_team}
          homeRoster={homeRoster}
          awayRoster={awayRoster}
          events={events}
          sport={sport}
          lineups={lineups}
          match={match}
          matchId={match.id}
          onSelectPlayer={setSelectedPlayer}
        />
      )}

      {!missingForTab(tab, missing) && tab === "feed" && (
        <>
          {/* Play-by-play — chronological, with running score variance */}
          {playByPlay.length > 0 && (
            <div className="fx-surface p-4">
              <h2 className="fx-label mb-3">Play-by-Play</h2>
              <div className="space-y-1">
                {playByPlay.map(({ event, runningScore, shot }) => (
                  <PublicEventRow
                    key={event.id}
                    event={event}
                    shot={shot}
                    sport={sport}
                    onSelectPlayer={setSelectedPlayer}
                    runningScore={runningScore}
                  />
                ))}
              </div>
            </div>
          )}

          {events.length === 0 && isLive && (
            <div className="py-8 text-center">
              <Clock className="mx-auto mb-2 h-7 w-7 animate-pulse text-fenrix-volt" />
              <p className="fx-meta">Match in progress — events will appear here live</p>
            </div>
          )}
        </>
      )}

      {photos.length > 0 && <MatchPhotoGallery photos={photos} />}

      <PlayerDrawer
        player={selectedPlayer}
        team={selectedTeam}
        events={events}
        sport={sport}
        lineups={lineups}
        match={match}
        onClose={() => setSelectedPlayer(null)}
      />
    </div>
  );
}

const PublicEventRow = memo(function PublicEventRow({
  event,
  shot,
  sport,
  onSelectPlayer,
  runningScore,
}: {
  event: MatchEvent;
  shot?: MatchEvent;
  sport: Sport;
  onSelectPlayer: (p: Player) => void;
  runningScore?: { home: number; away: number };
}) {
  const config = sport.event_types.find((e) => e.type === event.event_type);
  const isSystem = ["half_start","half_end","match_end","quarter_start","quarter_end","set_start","set_end"].includes(event.event_type);

  if (isSystem) {
    // Hairline rules flanking the label — replaces the "— label —" em-dash
    // strings that were doing a divider's job with typography.
    return (
      <div className="flex items-center gap-3 py-2.5">
        <span aria-hidden className="fx-rule-x flex-1" />
        <span className="fx-badge bg-fenrix-volt/10 text-fenrix-volt px-3 py-1">
          {config?.label ?? humanizeEventType(event.event_type)}
        </span>
        <span aria-hidden className="fx-rule-x flex-1" />
      </div>
    );
  }

  const isScoring = scoreValueFor(sport, event.event_type) > 0;
  const foul = sport.slug === "football" && event.event_type === "foul";
  if (shot) {
    return (
      <div className="flex items-center gap-3 border-b border-white/10 py-3 last:border-0">
        <div className="min-w-0 flex-1 space-y-2">
          {[shot, event].map((action, i) => (
            <div key={action.id} className="flex flex-wrap items-center gap-x-2 text-sm">
              <span className={`grid h-8 w-8 place-items-center rounded-lg ${i ? "bg-cyan-400/10 text-cyan-300" : "bg-fenrix-volt/10 text-fenrix-volt"}`}>
                <EventIcon type={action.event_type} className="h-4 w-4" />
              </span>
              <strong>{i ? "Saved by" : "Shot on target"}</strong>
              {action.player && <button className="fx-tap font-bold text-zinc-300 hover:text-fenrix-volt"
                onClick={() => onSelectPlayer(action.player!)}>{action.player.name}</button>}
              <span className="fx-meta">{action.team?.short_name}</span>
            </div>
          ))}
        </div>
        <span className="fx-meta tabular-nums">{shot.match_minute != null ? `${shot.match_minute}′` : formatMatchTime(shot.created_at)}</span>
      </div>
    );
  }
  // Red-tagged event types are cards/ejections in every sport's config today —
  // a real severity signal already assigned by the sport, not invented here.
  const isCritical = !isScoring && config?.color === "red";

  // Dark-only tokens. The previous map shipped light-mode pairs (bg-green-50,
  // text-green-700) that rendered as near-white chips before hydration, and
  // used raw `green` where the system's success colour is fenrix-volt.
  const colorMap: Record<string, string> = {
    green: "bg-fenrix-volt/15 text-fenrix-volt",
    yellow: "bg-amber-400/15 text-amber-300",
    red: "bg-fenrix-crimson/15 text-fenrix-crimson",
    blue: "bg-cyan-400/15 text-cyan-300",
    gray: "bg-white/5 text-zinc-400",
  };

  // Three real weights, not three arbitrary ones: a scoring play and a
  // card/ejection are already flagged as such by the sport config — this only
  // makes that existing signal visible instead of flattening every row to the
  // same size (Red Pen: "a winning goal and a throw-in read identically").
  const chipSize = isScoring ? "h-9 w-9 sm:h-10 sm:w-10" : isCritical ? "h-8 w-8" : "h-7 w-7";
  const iconSize = isScoring ? "h-4 w-4 sm:h-5 sm:w-5" : "h-3.5 w-3.5";
  const labelClass = isScoring
    ? "font-black text-white text-[15px]"
    : isCritical
      ? "font-black text-fenrix-crimson"
      : "font-bold text-zinc-100";
  const rowWash = isScoring
    ? "bg-fenrix-volt/[0.05] rounded-xl px-2.5 -mx-2.5 border-b-0"
    : isCritical
      ? "bg-fenrix-crimson/[0.05] rounded-xl px-2.5 -mx-2.5 border-b-0"
      : "";

  return (
    <div
      title={formatPlayByPlayLine(event, sport)}
      className={`flex items-center gap-3 ${isScoring ? "py-3" : isCritical ? "py-2.5" : "py-2"} border-b border-[color:var(--fenrix-line)] last:border-0 ${rowWash}`}
    >
      {/* Boxy chip, matching every other icon affordance in the app — sized by
          the same severity tier as the rest of the row. */}
      <span className={`grid place-items-center rounded-lg shrink-0 ${chipSize} ${colorMap[config?.color ?? "gray"]}`}>
        <EventIcon type={event.event_type} className={iconSize} />
      </span>
      <div className="flex flex-1 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <span className={labelClass}>{foul ? "Team foul" : config?.label ?? humanizeEventType(event.event_type)}</span>
        {foul && foulDescription(event) && <span className="text-amber-200">{foulDescription(event)}</span>}
        {event.player && (
          <>
            <span aria-hidden className="fx-dot" />
            <button
              onClick={() => onSelectPlayer(event.player!)}
              className="fx-tap rounded-lg font-bold text-zinc-400 underline-offset-2 hover:text-fenrix-volt hover:underline"
            >
              {event.player.name}
            </button>
          </>
        )}
        {event.event_type === "substitution" &&
          typeof (event.details as { player_out_name?: string } | null)?.player_out_name === "string" && (
            <span className="fx-meta">
              (off: {(event.details as { player_out_name?: string }).player_out_name})
            </span>
          )}
        <span className="fx-meta">({event.team?.short_name})</span>
      </div>
      {isScoring && runningScore && (
        <span className="shrink-0 text-sm font-black tabular-nums text-fenrix-volt">
          {runningScore.home}–{runningScore.away}
        </span>
      )}
      <span className="shrink-0 fx-meta tabular-nums">
        {event.match_minute != null ? `${event.match_minute}'` : formatMatchTime(event.created_at)}
      </span>
      {/* Media extension point: key moments (scoring plays, red cards) are the
          natural anchor for future highlight reels / AI clips. Nothing is
          rendered publicly until a real highlights pipeline exists — the event
          ledger already carries everything a clip would need to attach to. */}
    </div>
  );
});
