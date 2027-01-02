"use client";

import { FOOTBALL_FORMATION } from "@/lib/tournament/formations";
import { useState } from "react";
import { ChevronLeft, Play, Pause, Square, Undo2, X, AlertTriangle, WifiOff, Wifi, Crosshair, Hand, Check } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { EventIcon } from "@/components/ui/EventIcon";
import { Handover } from "./Handover";
import { EventLog } from "./EventLog";
import { TeamFoul } from "./TeamFoul";
import { PlayerPicker } from "./PlayerPicker";
import { AssistPicker } from "./AssistPicker";
import { PickerShell, PickerOption } from "./PickerShell";
import { ChaosMonkey } from "./ChaosMonkey";
import { CopyDisplayLink, DeviceLinks, LineupRetry, LiveClock, Section } from "./ScorerShared";
import { useScorerEngine, type ScorerProps } from "@/lib/scorer/useScorerEngine";
import { REGULATION_KICKS, type ShootoutSide, type ShootoutState } from "@/lib/football/shootout";
import type { EventTypeConfig } from "@/lib/supabase/types";

/** Football's scorer console — pulls all cross-cutting logic (offline queue,
 *  realtime sync, event commit/undo, captaincy, match control) from the
 *  shared engine and renders only the football-relevant controls: the Shot
 *  funnel (the single entry point for every attempt, including goals), rapid
 *  micro-events, and the generic scoring/other-events grid. */
