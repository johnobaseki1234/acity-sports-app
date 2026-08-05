"use client";

import { useMemo } from "react";
import { Ban, ClipboardList } from "lucide-react";
import type { MatchEvent, MatchLineup, Player, Sport, Team } from "@/lib/supabase/types";
import { reconcileMatchEvents } from "@/lib/stats/reconciliation";
import { CaptainBadge } from "@/components/ui/CaptainBadge";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { normalizeRowSpacing, toFullPitch } from "@/components/matches/lineupGeometry";

type Props = {
  homeTeam?: Team;
  awayTeam?: Team;
  /** Submitted lineup rows for both teams (drafts never reach the client — RLS gates them). */
  lineups: MatchLineup[];
  /** Full active roster for both teams — the bench is everyone not on the field. */
  roster: Player[];
  /** Live match events — drives sub/card/goal badges in real time. */
  events: MatchEvent[];
  sport: Sport;
  /** Tap a player marker → live telemetry bottom sheet. */
  onSelectPlayer?: (player: Player) => void;
};

/* ── Live per-player event overlays ─────────────────────────────────── */

type PlayerBadges = {
  yellow: boolean;
  red: boolean;
  goals: number;
  subOn: boolean;
  subOff: boolean;
  /** Basketball: 2 technical fouls in THIS match. Match-scoped, not a player flag. */
  ejected: boolean;
};

const EMPTY_BADGES: PlayerBadges = { yellow: false, red: false, goals: 0, subOn: false, subOff: false, ejected: false };

const FOOTBALL_GOAL_TYPES = new Set(["goal", "penalty_scored"]);
const BASKETBALL_GOAL_TYPES = new Set(["points_2", "points_3", "free_throw_made"]);

function playerOutId(ev: MatchEvent): string | null {
  const out = (ev.details as { player_out_id?: string } | null)?.player_out_id;
  return typeof out === "string" ? out : null;
}

function computeBadges(events: MatchEvent[], isFootball: boolean): Map<string, PlayerBadges> {
  const map = new Map<string, PlayerBadges>();
  const get = (id: string) => {
    let b = map.get(id);
    if (!b) {
      b = { ...EMPTY_BADGES };
      map.set(id, b);
    }
    return b;
  };
  const goalTypes = isFootball ? FOOTBALL_GOAL_TYPES : BASKETBALL_GOAL_TYPES;
  let yellowCounts: Map<string, number> | null = null;
  let techCounts: Map<string, number> | null = null;

  for (const ev of events) {
    if (ev.voided_at) continue;
    if (ev.event_type === "substitution") {
      if (ev.player_id) get(ev.player_id).subOn = true;
      const out = playerOutId(ev);
      if (out) get(out).subOff = true;
      continue;
    }
    if (!ev.player_id) continue;
    if (ev.event_type === "technical_foul") {
      techCounts ??= new Map();
      const n = (techCounts.get(ev.player_id) ?? 0) + 1;
      techCounts.set(ev.player_id, n);
      if (n >= 2) get(ev.player_id).ejected = true;
    } else if (ev.event_type === "yellow_card") {
      yellowCounts ??= new Map();
      const n = (yellowCounts.get(ev.player_id) ?? 0) + 1;
      yellowCounts.set(ev.player_id, n);
      const b = get(ev.player_id);
      // Second yellow escalates to a red badge (replaces the yellow).
      if (n >= 2) { b.red = true; b.yellow = false; }
      else if (!b.red) b.yellow = true;
    } else if (ev.event_type === "red_card") {
      const b = get(ev.player_id);
      b.red = true;
      b.yellow = false;
    } else if (goalTypes.has(ev.event_type)) {
      get(ev.player_id).goals++;
    }
  }
  return map;
}

/* ── Formation geometry ─────────────────────────────────────────────── */

/** Position-group fallback rows (per-team canvas coords) for legacy rows without x/y. */
const FOOTBALL_GROUP_Y: { test: RegExp; y: number }[] = [
  { test: /GK|goal/i, y: 88 },
  { test: /CB|LB|RB|WB|DF|DEF/i, y: 70 },
  { test: /CDM|CM|CAM|LM|RM|MF|MID/i, y: 45 },
  { test: /ST|CF|FW|LW|RW|ATT|WING/i, y: 18 },
];

