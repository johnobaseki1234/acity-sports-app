"use client";

import { courtPlayers } from "@/lib/match/openingLineups";
import { usePlayingTime } from "@/lib/basketball/usePlayingTime";
import { formatTime } from "@/lib/basketball/playingTime";
import { useState } from "react";
import { ChevronLeft, Play, Pause, Square, Undo2, Zap, Check, X, AlertTriangle, WifiOff, Wifi, Keyboard, Minus, Plus, RefreshCw, Ban } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { PlayerPicker } from "./PlayerPicker";
import { AssistPicker } from "./AssistPicker";
import { PickerShell, PickerOption } from "./PickerShell";
import { ShotOutcomePicker } from "./ShotOutcomePicker";
import { sortBasketballPlayers } from "@/lib/basketball/position";
import { ChaosMonkey } from "./ChaosMonkey";
import { ZonePicker } from "./ZonePicker";
import { KeyboardHelp } from "./KeyboardHelp";
import { Handover } from "./Handover";
import { EventLog } from "./EventLog";
import { CopyDisplayLink, DeviceLinks, LineupRetry, LiveClock, Section } from "./ScorerShared";
import { useScorerEngine, type ScorerProps } from "@/lib/scorer/useScorerEngine";
import type { Player } from "@/lib/supabase/types";

/** Basketball's scorer console — pulls all cross-cutting logic (offline
 *  queue, realtime sync, event commit/undo, captaincy, match control) from
 *  the shared engine and renders only the basketball-relevant controls: the
 *  3-column courtside HUD, the shot attempt funnel with shot-location
 *  capture, timeouts, the on-court-5 substitution sheet, and desktop hotkeys. */
