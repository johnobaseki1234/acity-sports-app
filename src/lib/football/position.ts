/**
 * Football position classification — pure, no I/O.
 *
 * Two independent sources describe where a footballer plays:
 *   • `players.position` — free text on the roster, typed by an admin.
 *   • `match_lineups.position_in_formation` / `slot_id` — the tactical slot the
 *     coach actually assigned for ONE match.
 *
 * The per-match slot is the better signal when it exists (a utility player can
 * start at CB one week and CM the next), so `resolvePositionFamily` prefers it
 * and falls back to the roster field.
 */

export type PositionFamily = "GK" | "DF" | "MF" | "FW";

/** Covers shorthand (CB, CAM), the group codes an admin is likely to type
 *  (DEF, MID, ATT), and long forms (Defender). */
const POSITION_FAMILY: Record<string, PositionFamily> = {
  GK: "GK", GOALIE: "GK", KEEPER: "GK", GOALKEEPER: "GK",
  CB: "DF", LB: "DF", RB: "DF", LWB: "DF", RWB: "DF", SW: "DF",
  DF: "DF", DEF: "DF", DEFENDER: "DF", DEFENCE: "DF", DEFENSE: "DF", "CENTRE-BACK": "DF",
  CDM: "MF", DM: "MF", CM: "MF", LM: "MF", RM: "MF", CAM: "MF", AM: "MF",
  MF: "MF", MID: "MF", MIDFIELD: "MF", MIDFIELDER: "MF",
  LW: "FW", RW: "FW", ST: "FW", CF: "FW", SS: "FW", WF: "FW",
  FW: "FW", ATT: "FW", ATTACKER: "FW", FORWARD: "FW", STRIKER: "FW", WINGER: "FW",
};

export function positionFamily(pos?: string | null): PositionFamily | null {
  if (!pos) return null;
  return POSITION_FAMILY[pos.trim().toUpperCase()] ?? null;
}

/** First recognisable family among the match slot, the formation label, and
 *  the roster position — in that order of trust. */
export function resolvePositionFamily(sources: {
  slotId?: string | null;
  positionInFormation?: string | null;
  rosterPosition?: string | null;
}): PositionFamily | null {
  return (
    positionFamily(sources.slotId) ??
    positionFamily(sources.positionInFormation) ??
    positionFamily(sources.rosterPosition)
  );
}

export const FAMILY_LABEL: Record<PositionFamily, string> = {
  GK: "Goalkeeper",
  DF: "Defender",
  MF: "Midfielder",
  FW: "Attacker",
};