const BASKETBALL_SPOTS: Record<string, { x: number; y: number }> = {
  pg: { x: 50, y: 78 },
  sg: { x: 20, y: 60 },
  sf: { x: 80, y: 60 },
  pf: { x: 35, y: 35 },
  c: { x: 65, y: 25 },
};

type FieldPlayer = {
  player: Player;
  x: number; // full-pitch percentage
  y: number;
  label: string | null;
  side: "home" | "away";
};

/**
 * Resolves each starter to a full-pitch coordinate. Stored x/y wins; rows
 * without one are auto-gridded by position group so pre-phase-l lineups
 * still render sensibly.
 */
function placeStarters(
  rows: MatchLineup[],
  rosterById: Map<string, Player>,
  side: "home" | "away",
  isFootball: boolean
): FieldPlayer[] {
  const placed: { row: MatchLineup; x: number; y: number }[] = [];
  const unplaced: MatchLineup[] = [];

  for (const row of rows) {
    if (row.x != null && row.y != null) placed.push({ row, x: row.x, y: row.y });
    else unplaced.push(row);
  }

  if (unplaced.length > 0) {
    if (isFootball) {
      // Bucket by position group, spread each bucket evenly across the width.
      const buckets = new Map<number, MatchLineup[]>();
      for (const row of unplaced) {
        const pos = row.position_in_formation ?? row.slot_id ?? row.player?.position ?? "";
        const group = FOOTBALL_GROUP_Y.find((g) => g.test.test(pos));
        const y = group?.y ?? 45;
        buckets.set(y, [...(buckets.get(y) ?? []), row]);
      }
      for (const [y, bucket] of buckets) {
        bucket.forEach((row, i) => placed.push({ row, x: (100 * (i + 1)) / (bucket.length + 1), y }));
      }
    } else {
      unplaced.forEach((row, i) => {
        const key = (row.slot_id ?? row.position_in_formation ?? row.player?.position ?? "").toLowerCase();
        const spot = BASKETBALL_SPOTS[key] ?? { x: (100 * (i + 1)) / (unplaced.length + 1), y: 50 };
        placed.push({ row, x: spot.x, y: spot.y });
      });
    }
  }

  // Football stacks four rows into half a pitch, so even spacing is what keeps
  // the phone layout readable. Basketball's five spots are already sparse.
  const spaced = isFootball ? normalizeRowSpacing(placed) : placed;

  return spaced.flatMap(({ row, x, y }) => {
    const player = row.player ?? rosterById.get(row.player_id);
    if (!player) return [];
    const full = toFullPitch(x, y, side);
    return [{ player, x: full.x, y: full.y, label: row.position_in_formation ?? row.slot_id?.toUpperCase() ?? null, side }];
  });
}

/**
 * Replays substitution events chronologically: the player coming on takes the
 * vacated slot on the pitch, the player going off drops to the bench.
 */
function applySubstitutions(
  starters: FieldPlayer[],
  events: MatchEvent[],
  teamId: string,
  rosterById: Map<string, Player>,
  isFootball: boolean
): FieldPlayer[] {
  const onField = [...starters];
  // Football substitutions are one-way, so anyone withdrawn stays withdrawn —
  // a later row naming them as coming on is ignored rather than putting them
  // back on the pitch.
  const withdrawn = new Set<string>();
  const chronological = reconcileMatchEvents(events, "asc");
  for (const ev of chronological) {
    if (ev.voided_at || ev.event_type !== "substitution" || ev.team_id !== teamId) continue;
    const inId = ev.player_id;
    const outId = playerOutId(ev);
    if (!inId || !outId) continue; // legacy single-player subs: badge only, no slot swap
    if (isFootball && withdrawn.has(inId)) continue;
    const slotIdx = onField.findIndex((f) => f.player.id === outId);
    const incoming = ev.player?.id === inId ? ev.player : rosterById.get(inId);
    if (slotIdx === -1 || !incoming) continue;
    const vacated = onField[slotIdx];
    onField[slotIdx] = { ...vacated, player: incoming };
    withdrawn.add(outId);
  }
  return onField;
}