export function BasketballScorerConsole(props: ScorerProps) {
  const e = useScorerEngine(props);
  const time = usePlayingTime(e.match, e.orderedEvents);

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

      {/* Ejection warning — high-priority, pulsing crimson */}
      {e.ejectionAlert && (
        <div
          role="alert"
          className="sticky top-0 z-[51] flex items-center gap-3 bg-fenrix-crimson text-white px-4 py-3 shadow-lg shadow-fenrix-crimson/40 animate-pulse"
        >
          <Ban className="h-5 w-5 shrink-0" />
          <p className="flex-1 text-sm font-black uppercase tracking-wide leading-snug">{e.ejectionAlert}</p>
          <button
            aria-label="Dismiss"
            onClick={() => e.setEjectionAlert(null)}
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
          <button
            onClick={() => e.setShowKeyboard(true)}
            title="Scoring hotkeys"
            className="fx-btn fx-btn-sm fx-btn-neutral hidden md:inline-flex"
          >
            <Keyboard className="h-4 w-4" /> Hotkeys
          </button>
          <span className="fx-meta truncate">{e.match.venue}</span>
        </div>
      </div>

      {/* Scoreboard */}
      <div className="bg-[color:var(--fenrix-surface-solid)] px-4 pb-4 text-center">
        <div className="flex items-center justify-center gap-4 mt-2">
          <div className="flex-1 text-right">
            <div className="font-bold text-white text-base leading-tight">{e.match.home_team?.name}</div>
            <div className="fx-meta">{e.match.home_team?.short_name}</div>
            {e.isLive && (
              <TimeoutCounter
                value={e.match.home_timeouts_left ?? 5}
                align="right"
                editable={e.showControls || e.canScoreHome}
                onAdjust={(d) => e.adjustTimeout("home", d)}
              />
            )}
          </div>
          <div className="shrink-0">
            <div className="text-4xl font-black text-white tabular-nums">
              {e.match.home_score} <span className="text-zinc-600">–</span> {e.match.away_score}
            </div>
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
                {time ? (
                  <span className="font-mono text-sm font-black text-fenrix-volt">
                    {formatTime(time.clock.elapsed)} {!e.match.clock_running ? "Paused" : time.clock.elapsed >= time.clock.limit ? "Period over" : ""}
                  </span>
                ) : <LiveClock
                  startedAt={e.match.period_start_time ?? e.match.started_at}
                  running={e.match.clock_running}
                  period={e.match.current_period ?? 1}
                  sportSlug={e.sport.slug}
                />}
              </div>
            )}
          </div>
          <div className="flex-1 text-left">
            <div className="font-bold text-white text-base leading-tight">{e.match.away_team?.name}</div>
            <div className="fx-meta">{e.match.away_team?.short_name}</div>
            {e.isLive && (
              <TimeoutCounter
                value={e.match.away_timeouts_left ?? 5}
                align="left"
                editable={e.showControls || e.canScoreAway}
                onAdjust={(d) => e.adjustTimeout("away", d)}
              />
            )}
          </div>
        </div>

        {e.periodScores.length > 0 && (
          <div className="flex justify-center gap-2 mt-3 flex-wrap">
            {e.periodScores.map((q) => (
              <div key={q.period} className="flex items-center gap-2 rounded-lg bg-white/5 border border-[color:var(--fenrix-line)] px-2.5 py-1">
                <span className="fx-label-sm">{q.label}</span>
                <span aria-hidden className="fx-dot" />
                <span className="text-xs font-bold tabular-nums text-zinc-200">{q.home}–{q.away}</span>
              </div>
            ))}
          </div>
        )}

        {e.showControls && e.match.status === "scheduled" && (
          <div className="mt-4 space-y-2">
            {e.selection.failed && <LineupRetry loading={e.selection.loading} reload={e.selection.reload} />}
            <p className="fx-meta">{e.openingReady ? "Check starting fives before tipoff" : "Select five active players per team to start"}</p>
            {(["home", "away"] as const).map(side => {
              const roster = side === "home" ? e.homePlayers : e.awayPlayers;
              return (
                <button key={side} onClick={() => e.setSubSide(side)} disabled={e.saving || e.coachSides?.[side]}
                  className="flex w-full items-center justify-between gap-2 rounded-xl bg-white/5 p-3 text-xs font-bold">
                  <span>{(side === "home" ? e.match.home_team : e.match.away_team)?.short_name} · {e.coachSides?.[side] ? "Coach lineup" : "Edit five"}</span>
                  <span className="text-fenrix-volt">{e.onCourt[side].map(id =>
                    "#" + (roster.find(p => p.id === id)?.jersey_number ?? "?")).join("  ") || "Select starters"}</span>
                </button>
              );
            })}
          </div>
        )}
        {e.match.status === "live" && !e.saving && !time && (
          <p className="mt-2 text-xs text-amber-300">Player minutes unavailable. Check the quarter start and refresh.</p>
        )}
        {/* Game controls — official / full only */}
        {e.showControls && (
        <div className="flex flex-wrap justify-center gap-3 mt-4">
          {e.match.status === "scheduled" && (
            <button onClick={e.startMatch} disabled={e.saving || !e.openingReady} className="fx-btn fx-btn-lg fx-btn-volt">
              <Play className="h-4 w-4" /> Start Match
            </button>
          )}
          {e.match.status === "live" && (
            <>
              {time && time.clock.elapsed < time.clock.limit && (
                <button onClick={e.toggleClock} disabled={e.saving} className="fx-btn fx-btn-md fx-btn-volt">
                  {e.match.clock_running ? "Pause clock" : "Resume clock"}
                </button>
              )}
              {(() => {
                const isEndMatch =
                  (e.match.current_period ?? 0) >= e.sportPeriodsCount &&
                  e.match.home_score !== e.match.away_score;
                return (
                  <button onClick={e.endPeriod} disabled={e.saving} className="fx-btn fx-btn-md fx-btn-amber">
                    {isEndMatch ? <Square className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {isEndMatch ? "End Match" : "End Period"}
                  </button>
                );
              })()}
              {e.orderedEvents.length > 0 && (
                <button onClick={e.undoLast} disabled={e.saving} className="fx-btn fx-btn-md fx-btn-neutral">
                  <Undo2 className="h-4 w-4" /> Undo
                </button>
              )}
            </>
          )}
          {e.match.status === "halftime" && (
            e.isBasketballTiedAtEnd ? (
              <button onClick={e.startNextPeriod} disabled={e.saving} className="fx-btn fx-btn-lg fx-btn-amber animate-pulse">
                <Play className="h-4 w-4" /> Start {e.nextPeriodLabel} (Tied)
              </button>
            ) : (
              <button onClick={e.startNextPeriod} disabled={e.saving} className="fx-btn fx-btn-lg fx-btn-volt">
                <Play className="h-4 w-4" /> Start {e.nextPeriodLabel}
              </button>
            )
          )}
        </div>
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

      {/* Event buttons — only shown when live */}
      {e.match.status === "live" && (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {/* Basketball 3-column courtside HUD (per visible side) */}
          {e.visibleSides.length > 0 && (
            <div className={`grid gap-3 ${e.visibleSides.length === 2 ? "md:grid-cols-2" : ""}`}>
              {e.visibleSides.map((side) => (
                <BasketballHud
                  key={side}
                  side={side}
                  team={side === "home" ? e.match.home_team! : e.match.away_team!}
                  roster={side === "home" ? e.homePlayers : e.awayPlayers}
                  onCourtIds={e.onCourt[side]}
                  totals={time?.totals}
                  personalFouls={e.personalFouls}
                  ejectedIds={e.ejectedIds}
                  saving={e.saving}
                  flashKey={e.flashKey}
                  onShot={e.startShot}
                  onMetric={e.startMetric}
                  onOpenSub={() => e.setSubSide(side)}
                />
              ))}
            </div>
          )}

          {/* Event log */}
          <Section label="Event Log">
            <EventLog events={e.orderedEvents} sport={e.sport} onSelectEvent={event => { if (!event.event_type.startsWith("quarter_")) e.setEditingEvent(event); }} />
          </Section>

          {/* Chaos engineering panel — development builds only */}
          {process.env.NODE_ENV === "development" && <ChaosMonkey />}
        </div>
      )}

      {/* Halftime — show event log */}
      {e.match.status === "halftime" && (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {e.isBasketballTiedAtEnd && (
            <div className="fx-surface border-amber-400/40 bg-amber-400/[0.07] p-5 max-w-md mx-auto text-center">
              {/* Single leading glyph. The flanking pair of Zap icons was the
                  only mirrored-icon heading in the app. */}
              <div className="mb-2 flex items-center justify-center gap-2 fx-label text-amber-300">
                <Zap className="h-4 w-4" /> Overtime Required
              </div>
              <p className="fx-meta text-zinc-300 mb-4 leading-relaxed">
                {e.match.current_period === 4 ? "Regulation" : `OT${(e.match.current_period ?? 4) - 4}`} ended in a tie ({e.match.home_score} – {e.match.away_score}).
                Start the next overtime period to determine a winner.
              </p>
              <button onClick={e.startNextPeriod} disabled={e.saving} className="fx-btn fx-btn-lg fx-btn-amber w-full">
                <Play className="h-4 w-4" /> Start {e.nextPeriodLabel}
              </button>
            </div>
          )}
          <Section label={`${e.periodLabel()} Events`}>
            <EventLog events={e.orderedEvents} sport={e.sport} onSelectEvent={event => { if (!event.event_type.startsWith("quarter_")) e.setEditingEvent(event); }} />
          </Section>
        </div>
      )}

      {/* Hotkey settings / help panel */}
      {e.showKeyboard && (
        <KeyboardHelp
          keymap={e.keymap}
          onChange={e.setKeymap}
          onClose={() => e.setShowKeyboard(false)}
          homeShort={e.match.home_team?.short_name ?? "Home"}
          awayShort={e.match.away_team?.short_name ?? "Away"}
        />
      )}

      {/* Shot-value picker — opened by the Shot hotkey (Q/A). Pick 2 or 3. */}
      {e.pendingShotSide && (
        <PickerShell
          title={`Shot — ${e.pendingShotSide === "home" ? e.match.home_team?.short_name : e.match.away_team?.short_name}`}
          hint={`press ${e.keymap.shot_2 || "2"} / ${e.keymap.shot_3 || "3"}`}
          onCancel={() => e.setPendingShotSide(null)}
        >
          {(["points_2", "points_3"] as const).map((slug) => {
            const et = e.sportEventTypes.find((x) => x.type === slug);
            if (!et) return null;
            const teamId = e.pendingShotSide === "home" ? e.match.home_team_id : e.match.away_team_id;
            return (
              <PickerOption
                key={slug}
                onClick={() => {
                  e.handleEventButton(et, teamId, e.pendingShotSide!);
                  e.setPendingShotSide(null);
                }}
              >
                <span className="text-lg font-black">{et.label}</span>
              </PickerOption>
            );
          })}
        </PickerShell>
      )}

      {/* Attempt funnel step 1 — Made or Missed, for every basketball shot. */}
      {e.shotFunnel && (
        <ShotOutcomePicker
          title={`${e.shotFunnel.kind === "ft" ? "Free Throw" : `${e.shotFunnel.kind}PT`} — ${
            e.shotFunnel.side === "home" ? e.match.home_team?.short_name : e.match.away_team?.short_name
          }`}
          madeHint={e.shotFunnel.kind === "ft" ? "Then pick the shooter" : "Then tap the spot, shooter + assist"}
          missHint={e.shotFunnel.kind === "ft" ? "Then pick the shooter" : "Then tap the spot, then the shooter"}
          madeKey={e.keymap.made || "m"}
          missKey={e.keymap.miss || "x"}
          onResolve={e.resolveShotOutcome}
          onCancel={() => e.setShotFunnel(null)}
        />
      )}

      {/* Attempt funnel step 2 (2PT/3PT only) — where on the floor. */}
      {e.zoneAwaiting && (
        <PickerShell
          title={`${e.zoneAwaiting.isMissed ? "Missed" : "Made"} — where from?`}
          hint="Enter = skip"
          onCancel={() => e.setZoneAwaiting(null)}
        >
          <ZonePicker onSelect={e.resolveZone} onSkip={() => e.resolveZone(undefined)} />
        </PickerShell>
      )}

      {/* Player picker modal — scopes to the on-court 5 (minus ejected) */}
      {e.pending && (
        <PlayerPicker
          players={(() => {
            const roster = e.pending!.side === "home" ? e.homePlayers : e.awayPlayers;
            const oc = e.onCourt[e.pending!.side];
            return courtPlayers(roster, oc, e.ejectedIds);
          })()}
          teamName={e.pending!.side === "home" ? (e.match.home_team?.name ?? "") : (e.match.away_team?.name ?? "")}
          eventLabel={e.pending!.eventType.label}
          onSelect={(player) => {
            if (e.pending!.eventType.type === "points_2" || e.pending!.eventType.type === "points_3") {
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

            e.logEvent(e.pending!.eventType, e.pending!.teamId, player, null, e.pending!.zone);
            e.setPending(null);
          }}
          onCancel={() => e.setPending(null)}
        />
      )}

      {/* Captaincy handover is football-only (see engine comment) — basketball
          keeps captain/vice-captain as standing squad roles, so nominationSide
          is always null here. */}

      {/* Assist picker modal placed inside main layout flow */}
      {e.pendingAssist && (
        <AssistPicker
          players={(() => {
            const roster = e.pendingAssist!.side === "home" ? e.homePlayers : e.awayPlayers;
            const oc = e.onCourt[e.pendingAssist!.side];
            return courtPlayers(roster, oc, e.ejectedIds);
          })()}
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
          // sheet only ever asks WHO assisted. Dismissing here must only ever
          // mean "no assist," never "undo the score."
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

      {/* Substitution sheet — set the on-court 5 */}
      {e.subSide && (
        <SubstitutionSheet
          teamName={e.subSide === "home" ? (e.match.home_team?.name ?? "Home") : (e.match.away_team?.name ?? "Away")}
          roster={(e.subSide === "home" ? e.homePlayers : e.awayPlayers).filter((p) => e.eligibleStarter(p))}
          onCourtIds={e.onCourt[e.subSide]}
          totals={time?.totals}
          personalFouls={e.personalFouls}
          ejectedIds={e.ejectedIds}
          onDone={(five) => e.commitSub(e.subSide!, five)}
          onClose={() => e.setSubSide(null)}
        />
      )}
    </div>
  );
}

/** Header timeout tracker — "TO left [X]" with +/- controls. */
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
  totals,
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
  totals?: Map<string, number>;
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
    roster.filter(p => onCourtIds.includes(p.id) && !ejectedIds.has(p.id))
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
      disabled={saving || !onCourt.length}
      onClick={() => onShot(kind, side)}
      className={`fx-btn h-full min-h-[7rem] w-full rounded-2xl border text-2xl font-black tracking-tight ${
        flashKey === `shot-${side}-${kind}` ? FLASH : SHOT
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="fx-surface min-w-0 p-3 space-y-3">
      <p className="flex items-center justify-between gap-2">
        <span className="truncate text-base font-black">{team.name}</span>
        <span className={`fx-label-sm ${side === "home" ? "text-fenrix-volt" : "text-cyan-300"}`}>{side}</span>
      </p>

      <div className="grid grid-cols-[1fr_1.6fr_1fr] gap-2">
        {/* Left — 2PT */}
        {shotBtn("2", "2PT")}

        {/* Center — Free Throw + 2×3 metrics */}
        <div className="space-y-2">
          <button
            disabled={saving || !onCourt.length}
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
          disabled={saving}
          aria-label="Substitution"
          className="fx-btn h-14 w-14 shrink-0 rounded-xl border border-fenrix-volt/40 bg-fenrix-volt/15 text-fenrix-volt hover:bg-fenrix-volt/25"
        >
          <RefreshCw className="h-5 w-5" />
        </button>
        {onCourt.map((p) => (
          <div key={p.id} className="min-h-16 w-14 shrink-0 grid content-center rounded-xl bg-white/5 border border-[color:var(--fenrix-line)] px-1 text-center">
            <div className="text-sm font-black text-white tabular-nums leading-none">#{p.jersey_number ?? "?"}</div>
            <div className="mt-1 text-[9px] font-bold text-zinc-400 truncate">{p.name.split(" ").slice(-1)[0]}</div>
            {totals && <div className="text-[11px] font-bold tabular-nums text-fenrix-volt">{formatTime(totals.get(p.id) ?? 0)}</div>}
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
  totals,
  personalFouls,
  ejectedIds,
  onDone,
  onClose,
}: {
  teamName: string;
  roster: Player[];
  onCourtIds: string[];
  totals?: Map<string, number>;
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
                  {totals && <span className="tabular-nums">{formatTime(totals.get(p.id) ?? 0)} · </span>}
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