export function FootballScorerConsole(props: ScorerProps) {
  const e = useScorerEngine(props);
  // Which shootout kick is awaiting its taker. Local to the console because
  // it's transient picker state, not part of the match ledger.
  const [pendingKick, setPendingKick] = useState<{ side: ShootoutSide; scored: boolean } | null>(null);
  const [pendingGoalChoice, setPendingGoalChoice] = useState<{ teamId: string; side: "home" | "away" } | null>(null);

  return (
    <div className="min-h-screen bg-fenrix-charcoal flex flex-col">
      {/* Sync rollback alert — Monaco Crimson */}
      {e.syncAlert && (
        <div
          role="alert"
          className="sticky top-0 z-50 flex items-center gap-3 bg-fenrix-crimson text-white px-4 py-3 shadow-lg shadow-fenrix-crimson/30 animate-in slide-in-from-top duration-200"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <p className="flex-1 text-sm font-semibold leading-snug">{e.syncAlert}</p>
          <button
            aria-label="Dismiss alert"
            onClick={() => e.setSyncAlert(null)}
            className="fx-tap grid place-items-center h-7 w-7 rounded-lg bg-white/15 hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {e.review && !e.isFlushing && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-2 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
          <span>{e.queueSize} pending · Period {e.review.payload.period} · {e.review.payload.team_id === e.match.home_team_id ? "Home" : "Away"} · {e.review.payload.event_type.replaceAll("_", " ")}</span>
          {e.isOnline && <button className="rounded border border-amber-300 px-3 py-2 font-bold" onClick={() => e.resolveQueued(false)}>Retry sync</button>}
          <button className="rounded px-3 py-2 underline" onClick={() => e.resolveQueued(true)}>Remove local entry</button>
        </div>
      )}
      {(!e.isOnline || e.isFlushing) && (
        <div
          role="status"
          className={`sticky top-0 z-[49] flex items-center gap-3 px-4 py-2.5 text-sm font-bold ${
            e.isFlushing
              ? "bg-amber-500 text-black"
              : "bg-[color:var(--fenrix-surface-solid)] border-b border-[color:var(--fenrix-line)] text-zinc-200"
          }`}
        >
          {e.isFlushing ? (
            <>
              <Wifi className="h-4 w-4 animate-pulse shrink-0" />
              <span>Syncing {e.queueSize} queued event{e.queueSize !== 1 ? "s" : ""}…</span>
            </>
          ) : (
            <>
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Offline{e.queueSize > 0
                  ? ` — ${e.queueSize} event${e.queueSize !== 1 ? "s" : ""} queued`
                  : ""}
              </span>
            </>
          )}
        </div>
      )}

      {/* Role banner (3-device split) */}
      {e.isRoleScoped && (
        <div
          className={`sticky top-0 z-[48] flex items-center justify-center gap-2 px-4 py-2 text-xs font-black uppercase tracking-wider ${
            e.role === "home"
              ? "bg-cyan-500 text-black"
              : e.role === "away"
              ? "bg-fenrix-crimson text-white"
              : "bg-fenrix-volt text-black"
          }`}
        >
          {e.role === "official"
            ? "Official — clock & game control"
            : `${e.role === "home" ? "Home" : "Away"} scorer — ${
                e.role === "home" ? e.match.home_team?.name : e.match.away_team?.name
              }`}
        </div>
      )}

      {/* Header */}
      <div className="bg-[color:var(--fenrix-surface-solid)] px-4 py-3 flex items-center justify-between gap-3">
        <button
          onClick={() => e.router.push(e.isRoleScoped ? `/match/${e.match.id}` : "/admin")}
          className="fx-btn fx-btn-sm fx-btn-ghost"
        >
          <ChevronLeft className="h-4 w-4" /> Back
        </button>
        <span className="inline-flex min-w-0 items-center gap-2 fx-meta">
          <SportIcon slug={e.sport.slug} className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{e.sport.name}</span>
          <span aria-hidden className="fx-dot" />
          <span className="truncate">{e.match.season?.name}</span>
        </span>
        <div className="flex items-center gap-3">
          <span className="fx-meta truncate">{e.match.venue}</span>
        </div>
      </div>

      {/* Scoreboard */}
      <div className="bg-[color:var(--fenrix-surface-solid)] px-4 pb-4 text-center">
        <div className="flex items-center justify-center gap-4 mt-2">
          <div className="flex-1 text-right">
            <div className="font-bold text-white text-base leading-tight">{e.match.home_team?.name}</div>
            <div className="fx-meta">{e.match.home_team?.short_name}</div>
          </div>
          <div className="shrink-0">
            <div className="text-4xl font-black text-white tabular-nums">
              {e.match.home_score} <span className="text-zinc-600">–</span> {e.match.away_score}
            </div>
            {/* Shootout runs alongside the score, never inside it — the match
                itself stays a draw. */}
            {e.isShootoutActive && (
              <div className="mt-1 text-lg font-black tabular-nums text-fenrix-volt">
                ({e.shootoutState.homeScore} – {e.shootoutState.awayScore}) pens
              </div>
            )}
            {/* One badge silhouette for every status, so the scoreboard doesn't
                change height as the match moves through its states. */}
            <div className="mt-1.5 flex items-center justify-center gap-2">
              {e.match.status === "live" && (
                <>
                  <span className="fx-badge bg-fenrix-volt/10 border border-fenrix-volt/30 px-2.5 py-1 text-fenrix-volt">
                    <span className="h-1.5 w-1.5 rounded-full bg-fenrix-volt animate-pulse" />
                    Live
                  </span>
                  <span aria-hidden className="fx-dot" />
                  <span className="fx-meta">{e.periodLabel()}</span>
                </>
              )}
              {e.match.status === "halftime" && (
                <span className="fx-badge bg-amber-400/10 border border-amber-400/30 px-2.5 py-1 text-amber-300">
                  {e.sportPeriodsName} Break
                </span>
              )}
              {e.match.status === "scheduled" && (
                <span className="fx-badge bg-white/[0.06] border border-[color:var(--fenrix-line-soft)] px-2.5 py-1 text-zinc-400">
                  Not started
                </span>
              )}
            </div>
            {/* Continuous counting match clock — anchored to period_start_time */}
            {e.match.status === "live" && (
              <div className="flex justify-center mt-1.5">
                <LiveClock
                  startedAt={e.match.period_start_time ?? e.match.started_at}
                  running={e.match.clock_running}
                  period={e.match.current_period ?? 1}
                  sportSlug={e.sport.slug}
                  periodLengthMinutes={e.periodLengthMinutes}
                />
              </div>
            )}
          </div>
          <div className="flex-1 text-left">
            <div className="font-bold text-white text-base leading-tight">{e.match.away_team?.name}</div>
            <div className="fx-meta">{e.match.away_team?.short_name}</div>
          </div>
        </div>

        {e.showControls && e.match.status === "scheduled" && (
          <div className="mt-4 space-y-2 text-left">
            <p className="fx-meta">Starting eights · published at kickoff</p>
            {(["home", "away"] as const).map(side => {
              const ids = e.selection.starters[side];
              const roster = (side === "home" ? e.homePlayers : e.awayPlayers).filter(e.eligibleStarter);
              const team = side === "home" ? e.match.home_team : e.match.away_team;
              return (
                <details key={side} className="rounded-xl border border-white/10 bg-white/5 p-3">
                  <summary className="cursor-pointer text-sm font-bold">
                    {team?.name} · {e.coachSides[side] ? "Coach lineup" : "Select starters"} ({ids.filter(Boolean).length}/8)
                  </summary>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {FOOTBALL_FORMATION.map((slot,i) => (
                      <label key={slot.id} className="flex items-center gap-2 text-xs font-bold text-fenrix-volt">
                        <span className="w-7">{slot.label}</span>
                        <select className="min-w-0 flex-1 rounded-lg bg-zinc-900 p-3 text-white"
                          disabled={e.saving || e.coachSides[side]}
                          value={ids[i] ?? ""} onChange={event => {
                            const next = [...ids];
                            next[i] = event.target.value;
                            e.selection.setPicks(old => ({ ...old, [side]: next }));
                          }}>
                          <option value="">Select player</option>
                          {roster.map(p => <option key={p.id} value={p.id} disabled={p.id !== ids[i] && ids.includes(p.id)}>
                            #{p.jersey_number} {p.name}
                          </option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                </details>
              );
            })}
            {e.selection.failed && <LineupRetry loading={e.selection.loading} reload={e.selection.reload} />}
          </div>
        )}
        {/* Game controls — official / full only */}
        {e.showControls && (
        <div className="flex justify-center gap-3 mt-4">
          {e.match.status === "scheduled" && (
            <button onClick={e.startMatch} disabled={e.saving || !e.openingReady} className="fx-btn fx-btn-lg fx-btn-volt">
              <Play className="h-4 w-4" /> Start Match
            </button>
          )}
          {e.match.status === "live" && (
            <>
              {/* During a shootout the match ends from the shootout panel, once
                  the kicks have actually decided it — not from here. */}
              {!e.isShootoutActive && (() => {
                const isEndMatch = (e.match.current_period ?? 0) >= e.sportPeriodsCount;
                return (
                  <button onClick={e.endPeriod} disabled={e.saving} className="fx-btn fx-btn-md fx-btn-amber">
                    {isEndMatch ? <Square className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {isEndMatch ? "End Match" : "End Period"}
                  </button>
                );
              })()}
              {/* Level after the final period: a cup tie needs a decider, a
                  league draw doesn't — so these sit alongside End Match rather
                  than replacing it, and the official picks. */}
              {e.canStartExtraTime && (
                <button onClick={e.startExtraTime} disabled={e.saving} className="fx-btn fx-btn-md fx-btn-neutral">
                  <Play className="h-4 w-4" /> Extra Time
                </button>
              )}
              {e.canStartShootout && (
                <button onClick={e.startShootout} disabled={e.saving} className="fx-btn fx-btn-md fx-btn-volt">
                  <Crosshair className="h-4 w-4" /> Penalties
                </button>
              )}
              {e.orderedEvents.length > 0 && (
                <button onClick={e.undoLast} disabled={e.saving} className="fx-btn fx-btn-md fx-btn-neutral">
                  <Undo2 className="h-4 w-4" /> Undo
                </button>
              )}
            </>
          )}
          {e.match.status === "halftime" && (
            <button onClick={e.startNextPeriod} disabled={e.saving} className="fx-btn fx-btn-lg fx-btn-volt">
              <Play className="h-4 w-4" /> Start {e.nextPeriodLabel}
            </button>
          )}
        </div>
        )}

        {/* Regulation half length — set before kick-off so every auto-stamped
            minute counts in the right units (30' halves, 40' schools games). */}
        {e.showControls && (e.match.status === "scheduled" || e.match.status === "live") && (
          <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
            <span className="fx-meta">Half length</span>
            <div className="flex flex-wrap gap-1">
              {[20, 25, 30, 35, 40, 45].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => e.setPeriodLength(m)}
                  disabled={e.saving}
                  className={`fx-badge px-2.5 py-1 tabular-nums transition disabled:opacity-50 ${
                    e.periodLengthMinutes === m
                      ? "bg-fenrix-volt text-black"
                      : "bg-white/[0.06] border border-[color:var(--fenrix-line-soft)] text-zinc-400 hover:text-white"
                  }`}
                >
                  {m}&apos;
                </button>
              ))}
            </div>
          </div>
        )}
        {/* Leg 1 of a two-legged tie is never decided on the night — a level
            (or losing) scoreline just carries into leg 2 on aggregate, so no
            ET/penalties button appears above. Say so explicitly rather than
            leave the official wondering where it went. */}
        {e.showControls &&
          e.match.status === "live" &&
          !e.isShootoutActive &&
          e.isFirstLegOfTwoLeggedTie &&
          e.match.home_score === e.match.away_score &&
          (e.match.current_period ?? 0) >= e.sportPeriodsCount && (
            <p className="fx-meta text-center mt-2">
              Leg 1 — level scores carry to leg 2 on aggregate. No extra time or penalties here.
            </p>
          )}
      </div>

      <div className="flex items-center justify-between border-t border-white/10">
        <CopyDisplayLink matchId={e.match.id} />
        <Handover engine={e} />
      </div>
      {/* Device-assignment links — official/full only, and never inside a
          /score/[token] session: a Timekeeper's token has no Supabase auth
          session, so admin_list_scorer_tokens would only ever error for
          them, and a token holder should never be able to view or rotate
          the other two links anyway. */}
      {(e.role === "official" || e.role === "full") && !e.scorerToken && (
        <DeviceLinks matchId={e.match.id} />
      )}

      {/* Shootout takes over the whole event area: once kicks are being taken
          there is no open play left to log, so showing the normal grids would
          only invite a mis-tap into a finished match. */}
      {e.isShootoutActive && (
        <ShootoutPanel
          state={e.shootoutState}
          homeName={e.match.home_team?.short_name ?? "Home"}
          awayName={e.match.away_team?.short_name ?? "Away"}
          saving={e.saving}
          showControls={e.showControls}
          canScoreHome={e.canScoreHome}
          canScoreAway={e.canScoreAway}
          onKick={(side, scored) => setPendingKick({ side, scored })}
          onEnd={e.endMatchAfterShootout}
          onUndo={e.undoLast}
        />
      )}

      {/* Event buttons — only shown when live */}
      {e.match.status === "live" && !e.isShootoutActive && (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {e.visibleSides.length > 0 && e.scoreEventTypes.length > 0 && (
            <Section label="Scoring">
              <TeamButtons
                eventTypes={e.scoreEventTypes}
                homeTeam={e.match.home_team!}
                awayTeam={e.match.away_team!}
                onEvent={e.handleEventButton}
                saving={e.saving}
                sides={e.visibleSides}
              />
            </Section>
          )}

          {e.visibleSides.length > 0 && (
            <div className="grid grid-flow-col auto-cols-fr gap-2">
              {e.visibleSides.map(side => {
                const team = side === "home" ? e.match.home_team : e.match.away_team;
                const id = side === "home" ? e.match.home_team_id : e.match.away_team_id;
                const count = e.orderedEvents.filter(ev => !ev.voided_at && ev.team_id === id && ev.event_type === "foul").length;
                return (
                  <TeamFoul key={side} team={team?.name || side} count={count} disabled={e.saving || e.isFlushing}
                    record={details => e.logEvent({ type: "foul", label: "Team foul", affects_score: false, requires_player: false, score_value: 0 },
                      id, null, null, undefined, details)} />
                );
              })}
            </div>
          )}

          {/* Rapid micro-event HUD — direct hit targets, no player attribution */}
          {e.visibleSides.length > 0 && e.microEventTypes.length > 0 && (
            <Section label="Rapid Micro-Events">
              <div className={`grid gap-2 ${e.visibleSides.length === 2 ? "lg:grid-cols-2" : ""}`}>
                {e.visibleSides.map((side) => {
                  const team = side === "home" ? e.match.home_team : e.match.away_team;
                  const teamId = side === "home" ? e.match.home_team_id : e.match.away_team_id;
                  return (
                    <div key={side} className="flex items-center gap-2">
                      <span className="w-12 shrink-0 truncate fx-label-sm">
                        {team?.short_name ?? side}
                      </span>
                      <div className="grid grid-cols-3 gap-2 flex-1">
                        {e.microEventTypes.map((et) => (
                          <button
                            key={et.type}
                            disabled={e.saving}
                            onClick={() => e.logEvent(et, teamId, null)}
                            className="fx-btn fx-btn-sm fx-btn-outline-volt min-h-11 uppercase tracking-wider lg:px-1 lg:text-[11px]"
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
          {e.visibleSides.length > 0 && !e.pendingShot && (
            <Section label="Shot">
              <div className={`grid ${e.visibleSides.length === 1 ? "grid-cols-1" : "grid-cols-2"} gap-3`}>
                {e.visibleSides.map((side) => {
                  const team = side === "home" ? e.match.home_team : e.match.away_team;
                  const teamId = side === "home" ? e.match.home_team_id : e.match.away_team_id;
                  return (
                    <button
                      key={side}
                      disabled={e.saving}
                      onClick={() => e.setPendingShot({ teamId, side, stage: "outcome" })}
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
          {e.pendingShot && (
            <PickerShell
              title={e.pendingShot.stage === "outcome" ? "Shot — did it go in?" : "How did the attempt end?"}
              onCancel={() => {
                e.setPendingShot(null);
                e.setShotWasSaved(false);
              }}
            >
              {e.pendingShot.stage === "outcome" ? (
                <>
                  <PickerOption
                    tone="make"
                    onClick={() => {
                      const { teamId, side } = e.pendingShot!;
                      const et = e.sportEventTypes.find((ev) => ev.type === "goal");
                      e.setPendingShot(null);
                      e.setShotWasSaved(false);
                      // The shooter picker routes `goal` straight on to the
                      // assist picker, exactly as the old Goal button did.
                      if (et) setPendingGoalChoice({ teamId, side });
                    }}
                  >
                    <span className="text-lg font-black">GOAL</span>
                    <span className="block text-xs font-medium opacity-75 mt-0.5">Normal goal or own goal</span>
                  </PickerOption>
                  <PickerOption onClick={() => e.setPendingShot({ ...e.pendingShot!, stage: "stop" })}>
                    <span className="text-lg font-black">No Goal</span>
                    <span className="block text-xs font-medium text-gray-300 mt-0.5">Saved, blocked or wide</span>
                  </PickerOption>
                </>
              ) : (
                <>
                  <PickerOption
                    onClick={() => {
                      const { teamId, side } = e.pendingShot!;
                      const et = e.sportEventTypes.find((ev) => ev.type === "shot_on_target");
                      e.setPendingShot(null);
                      // Save is credited after the shooter is chosen, so
                      // cancelling the picker cannot leave a stray save.
                      e.setShotWasSaved(true);
                      if (et) e.setPending({ eventType: et, teamId, side });
                    }}
                  >
                    <span className="inline-flex items-center gap-2"><Hand className="h-4 w-4" /> Saved</span>
                    <span className="block text-xs font-medium text-gray-300 mt-0.5">On target · credits keeper</span>
                  </PickerOption>
                  <PickerOption
                    onClick={() => {
                      const { teamId, side } = e.pendingShot!;
                      const et = e.sportEventTypes.find((ev) => ev.type === "shot_blocked");
                      e.setPendingShot(null);
                      e.setShotWasSaved(false);
                      if (et) e.setPending({ eventType: et, teamId, side });
                    }}
                  >
                    Blocked
                    <span className="block text-xs font-medium text-gray-300 mt-0.5">Outfield block · not a tackle</span>
                  </PickerOption>
                  <PickerOption
                    onClick={() => {
                      const { teamId, side } = e.pendingShot!;
                      const et = e.sportEventTypes.find((ev) => ev.type === "shot_missed");
                      e.setPendingShot(null);
                      e.setShotWasSaved(false);
                      if (et) e.setPending({ eventType: et, teamId, side });
                    }}
                  >
                    Off Target
                    <span className="block text-xs font-medium text-gray-300 mt-0.5">Missed the frame</span>
                  </PickerOption>
                </>
              )}
            </PickerShell>
          )}

          {pendingGoalChoice && (
            <PickerShell
              title="Goal type"
              onCancel={() => setPendingGoalChoice(null)}
            >
              <PickerOption
                tone="make"
                onClick={() => {
                  const et = e.sportEventTypes.find((ev) => ev.type === "goal");
                  if (et) e.setPending({ eventType: et, teamId: pendingGoalChoice.teamId, side: pendingGoalChoice.side });
                  setPendingGoalChoice(null);
                }}
              >
                <span className="text-lg font-black">Normal Goal</span>
                <span className="block text-xs font-medium opacity-75 mt-0.5">Pick scorer, then assist</span>
              </PickerOption>
              <PickerOption
                onClick={() => {
                  const et = e.sportEventTypes.find((ev) => ev.type === "own_goal");
                  if (et) e.setPending({ eventType: et, teamId: pendingGoalChoice.teamId, side: pendingGoalChoice.side });
                  setPendingGoalChoice(null);
                }}
              >
                <span className="text-lg font-black">Own Goal</span>
                <span className="block text-xs font-medium text-gray-300 mt-0.5">Pick responsible player; opponent is credited</span>
              </PickerOption>
            </PickerShell>
          )}

          {/* No standalone "+ Save" button: every save is now produced by the
              Shot funnel (On Target → Save), which guarantees each save has the
              attempt that caused it and can't be double-logged alongside it. */}

          {/* Other events */}
          {e.visibleSides.length > 0 && e.otherEventTypes.length > 0 && (
            <Section label="Events">
              <TeamButtons
                eventTypes={e.otherEventTypes.filter(et => et.type !== "foul")}
                homeTeam={e.match.home_team!}
                awayTeam={e.match.away_team!}
                sides={e.visibleSides}
                onEvent={e.handleEventButton}
                saving={e.saving}
              />
            </Section>
          )}

          {/* Event log */}
          <Section label="Event Log">
            <EventLog events={e.orderedEvents} sport={e.sport} onSelectEvent={event => { if (!event.event_type.startsWith("half_")) e.setEditingEvent(event); }} />
          </Section>

          {/* Chaos engineering panel — development builds only */}
          {process.env.NODE_ENV === "development" && <ChaosMonkey />}
        </div>
      )}

      {/* Halftime — show event log */}
      {e.match.status === "halftime" && (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <Section label={`${e.periodLabel()} Events`}>
            <EventLog events={e.orderedEvents} sport={e.sport} onSelectEvent={event => { if (!event.event_type.startsWith("half_")) e.setEditingEvent(event); }} />
          </Section>
        </div>
      )}

      {/* Player picker modal */}
      {e.pending && (
        <PlayerPicker
          players={(() => {
            const roster = e.pending!.side === "home" ? e.homePlayers : e.awayPlayers;
            // Football substitutions are one-way: someone already withdrawn or
            // sent off can never be the player coming ON.
            if (e.pending!.eventType.type === "substitution") {
              const field = e.pending!.side === "home" ? e.homeCaptaincy : e.awayCaptaincy;
              return roster.filter(p => (!field.hasLineup || !field.onFieldIds.includes(p.id)) &&
                !e.offFieldIds.has(p.id) && !e.sentOffIds.has(p.id) && e.eligibleStarter(p));
            }
            return roster;
          })()}
          teamName={e.pending!.side === "home" ? (e.match.home_team?.name ?? "") : (e.match.away_team?.name ?? "")}
          eventLabel={e.pending!.eventType.label}
          onSelect={(player) => {
            if (e.pending!.eventType.type === "goal") {
              e.setPendingAssist({
                scorer: player,
                teamId: e.pending!.teamId,
                side: e.pending!.side,
                eventType: e.pending!.eventType,
                zone: e.pending!.zone,
              });
              e.setPending(null);
              return;
            }

            // Substitutions need both halves of the swap — the first pick is
            // the player coming ON, then a second picker asks who goes OFF.
            if (e.pending!.eventType.type === "substitution") {
              e.setPendingSubOut({
                playerIn: player,
                teamId: e.pending!.teamId,
                side: e.pending!.side,
                eventType: e.pending!.eventType,
              });
              e.setPending(null);
              return;
            }

            const pairId = e.pending!.eventType.type === "shot_on_target" && e.shotWasSaved
              ? crypto.randomUUID() : null;
            e.logEvent(e.pending!.eventType, e.pending!.teamId, player, null, e.pending!.zone,
              pairId ? { shot_pair_id: pairId } : undefined);
            if (pairId) e.creditSaveToDefendingGk(e.pending!.side, pairId);
            e.setShotWasSaved(false);
            e.setPending(null);
          }}
          onCancel={() => {
            e.setShotWasSaved(false);
            e.setPending(null);
          }}
        />
      )}

      {/* Keeper fallback — the defending side named no GK in the lineup, so the
          scorer says who made the save rather than the save being lost. */}
      {e.pendingSave && (
        <PlayerPicker
          players={e.pendingSave.side === "home" ? e.homePlayers : e.awayPlayers}
          teamName={
            e.pendingSave.side === "home"
              ? (e.match.home_team?.name ?? "Home")
              : (e.match.away_team?.name ?? "Away")
          }
          eventLabel="Who made the save?"
          onSelect={(keeper) => {
            const et = e.sportEventTypes.find((ev) => ev.type === "save");
            const teamId = e.pendingSave!.side === "home" ? e.match.home_team_id : e.match.away_team_id;
            if (et) e.logEvent(et, teamId, keeper, null, undefined, { shot_pair_id: e.pendingSave!.pairId });
            e.setPendingSave(null);
          }}
          onCancel={() => e.setPendingSave(null)}
        />
      )}

      {/* Shootout: who took the kick? Attribution is required — a shootout
          sheet that can't name its takers is the one thing everyone asks for
          afterwards. Sent-off players are excluded: a red card rules a player
          out of the shootout entirely. */}
      {pendingKick && (
        <PlayerPicker
          players={(pendingKick.side === "home" ? e.homePlayers : e.awayPlayers).filter(
            (p) => !e.sentOffIds.has(p.id)
          )}
          teamName={
            pendingKick.side === "home"
              ? (e.match.home_team?.name ?? "Home")
              : (e.match.away_team?.name ?? "Away")
          }
          eventLabel={pendingKick.scored ? "Scored — who took it?" : "Missed — who took it?"}
          onSelect={(player) => {
            e.logShootoutKick(pendingKick.side, pendingKick.scored, player);
            setPendingKick(null);
          }}
          onCancel={() => setPendingKick(null)}
        />
      )}

      {/* Substitution stage 2 — who came off? */}
      {e.pendingSubOut && (
        <PlayerPicker
          players={(e.pendingSubOut.side === "home" ? e.homePlayers : e.awayPlayers).filter(
            (p) =>
              (e.pendingSubOut!.side === "home" ? e.homeCaptaincy : e.awayCaptaincy).onFieldIds.includes(p.id) &&
              p.id !== e.pendingSubOut!.playerIn.id &&
              // Can't withdraw someone who is already off the pitch.
              !e.offFieldIds.has(p.id) && !e.sentOffIds.has(p.id)
          )}
          teamName={e.pendingSubOut.side === "home" ? (e.match.home_team?.name ?? "") : (e.match.away_team?.name ?? "")}
          eventLabel={`Sub: ${e.pendingSubOut.playerIn.name} ON — who came OFF?`}
          onSelect={(playerOut) => {
            e.logEvent(e.pendingSubOut!.eventType, e.pendingSubOut!.teamId, e.pendingSubOut!.playerIn, null, undefined, {
              player_out_id: playerOut.id,
              player_out_name: playerOut.name,
            });
            e.setPendingSubOut(null);
          }}
          onCancel={() => e.setPendingSubOut(null)}
        />
      )}

      {/* Captaincy handover — the armband holder went off and there's no
          vice-captain on the field, so the scorer nominates a replacement.
          Dismissible: play continues, and the prompt returns until resolved. */}
      {e.nominationSide && !e.captaincyDismissed && (
        <PlayerPicker
          players={(e.nominationSide === "home" ? e.homePlayers : e.awayPlayers).filter((p) =>
            (e.nominationSide === "home" ? e.homeCaptaincy : e.awayCaptaincy).onFieldIds.includes(p.id)
          )}
          teamName={
            e.nominationSide === "home"
              ? (e.match.home_team?.name ?? "Home")
              : (e.match.away_team?.name ?? "Away")
          }
          eventLabel="Captain went off — nominate a new captain"
          onSelect={(player) => {
            e.nominateCaptain(e.nominationSide!, player);
          }}
          onCancel={() => e.setCaptaincyDismissed(true)}
        />
      )}

      {/* Assist picker modal placed inside main layout flow */}
      {e.pendingAssist && (
        <AssistPicker
          players={e.pendingAssist.side === "home" ? e.homePlayers : e.awayPlayers}
          scorerId={e.pendingAssist.scorer.id}
          onSelect={(assistPlayer) => {
            e.logEvent(
              e.pendingAssist!.eventType,
              e.pendingAssist!.teamId,
              e.pendingAssist!.scorer,
              assistPlayer,
              e.pendingAssist!.zone
            );
            e.setPendingAssist(null);
          }}
          // The score itself was already decided at the previous step — this
          // sheet only ever asks WHO assisted. Escape/Cancel used to discard
          // the whole goal along with the assist question, silently wiping a
          // score the scorer had already confirmed. Dismissing here must only
          // ever mean "no assist," matching the Enter-with-nothing-typed
          // keyboard path, never "undo the score."
          onCancel={() => {
            e.logEvent(
              e.pendingAssist!.eventType,
              e.pendingAssist!.teamId,
              e.pendingAssist!.scorer,
              null,
              e.pendingAssist!.zone
            );
            e.setPendingAssist(null);
          }}
        />
      )}

      {/* Ledger action sheet — void / restore / re-attribute an existing event */}
      {e.editingEvent && (
        <div
          className="fixed inset-0 bg-black/70 z-50 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Event actions"
          onClick={() => e.setEditingEvent(null)}
        >
          <div className="fx-surface-solid w-full rounded-t-2xl p-4 space-y-3" onClick={(ev) => ev.stopPropagation()}>
            <div className="text-center space-y-1">
              <p className="flex flex-wrap items-center justify-center gap-2 font-bold text-white">
                {e.sportEventTypes.find((ev) => ev.type === e.editingEvent!.event_type)?.label ?? e.editingEvent.event_type}
                {e.editingEvent.player && (
                  <>
                    <span aria-hidden className="fx-dot" />
                    <span className="text-zinc-300">#{e.editingEvent.player.jersey_number} {e.editingEvent.player.name}</span>
                  </>
                )}
              </p>
              <p className="flex flex-wrap items-center justify-center gap-2 fx-meta">
                {e.editingEvent.team?.short_name}
                {e.editingEvent.voided_at && (
                  <>
                    <span aria-hidden className="fx-dot" />
                    <span className="fx-badge bg-fenrix-crimson/15 px-2 py-0.5 text-fenrix-crimson">Voided</span>
                  </>
                )}
              </p>
            </div>

            {!e.editingEvent.voided_at ? (
              <>
                <button
                  onClick={() => { e.setReattributing(e.editingEvent); e.setEditingEvent(null); }}
                  className="fx-btn fx-btn-md fx-btn-neutral w-full py-3"
                >
                  Change player
                </button>
                <button
                  onClick={() => { e.voidEvent(e.editingEvent!.id); e.setEditingEvent(null); }}
                  className="fx-btn fx-btn-md fx-btn-crimson w-full py-3"
                >
                  Void event
                </button>
              </>
            ) : (
              <button
                onClick={() => { e.restoreEvent(e.editingEvent!.id); e.setEditingEvent(null); }}
                className="fx-btn fx-btn-md fx-btn-volt w-full py-3"
              >
                Restore event
              </button>
            )}

            <button onClick={() => e.setEditingEvent(null)} className="fx-btn fx-btn-md fx-btn-ghost w-full">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Re-attribution player picker */}
      {e.reattributing && (
        <PlayerPicker
          players={e.reattributing.team_id === e.match.home_team_id ? e.homePlayers : e.awayPlayers}
          teamName={e.reattributing.team_id === e.match.home_team_id ? (e.match.home_team?.name ?? "") : (e.match.away_team?.name ?? "")}
          eventLabel={`Re-attribute: ${e.sportEventTypes.find((ev) => ev.type === e.reattributing!.event_type)?.label ?? e.reattributing.event_type}`}
          onSelect={(player) => { e.reattributeEvent(e.reattributing!.id, player); e.setReattributing(null); }}
          onCancel={() => e.setReattributing(null)}
        />
      )}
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

/**
 * Shootout HUD. Two big Scored/Missed targets for whichever side is on the
 * spot, a running tally, and the kick sheet.
 *
 * The panel never decides anything itself — `state` is replayed from the
 * ledger on every render, so voiding a kick with Undo rewinds the score, the
 * turn order, and the sudden-death flag together.
 */
function ShootoutPanel({
  state,
  homeName,
  awayName,
  saving,
  showControls,
  canScoreHome,
  canScoreAway,
  onKick,
  onEnd,
  onUndo,
}: {
  state: ShootoutState;
  homeName: string;
  awayName: string;
  saving: boolean;
  showControls: boolean;
  canScoreHome: boolean;
  canScoreAway: boolean;
  onKick: (side: ShootoutSide, scored: boolean) => void;
  onEnd: () => void;
  onUndo: () => void;
}) {
  const onSpot = state.nextKicker;
  const kickerName = onSpot === "home" ? homeName : awayName;
  // A role-scoped device only takes its own side's kicks; the official (both
  // true) takes either.
  const mayKick = onSpot === "home" ? canScoreHome : onSpot === "away" ? canScoreAway : false;

  return (
    <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
      <Section label={state.inSuddenDeath ? "Penalties — Sudden Death" : "Penalties"}>
        <div className="rounded-2xl border border-fenrix-volt/30 bg-fenrix-volt/[0.06] p-4 space-y-4">
          {/* Tally */}
          <div className="flex items-center justify-center gap-5">
            <div className="flex-1 text-right">
              <div className="fx-label-sm truncate">{homeName}</div>
              <div className="text-3xl font-black tabular-nums text-white">{state.homeScore}</div>
            </div>
            <span className="text-zinc-600 font-black">–</span>
            <div className="flex-1 text-left">
              <div className="fx-label-sm truncate">{awayName}</div>
              <div className="text-3xl font-black tabular-nums text-white">{state.awayScore}</div>
            </div>
          </div>

          <p className="text-center fx-meta">
            {state.isComplete
              ? `${state.winner === "home" ? homeName : awayName} win on penalties`
              : state.inSuddenDeath
                ? `Sudden death — ${kickerName} to take`
                : `Kick ${Math.max(state.homeKicks, state.awayKicks) + (onSpot === "home" ? 1 : 0)} of ${REGULATION_KICKS} — ${kickerName} to take`}
          </p>

          {/* Kick entry */}
          {!state.isComplete && onSpot && (
            mayKick ? (
              <div className="grid grid-cols-2 gap-3">
                <button
                  disabled={saving}
                  onClick={() => onKick(onSpot, true)}
                  className="fx-btn fx-btn-lg fx-btn-volt flex-col gap-1 py-5"
                >
                  <Check className="h-5 w-5" />
                  Scored
                </button>
                <button
                  disabled={saving}
                  onClick={() => onKick(onSpot, false)}
                  className="fx-btn fx-btn-lg flex-col gap-1 border border-fenrix-crimson/40 bg-fenrix-crimson/10 py-5 text-fenrix-crimson hover:bg-fenrix-crimson/20"
                >
                  <X className="h-5 w-5" />
                  Missed
                </button>
              </div>
            ) : (
              <p className="text-center fx-meta italic">
                Waiting for {kickerName}&rsquo;s scorer to log the kick…
              </p>
            )
          )}

          {/* Finalise — only once the kicks have actually decided it */}
          {state.isComplete && showControls && (
            <button onClick={onEnd} disabled={saving} className="fx-btn fx-btn-lg fx-btn-volt w-full">
              <Square className="h-4 w-4" /> End Match ({state.homeScore}–{state.awayScore} pens)
            </button>
          )}

          {(state.homeKicks > 0 || state.awayKicks > 0) && (
            <button onClick={onUndo} disabled={saving} className="fx-btn fx-btn-sm fx-btn-neutral w-full">
              <Undo2 className="h-4 w-4" /> Undo last kick
            </button>
          )}
        </div>
      </Section>
    </div>
  );
}