/**
 * An ejected player cannot be on the floor. The scorer console clears them from
 * its local on-court five without writing an event, so the public view has to
 * derive this from the ledger itself or it keeps showing them as playing.
 */
function removeEjected(field: FieldPlayer[], badges: Map<string, PlayerBadges>): FieldPlayer[] {
  return field.filter((f) => !badges.get(f.player.id)?.ejected);
}

/* ── Component ──────────────────────────────────────────────────────── */

export function MatchLineups({ homeTeam, awayTeam, lineups, roster, events, sport, onSelectPlayer }: Props) {
  const isFootball = sport.slug === "football";
  const isBasketball = sport.slug === "basketball";

  const rosterById = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster]);
  const badges = useMemo(() => computeBadges(events, isFootball), [events, isFootball]);

  const homeRows = useMemo(
    () => lineups.filter((l) => l.team_id === homeTeam?.id && l.is_starter),
    [lineups, homeTeam?.id]
  );
  const awayRows = useMemo(
    () => lineups.filter((l) => l.team_id === awayTeam?.id && l.is_starter),
    [lineups, awayTeam?.id]
  );

  const homeField = useMemo(() => {
    if (!homeTeam || homeRows.length === 0) return [];
    const placed = applySubstitutions(placeStarters(homeRows, rosterById, "home", isFootball), events, homeTeam.id, rosterById, isFootball);
    return removeEjected(placed, badges);
  }, [homeRows, rosterById, isFootball, events, homeTeam, badges]);

  const awayField = useMemo(() => {
    if (!awayTeam || awayRows.length === 0) return [];
    const placed = applySubstitutions(placeStarters(awayRows, rosterById, "away", isFootball), events, awayTeam.id, rosterById, isFootball);
    return removeEjected(placed, badges);
  }, [awayRows, rosterById, isFootball, events, awayTeam, badges]);

  if (homeRows.length === 0 && awayRows.length === 0) {
    return (
      <div className="rounded-3xl border border-white/10 bg-zinc-900/70 py-14 text-center">
        <ClipboardList className="h-9 w-9 text-zinc-700 mx-auto mb-3" />
        <p className="font-semibold text-zinc-500">Lineups not announced yet</p>
        <p className="text-sm text-zinc-600 mt-1">Starting lineups appear here once each team submits.</p>
      </div>
    );
  }

  // Sports without a tactical builder (volleyball) keep the simple list.
  if (!isFootball && !isBasketball) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SimpleColumn team={homeTeam} rows={homeRows} />
        <SimpleColumn team={awayTeam} rows={awayRows} />
      </div>
    );
  }

  const onFieldIds = new Set([...homeField, ...awayField].map((f) => f.player.id));
  const benchFor = (teamId?: string) =>
    roster
      .filter((p) => p.team_id === teamId && !onFieldIds.has(p.id))
      .sort((a, b) => {
        // Ejected first, then players who were subbed off — both were part of
        // the action, and an ejection is the more consequential status.
        const rank = (id: string) => {
          const b = badges.get(id);
          return b?.ejected ? 0 : b?.subOff ? 1 : 2;
        };
        return rank(a.id) - rank(b.id) || (a.jersey_number ?? 99) - (b.jersey_number ?? 99);
      });

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-white/10 bg-fenrix-charcoal overflow-hidden">
        {/* Away banner (defends the top goal) */}
        <TeamBanner team={awayTeam} submitted={awayRows.length > 0} />

        {/* Pitch proportions are responsive rather than fixed: a 2:3 field is
            ~540px tall on a 360px phone, which pushed most of an 11-a-side XI
            below the fold. Phones get a shorter field (both XIs visible in
            roughly one screen); wider viewports relax back toward true pitch
            proportions. min-height keeps the rows from colliding at 320px. */}
        <div className="relative mx-auto w-full max-w-2xl aspect-[9/11] min-h-[460px] sm:aspect-[3/4] md:aspect-[2/3]">
          {isFootball ? <FootballPitchSvg /> : <BasketballCourtSvg />}

          {awayRows.length === 0 && <MissingLineup team={awayTeam} half="top" />}
          {homeRows.length === 0 && <MissingLineup team={homeTeam} half="bottom" />}

          {[...awayField, ...homeField].map((fp) => (
            <PlayerMarker
              key={fp.player.id}
              fieldPlayer={fp}
              team={fp.side === "home" ? homeTeam : awayTeam}
              badges={badges.get(fp.player.id) ?? EMPTY_BADGES}
              isFootball={isFootball}
              onSelect={onSelectPlayer}
            />
          ))}
        </div>

        {/* Home banner (defends the bottom goal) */}
        <TeamBanner team={homeTeam} submitted={homeRows.length > 0} bottom />
      </div>

      {/* Bench rows */}
      {awayRows.length > 0 && (
        <BenchRow team={awayTeam} players={benchFor(awayTeam?.id)} badges={badges} isFootball={isFootball} onSelect={onSelectPlayer} />
      )}
      {homeRows.length > 0 && (
        <BenchRow team={homeTeam} players={benchFor(homeTeam?.id)} badges={badges} isFootball={isFootball} onSelect={onSelectPlayer} />
      )}
    </div>
  );
}

