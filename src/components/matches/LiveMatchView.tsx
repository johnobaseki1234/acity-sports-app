"use client";

import { useState, useEffect, useMemo, useRef, memo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Clock } from "lucide-react";
import { BackButton } from "@/components/ui/BackButton";
import { createClient } from "@/lib/supabase/client";
import type { Match, MatchEvent, MatchLineup, Player, Sport } from "@/lib/supabase/types";
import { computePeriodScores } from "@/lib/utils/periodScores";
import { EventIcon } from "@/components/ui/EventIcon";
import { PlayerDrawer } from "@/components/matches/PlayerDrawer";
import { BoxScore } from "@/components/matches/BoxScore";
import { MatchCenter } from "@/components/matches/MatchCenter";
import { BasketballMatchSummary } from "@/components/matches/BasketballMatchSummary";
import { FootballMatchSummary } from "@/components/matches/FootballMatchSummary";
import { MatchHeader } from "@/components/matches/MatchHeader";
import type { MatchTab, TeamRecord } from "@/components/matches/MatchHeader";
import { MatchLineups } from "@/components/matches/MatchLineups";
import { scoreValueFor } from "@/lib/utils/singleGameStats";
import { formatMatchTime } from "@/lib/utils/match";
import { humanizeEventType } from "@/lib/utils/humanizeEventType";
import { buildPlayByPlay, formatPlayByPlayLine } from "@/lib/match/playByPlay";

type Props = {
  match: Match;
  initialEvents: MatchEvent[];
  sport: Sport;
  roster?: Player[];
  lineups?: MatchLineup[];
  standings?: Record<string, TeamRecord> | null;
  /** Knockout round label ("Semi-Final", "Final") when this fixture is a
   *  bracket tie — football cups are single matches, never a series. */
  knockoutRound?: string | null;
};

/** Tab identity is owned by MatchHeader, which renders the rail. */
type Tab = MatchTab;

const VALID_TABS: Tab[] = ["center", "box", "feed", "lineups"];

export function LiveMatchView({ match: initialMatch, initialEvents, sport, roster = [], lineups: initialLineups = [], standings = null, knockoutRound = null }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [match, setMatch] = useState(initialMatch);
  const [events, setEvents] = useState<MatchEvent[]>(initialEvents);
  const [lineups, setLineups] = useState<MatchLineup[]>(initialLineups);
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);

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

  useEffect(() => {
    const channel = supabase
      .channel(`match-view-${match.id}`)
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
        if (data) setEvents((prev) =>
          prev.some((e) => e.id === data.id) ? prev : [data as MatchEvent, ...prev]
        );
      })
      // Void / re-attribution edits arrive as UPDATEs — refresh the row in place
      // so the timeline and derived box scores stay in sync with the ledger.
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "match_events", filter: `match_id=eq.${match.id}`,
      }, async (payload) => {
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
      // Lineup submissions are replace-all writes (delete + insert burst), so a
      // debounced refetch of the submitted set is simpler and safer than
      // patching rows one by one.
      .on("postgres_changes", {
        event: "*", schema: "public", table: "match_lineups", filter: `match_id=eq.${match.id}`,
      }, () => {
        if (lineupRefetch.current) clearTimeout(lineupRefetch.current);
        lineupRefetch.current = setTimeout(async () => {
          const { data } = await supabase
            .from("match_lineups")
            .select("*, player:players(*)")
            .eq("match_id", match.id)
            .not("submitted_at", "is", null);
          if (data) setLineups(data as MatchLineup[]);
        }, 400);
      })
      .subscribe();

    return () => {
      if (lineupRefetch.current) clearTimeout(lineupRefetch.current);
      supabase.removeChannel(channel);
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
    (sport?.slug === "basketball" || sport?.slug === "volleyball") && events.length > 0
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
      <BackButton
        fallbackHref="/"
        label="Back"
        className="fx-tap inline-flex items-center gap-1 rounded-lg px-2 py-1 -mx-2 text-sm font-bold text-zinc-400 hover:text-fenrix-volt"
      />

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
      />

      {tab === "center" && (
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
              homeRoster={homeRoster}
              awayRoster={awayRoster}
              events={events}
              lineups={lineups}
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

      {tab === "lineups" && (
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

      {tab === "box" && (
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

      {tab === "feed" && (
        <>
          {periodScores.length > 0 && (
            <div className="fx-surface p-4">
              <p className="fx-label mb-2">
                {sport?.slug === "volleyball" ? "By Set" : "By Quarter"}
              </p>
              <div className="flex justify-center gap-2 flex-wrap">
                {periodScores.map((q) => (
                  <div key={q.period} className="flex items-center gap-2 rounded-lg bg-white/5 border border-[color:var(--fenrix-line)] px-3 py-1.5">
                    <span className="fx-label-sm">{q.label}</span>
                    <span aria-hidden className="fx-dot" />
                    <span className="text-sm font-bold tabular-nums text-zinc-200">{q.home}–{q.away}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Play-by-play — chronological, with running score variance */}
          {playByPlay.length > 0 && (
            <div className="fx-surface p-4">
              <h2 className="fx-label mb-3">Play-by-Play</h2>
              <div className="space-y-1">
                {playByPlay.map(({ event, runningScore }) => (
                  <PublicEventRow
                    key={event.id}
                    event={event}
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
  sport,
  onSelectPlayer,
  runningScore,
}: {
  event: MatchEvent;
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

  return (
    <div
      title={formatPlayByPlayLine(event, sport)}
      className="flex items-center gap-3 py-2 border-b border-[color:var(--fenrix-line)] last:border-0"
    >
      {/* Boxy chip, matching every other icon affordance in the app. */}
      <span className={`grid place-items-center h-7 w-7 rounded-lg shrink-0 ${colorMap[config?.color ?? "gray"]}`}>
        <EventIcon type={event.event_type} className="h-3.5 w-3.5" />
      </span>
      <div className="flex flex-1 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <span className="font-bold text-zinc-100">{config?.label ?? humanizeEventType(event.event_type)}</span>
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
        <span className="shrink-0 text-xs font-black tabular-nums text-fenrix-volt">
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
