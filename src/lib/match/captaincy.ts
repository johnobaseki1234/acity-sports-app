/**
 * Match captaincy resolution — pure, derived, no I/O.
 *
 * Fenrix keeps three distinct ideas apart:
 *   • **Squad captain / vice-captain** — permanent roles on `players.squad_role`,
 *     set by the coach. Never rewritten by in-match events.
 *   • **Match captain** — who starts a given match wearing the armband.
 *   • **Temporary captain** — who holds it after the previous holder was
 *     substituted off.
 *
 * The armband is DERIVED from the event ledger rather than stored, which means
 * a corrected or voided substitution automatically fixes the armband too — the
 * same self-healing property the score and series engines rely on.
 */

export type CaptaincyPlayer = {
  id: string;
  name: string;
  squad_role?: "captain" | "vice_captain" | null;
};

export type CaptaincyEvent = {
  event_type: string;
  /** Player coming ON for a substitution. */
  player_id?: string | null;
  team_id?: string | null;
  details?: Record<string, unknown> | null;
  voided_at?: string | null;
};

export type CaptaincyState = {
  /** Player id currently wearing the armband, if resolvable. */
  captainId: string | null;
  /** True when the armband passed on because the previous holder went off. */
  isTemporary: boolean;
  /** True when the holder went off and no eligible successor could be derived —
   *  the scorer/coach must nominate someone on the field. */
  needsNomination: boolean;
};

/**
 * Resolves who wears the armband for one team.
 *
 * @param onFieldIds player ids currently on the field (starters minus subs off,
 *        plus subs on) — the caller owns that bookkeeping.
 */
export function resolveMatchCaptain(input: {
  squad: CaptaincyPlayer[];
  /** Player ids named in the submitted starting lineup. */
  starterIds: string[];
  /** Chronological (oldest-first) events for this match. */
  events: CaptaincyEvent[];
  teamId: string;
  onFieldIds: string[];
}): CaptaincyState {
  const { squad, starterIds, events, teamId, onFieldIds } = input;
  const byId = new Map(squad.map((p) => [p.id, p]));
  const onField = new Set(onFieldIds);

  const squadCaptain = squad.find((p) => p.squad_role === "captain") ?? null;
  const squadVice = squad.find((p) => p.squad_role === "vice_captain") ?? null;

  // Kick-off armband: the squad captain if he started, else the vice-captain,
  // else nobody (an explicit nomination can still name someone).
  const started = new Set(starterIds);
  let captainId: string | null =
    squadCaptain && started.has(squadCaptain.id)
      ? squadCaptain.id
      : squadVice && started.has(squadVice.id)
        ? squadVice.id
        : null;
  let isTemporary = captainId !== null && captainId !== squadCaptain?.id;
  let needsNomination = false;

  for (const ev of events) {
    if (ev.voided_at) continue; // voided events never affect the armband
    if (ev.team_id && ev.team_id !== teamId) continue;

    // An explicit nomination always wins and clears any pending prompt.
    if (ev.event_type === "captain_change" && ev.player_id) {
      captainId = ev.player_id;
      isTemporary = captainId !== squadCaptain?.id;
      needsNomination = false;
      continue;
    }

    // The armband holder leaves the field either by being substituted or by
    // being sent off; both hand the armband on the same way.
    const isSubOff =
      ev.event_type === "substitution" &&
      (ev.details as { player_out_id?: string } | null)?.player_out_id === captainId;
    const isSentOff = ev.event_type === "red_card" && ev.player_id === captainId;
    if (!isSubOff && !isSentOff) continue;

    const outId = captainId;

    // The armband holder just left the field — hand over.
    if (squadVice && squadVice.id !== outId && onField.has(squadVice.id)) {
      captainId = squadVice.id;
      isTemporary = true;
      needsNomination = false;
    } else {
      captainId = null;
      isTemporary = false;
      needsNomination = true; // coach/scorer must nominate a replacement
    }
  }

  // A nominated captain who has since left the field also needs replacing.
  if (captainId && !onField.has(captainId) && onFieldIds.length > 0) {
    needsNomination = true;
    captainId = null;
  }

  void byId;
  return { captainId, isTemporary, needsNomination };
}

/** Convenience: label for the armband holder. */
export function captaincyLabel(state: CaptaincyState): string | null {
  if (state.needsNomination) return "Captain needed";
  if (!state.captainId) return null;
  return state.isTemporary ? "Match captain" : "Captain";
}