/* ── Field backgrounds ──────────────────────────────────────────────── */

function FootballPitchSvg() {
  return (
    <svg
      viewBox="0 0 100 150"
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full"
      aria-hidden
    >
      <defs>
        <linearGradient id="pitchGrass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#14532d" />
          <stop offset="50%" stopColor="#166534" />
          <stop offset="100%" stopColor="#14532d" />
        </linearGradient>
      </defs>
      <rect width="100" height="150" fill="url(#pitchGrass)" />
      {/* Mowing stripes */}
      {Array.from({ length: 5 }, (_, i) => (
        <rect key={i} y={i * 30} width="100" height="15" fill="#ffffff" opacity="0.03" />
      ))}
      <g stroke="#ffffff" strokeOpacity="0.4" strokeWidth="0.6" fill="none" vectorEffect="non-scaling-stroke">
        <rect x="2" y="2" width="96" height="146" />
        <line x1="2" y1="75" x2="98" y2="75" />
        <circle cx="50" cy="75" r="12" />
        {/* Top penalty area + six-yard box */}
        <rect x="22" y="2" width="56" height="18" />
        <rect x="36" y="2" width="28" height="7" />
        <path d="M 40 20 A 11 11 0 0 0 60 20" />
        {/* Bottom penalty area + six-yard box */}
        <rect x="22" y="130" width="56" height="18" />
        <rect x="36" y="141" width="28" height="7" />
        <path d="M 40 130 A 11 11 0 0 1 60 130" />
      </g>
      <g fill="#ffffff" fillOpacity="0.4">
        <circle cx="50" cy="75" r="0.8" />
        <circle cx="50" cy="13" r="0.8" />
        <circle cx="50" cy="137" r="0.8" />
      </g>
      {/* Goals — frame sits behind each goal line, where the keepers stand */}
      <g stroke="#ffffff" strokeOpacity="0.85" strokeWidth="0.5" fill="#ffffff" fillOpacity="0.06">
        <rect x="41" y="0.4" width="18" height="1.6" />
        <rect x="41" y="148" width="18" height="1.6" />
      </g>
      <g stroke="#ffffff" strokeOpacity="0.3" strokeWidth="0.18">
        {Array.from({ length: 8 }, (_, i) => {
          const gx = 43 + i * 2;
          return (
            <g key={i}>
              <line x1={gx} y1="0.4" x2={gx} y2="2" />
              <line x1={gx} y1="148" x2={gx} y2="149.6" />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

function BasketballCourtSvg() {
  return (
    <svg
      viewBox="0 0 100 150"
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full"
      aria-hidden
    >
      <defs>
        <linearGradient id="courtWood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#18181b" />
          <stop offset="50%" stopColor="#1f2023" />
          <stop offset="100%" stopColor="#18181b" />
        </linearGradient>
      </defs>
      <rect width="100" height="150" fill="url(#courtWood)" />
      <g stroke="#f97316" strokeOpacity="0.55" strokeWidth="0.6" fill="none" vectorEffect="non-scaling-stroke">
        <rect x="2" y="2" width="96" height="146" />
        <line x1="2" y1="75" x2="98" y2="75" />
        <circle cx="50" cy="75" r="11" />
        {/* Top key + free-throw circle */}
        <rect x="36" y="2" width="28" height="26" />
        <circle cx="50" cy="28" r="9" />
        {/* Top 3pt arc */}
        <path d="M 8 2 L 8 16 A 42 42 0 0 0 92 16 L 92 2" />
        {/* Bottom key + free-throw circle */}
        <rect x="36" y="122" width="28" height="26" />
        <circle cx="50" cy="122" r="9" />
        {/* Bottom 3pt arc */}
        <path d="M 8 148 L 8 134 A 42 42 0 0 1 92 134 L 92 148" />
      </g>
      {/* Hoops */}
      <g stroke="#f97316" strokeWidth="0.8" fill="none">
        <circle cx="50" cy="7.5" r="1.6" />
        <circle cx="50" cy="142.5" r="1.6" />
      </g>
    </svg>
  );
}

/* ── Markers, banners, bench ────────────────────────────────────────── */

function badgeEmoji(isFootball: boolean) {
  return isFootball ? "⚽" : "🏀";
}

function PlayerMarker({
  fieldPlayer,
  team,
  badges,
  isFootball,
  onSelect,
}: {
  fieldPlayer: FieldPlayer;
  team?: Team;
  badges: PlayerBadges;
  isFootball: boolean;
  onSelect?: (player: Player) => void;
}) {
  const { player, x, y, label } = fieldPlayer;
  const color = team?.primary_color ?? "#3f3f46";

  return (
    <button
      onClick={onSelect ? () => onSelect(player) : undefined}
      style={{ left: `${x}%`, top: `${y}%` }}
      className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center z-10 focus:outline-none ${
        onSelect ? "cursor-pointer active:scale-95 transition-transform" : "cursor-default"
      }`}
      aria-label={`${player.name}${label ? `, ${label}` : ""}, number ${player.jersey_number}`}
    >
      {/* Markers are deliberately small: an 11-a-side XI stacks four rows per
          team on one pitch, and anything larger turns the phone view into
          constant scrolling. */}
      <span className="relative block">
        {player.photo_url ? (
          <>
            <span
              className="relative block h-7 w-7 sm:h-10 sm:w-10 rounded-full overflow-hidden bg-zinc-800 border-2 shadow-lg"
              style={{ borderColor: color }}
            >
              <RemoteImage src={player.photo_url} alt="" className="object-cover" sizes="40px" />
            </span>
            {/* A photo would otherwise hide the shirt number, so it rides
                along as a chip rather than being lost. */}
            <span
              className="absolute -bottom-1 -left-1 grid h-3.5 w-3.5 sm:h-4 sm:w-4 place-items-center rounded-full border border-black/40 text-[7px] sm:text-[8px] font-black leading-none text-white tabular-nums shadow"
              style={{ background: color }}
            >
              {player.jersey_number}
            </span>
          </>
        ) : (
          <span
            className="grid h-7 w-7 sm:h-10 sm:w-10 place-items-center rounded-full text-[10px] sm:text-xs font-black text-white border-2 border-white/30 shadow-lg tabular-nums"
            style={{ background: color }}
          >
            {player.jersey_number}
          </span>
        )}

        {/* Goal badge — football only. Basketball scoring is far too frequent
            for a per-player marker to mean anything at a glance. */}
        {isFootball && badges.goals > 0 && (
          <span className="absolute -top-1 -right-1.5 grid place-items-center min-w-[14px] h-3.5 px-0.5 rounded-full bg-black/85 border border-white/20 text-[8px] leading-none shadow">
            {badgeEmoji(isFootball)}
            {badges.goals > 1 && <span className="text-white font-black text-[7px]">{badges.goals}</span>}
          </span>
        )}

        {/* Card badge — top left */}
        {(badges.yellow || badges.red) && (
          <span
            className={`absolute -top-1 -left-1 h-3 w-2 rounded-[2px] shadow border border-black/40 ${
              badges.red ? "bg-fenrix-crimson" : "bg-yellow-400"
            }`}
          />
        )}

        {/* Ejected — the one in-game status worth flagging in basketball. */}
        {badges.ejected && (
          <span className="absolute -top-1 -left-1 grid place-items-center h-3.5 w-3.5 rounded-full bg-fenrix-crimson text-white shadow border border-black/40">
            <Ban className="h-2 w-2" strokeWidth={3} />
          </span>
        )}

        {/* Subbed-on badge — football only. Basketball rotates constantly, so an
            arrow on half the court is noise rather than information. */}
        {isFootball && badges.subOn && (
          <span className="absolute -bottom-0.5 -right-1.5 grid place-items-center h-3.5 w-3.5 rounded-full bg-emerald-500 text-black text-[8px] font-black leading-none shadow border border-black/30">
            ↑
          </span>
        )}
      </span>

      {/* Name and position sit on one tight stack so each marker occupies as
          little vertical room as possible. */}
      <span className="mt-0.5 max-w-[58px] sm:max-w-[88px] truncate rounded bg-black/75 px-1 py-px text-[8px] sm:text-[10px] font-bold text-white backdrop-blur-sm border border-white/10 leading-tight">
        {player.name}
        <CaptainBadge role={player.squad_role} />
      </span>
      {label && (
        <span className="text-[7px] sm:text-[8px] font-black uppercase tracking-wider text-white/70 drop-shadow">
          {label}
        </span>
      )}
    </button>
  );
}

function TeamBanner({ team, submitted, bottom }: { team?: Team; submitted: boolean; bottom?: boolean }) {
  const color = team?.primary_color ?? "#3f3f46";
  return (
    <div
      className={`flex items-center gap-2.5 px-4 py-2.5 ${bottom ? "border-t" : "border-b"} border-white/10`}
      style={{ background: `${color}1f` }}
    >
      {team?.logo_url ? (
        <div className="relative h-7 w-7 shrink-0 rounded-lg overflow-hidden bg-white/5 border border-white/10">
          <RemoteImage src={team.logo_url} alt="" className="object-contain" sizes="28px" />
        </div>
      ) : (
        <span
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[9px] font-black text-white"
          style={{ background: color }}
        >
          {team?.short_name?.slice(0, 3).toUpperCase()}
        </span>
      )}
      <p className="text-sm font-black text-white truncate flex-1">{team?.name ?? "Team"}</p>
      <span
        className="text-[9px] font-black uppercase tracking-wider rounded-md px-2 py-0.5 border"
        style={
          submitted
            ? { color, borderColor: `${color}55`, background: `${color}14` }
            : { color: "#71717a", borderColor: "#3f3f46", background: "transparent" }
        }
      >
        {submitted ? "Starting Lineup" : "Not Submitted"}
      </span>
    </div>
  );
}

function MissingLineup({ team, half }: { team?: Team; half: "top" | "bottom" }) {
  const color = team?.primary_color ?? "#71717a";
  return (
    <div
      className={`absolute inset-x-0 ${half === "top" ? "top-0" : "bottom-0"} h-1/2 grid place-items-center z-10`}
    >
      <div
        className="rounded-2xl border px-5 py-3 text-center backdrop-blur-sm bg-black/50"
        style={{ borderColor: `${color}66` }}
      >
        <p className="text-sm font-black" style={{ color }}>
          Lineup not set
        </p>
        <p className="text-[10px] text-zinc-400 mt-0.5">{team?.name ?? "Team"} hasn&apos;t submitted yet</p>
      </div>
    </div>
  );
}

function BenchRow({
  team,
  players,
  badges,
  isFootball,
  onSelect,
}: {
  team?: Team;
  players: Player[];
  badges: Map<string, PlayerBadges>;
  isFootball: boolean;
  onSelect?: (player: Player) => void;
}) {
  const color = team?.primary_color ?? "#3f3f46";
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
      <div className="flex items-center gap-2 px-4 pt-3">
        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
        <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
          Bench · {team?.short_name ?? "Team"}
        </p>
      </div>
      {players.length === 0 ? (
        <p className="px-4 py-3 text-xs text-zinc-600">No substitutes listed.</p>
      ) : (
        <div className="flex gap-3 overflow-x-auto px-4 py-3">
          {players.map((p) => {
            const b = badges.get(p.id) ?? EMPTY_BADGES;
            return (
              <button
                key={p.id}
                onClick={onSelect ? () => onSelect(p) : undefined}
                className={`flex flex-col items-center shrink-0 w-14 ${onSelect ? "cursor-pointer active:scale-95 transition-transform" : "cursor-default"}`}
                aria-label={p.name}
              >
                <span className="relative block">
                  {p.photo_url ? (
                    <span
                      className="relative block h-9 w-9 rounded-full overflow-hidden bg-zinc-800 border-2"
                      style={{ borderColor: `${color}88` }}
                    >
                      <RemoteImage src={p.photo_url} alt="" className="object-cover" sizes="36px" />
                    </span>
                  ) : (
                    <span
                      className="grid h-9 w-9 place-items-center rounded-full text-[10px] font-black text-white border border-white/20 tabular-nums"
                      style={{ background: `${color}cc` }}
                    >
                      {p.jersey_number}
                    </span>
                  )}
                  {isFootball && b.subOff && (
                    <span className="absolute -bottom-0.5 -right-1 grid place-items-center h-4 w-4 rounded-full bg-fenrix-crimson text-white text-[9px] font-black leading-none shadow border border-black/30">
                      ↓
                    </span>
                  )}
                  {isFootball && b.goals > 0 && (
                    <span className="absolute -top-1 -right-1 text-[9px] leading-none">{badgeEmoji(isFootball)}</span>
                  )}
                  {b.ejected && (
                    <span className="absolute -bottom-0.5 -right-1 grid place-items-center h-4 w-4 rounded-full bg-fenrix-crimson text-white shadow border border-black/40">
                      <Ban className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                  )}
                  {(b.yellow || b.red) && (
                    <span
                      className={`absolute -top-0.5 -left-1 h-3 w-2 rounded-[2px] border border-black/40 ${
                        b.red ? "bg-fenrix-crimson" : "bg-yellow-400"
                      }`}
                    />
                  )}
                </span>
                <span className="mt-1 w-full truncate text-center text-[9px] font-semibold text-zinc-400">
                  {p.name.split(" ").slice(-1)[0]}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ── Volleyball fallback (no tactical builder for this sport) ───────── */

function SimpleColumn({ team, rows }: { team?: Team; rows: MatchLineup[] }) {
  const color = team?.primary_color ?? "#3f3f46";
  const sorted = [...rows].sort(
    (a, b) => (b.y ?? 0) - (a.y ?? 0) || (a.jersey_number ?? 99) - (b.jersey_number ?? 99)
  );

  return (
    <div
      className="rounded-3xl border border-white/10 overflow-hidden bg-zinc-900/70"
      style={{ boxShadow: `inset 0 3px 0 0 ${color}` }}
    >
      <div className="flex items-center gap-3 px-4 py-3.5" style={{ background: `${color}22` }}>
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[10px] font-black text-white"
          style={{ background: color }}
        >
          {team?.short_name?.slice(0, 3).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-black text-white truncate">{team?.name ?? "Team"}</p>
          <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color }}>
            Starting Lineup
          </p>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-zinc-500">Not submitted yet.</p>
      ) : (
        <div className="divide-y divide-white/5">
          {sorted.map((row) => (
            <div key={row.id} className="flex items-center gap-3 px-4 py-2.5">
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[11px] font-black text-white tabular-nums"
                style={{ background: color }}
              >
                {row.jersey_number ?? row.player?.jersey_number ?? "–"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-zinc-100 truncate">
                  {row.player?.name ?? "Player"}
                  <CaptainBadge role={row.player?.squad_role} />
                </p>
              </div>
              <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-zinc-500">
                {row.position_in_formation ?? row.slot_id?.toUpperCase() ?? ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
