/**
 * Football appearances and minutes played — pure, derived, no I/O.
 *
 * Fenrix stores no per-player minutes column; both facts are derived from the
 * submitted lineup plus the event ledger, so a voided or corrected
 * substitution self-heals the same way the score and armband already do.
 *
 * Appearance rules:
 *   • Named in the starting XI and the match kicked off  → appearance.
 *   • Came on as a substitute                            → appearance.
 *   • Named on the bench but never came on               → NO appearance.
 * A player can only ever earn one appearance per match; coming off and back on
 * again does not create a second.
 *
 * Minutes caveat: `match_minute` is typed by hand in the scorer console and is
 * optional. When a substitution carries no minute, the player is credited from
 * (or until) the boundary that IS known rather than guessing — documented per
 * branch below.
 */

export type InvolvementEvent = {
  event_type: string;
  player_id?: string | null;
  /** Credited the assist — proof they were on the pitch too. */
  assist_player_id?: string | null;
  match_minute?: number | null;
  details?: Record<string, unknown> | null;
  voided_at?: string | null;
};

export type PlayerInvolvement = {
  /** Officially played — the value that should feed appearance counts. */
  isAppearance: boolean;
  /** Minutes credited, 0 when the player never entered. */
  minutesPlayed: number;
  /** Minute the player entered: 0 for a starter, the sub minute otherwise. */
  enteredAt: number | null;
  /** Minute the player left, or null if they finished the match. */
  exitedAt: number | null;
  wasSubbedOn: boolean;
  wasSubbedOff: boolean;
  wasSentOff: boolean;
  /** True when no lineup was submitted, so the player's presence was inferred
   *  from the events they logged rather than read from a starting XI. */
  minutesEstimated: boolean;
};

const NOT_INVOLVED: PlayerInvolvement = {
  isAppearance: false,
  minutesPlayed: 0,
  enteredAt: null,
  exitedAt: null,
  wasSubbedOn: false,
  wasSubbedOff: false,
  wasSentOff: false,
  minutesEstimated: false,
};

/** Did this player do anything the ledger recorded? Used only as a fallback
 *  when no lineup was submitted, to tell who was actually on the pitch. */
export function hasLedgerInvolvement(playerId: string, events: InvolvementEvent[]): boolean {
  return events.some(
    (e) =>
      !e.voided_at &&
      (e.player_id === playerId ||
        e.assist_player_id === playerId ||
        (e.details as { player_out_id?: string } | null)?.player_out_id === playerId)
  );
}

/**
 * @param events chronological (oldest-first) events for the match. Voided rows
 *        are ignored, so callers may pass the raw ledger.
 * @param matchLengthMinutes full regulation length (e.g. 90).
 */
export function computePlayerInvolvement(input: {
  playerId: string;
  isStarter: boolean;
  events: InvolvementEvent[];
  matchLengthMinutes: number;
  /** False when the player's team submitted no lineup. Presence is then
   *  inferred from the ledger, since there is no starting XI to read. */
  lineupKnown?: boolean;
}): PlayerInvolvement {
  const { playerId, events, matchLengthMinutes, lineupKnown = true } = input;

  // Without a submitted lineup, anyone the ledger touched is treated as having
  // started; anyone it never mentions is treated as not having played. It is a
  // weaker signal than a real XI, so the result is flagged as estimated.
  const estimated = !lineupKnown;
  const isStarter = estimated
    ? hasLedgerInvolvement(playerId, events)
    : input.isStarter;

  let onField = isStarter;
  let everOnField = isStarter;
  let enteredAt: number | null = isStarter ? 0 : null;
  let exitedAt: number | null = null;
  let wasSubbedOn = false;
  let wasSubbedOff = false;
  let wasSentOff = false;
  let minutes = 0;

  for (const ev of events) {
    if (ev.voided_at) continue;

    if (ev.event_type === "substitution") {
      const outId = (ev.details as { player_out_id?: string } | null)?.player_out_id;

      if (ev.player_id === playerId) {
        // Came on. An unknown minute is treated as the midpoint of the match —
        // the least-wrong single guess, and never inflates a cameo to a full game.
        const minute = ev.match_minute ?? Math.round(matchLengthMinutes / 2);
        // One-way substitutions: a player already withdrawn or sent off cannot
        // re-enter, so a stray re-entry row must not restart their clock.
        if (wasSubbedOff || wasSentOff) continue;
        if (!onField) {
          onField = true;
          everOnField = true;
          wasSubbedOn = true;
          if (enteredAt === null) enteredAt = minute;
          exitedAt = null;
          minutes -= minute; // credited back when they leave or the match ends
        }
        continue;
      }

      if (outId === playerId && onField) {
        const minute = ev.match_minute ?? Math.round(matchLengthMinutes / 2);
        onField = false;
        wasSubbedOff = true;
        exitedAt = minute;
        minutes += minute;
      }
      continue;
    }

    // A sending-off ends the player's match immediately.
    if (ev.event_type === "red_card" && ev.player_id === playerId && onField) {
      const minute = ev.match_minute ?? matchLengthMinutes;
      onField = false;
      wasSentOff = true;
      exitedAt = minute;
      minutes += minute;
    }
  }

  if (!everOnField) return NOT_INVOLVED;

  // Still on at the final whistle.
  if (onField) minutes += matchLengthMinutes;

  return {
    isAppearance: true,
    minutesPlayed: Math.max(0, Math.min(matchLengthMinutes, Math.round(minutes))),
    enteredAt,
    exitedAt,
    wasSubbedOn,
    wasSubbedOff,
    wasSentOff,
    minutesEstimated: estimated,
  };
}

/** Player ids named in the submitted starting XI for one team. */
export function starterIdsFromLineups(
  lineups: { player_id: string; team_id: string; is_starter: boolean; submitted_at?: string | null }[],
  teamId?: string
): Set<string> {
  return new Set(
    lineups
      .filter((l) => l.is_starter && l.submitted_at && (!teamId || l.team_id === teamId))
      .map((l) => l.player_id)
  );
}
