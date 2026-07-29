/**
 * Season-configurable standings qualification zones — pure, no I/O.
 *
 * Different competitions cut their table in different places. ACPL/ACBL take a
 * top-4 playoff; Ashesi's AFA sends the top 2 straight to the Champions League
 * and puts 3rd–6th into qualifying play-offs. Rather than hardcode "top 4",
 * each season declares its own zones.
 *
 * Stored on `seasons.standings_config.qualification_zones` — that column is
 * already JSONB, so this needs no migration and no schema change. A season
 * that declares nothing keeps the historical top-4 behaviour exactly.
 */

export type ZoneTone = "qualify" | "playoff" | "relegate";

export type QualificationZone = {
  /** Final table position this zone extends through (1-based, inclusive). */
  through: number;
  /** Shown in the legend, e.g. "Champions League". */
  label: string;
  tone?: ZoneTone;
};

/** Historical behaviour for every season that doesn't configure zones. */
export const DEFAULT_ZONES: QualificationZone[] = [
  { through: 4, label: "Playoff line (top 4)", tone: "qualify" },
];

type ConfigLike = { qualification_zones?: unknown } | null | undefined;

/**
 * Reads zones off a season's standings_config, tolerating hand-edited JSON:
 * anything malformed falls back to the default rather than breaking the table.
 * Zones are normalised to ascending order and clamped to the table size, so a
 * config written for 6 teams still renders sanely if a team is removed.
 */
export function zonesFor(config: ConfigLike, tableLength: number): QualificationZone[] {
  const raw = config?.qualification_zones;
  const source = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_ZONES;

  const cleaned = source
    .filter((z): z is QualificationZone => {
      if (!z || typeof z !== "object") return false;
      const c = z as QualificationZone;
      return typeof c.through === "number" && c.through >= 1 && typeof c.label === "string";
    })
    .map((z) => ({ through: Math.floor(z.through), label: z.label, tone: z.tone ?? "qualify" }))
    .sort((a, b) => a.through - b.through);

  if (cleaned.length === 0) return DEFAULT_ZONES;

  // Clamp each zone to the table and drop any fully swallowed by an earlier
  // one. A zone ending exactly on the last row is KEPT — it still names those
  // positions in the legend; `isZoneBoundary` is what suppresses the redundant
  // divider line underneath the final row.
  const out: QualificationZone[] = [];
  for (const z of cleaned) {
    const through = Math.min(z.through, tableLength);
    if (out.some((prev) => prev.through >= through)) continue;
    out.push({ ...z, through });
    if (through >= tableLength) break; // everything below is already covered
  }
  return out.length > 0 ? out : cleaned.slice(0, 1);
}

/** The zone a given 0-based row index falls into, or null if below them all. */
export function zoneAt(zones: QualificationZone[], index: number): QualificationZone | null {
  for (const z of zones) if (index < z.through) return z;
  return null;
}

/** True when a divider line should be drawn under this 0-based row. */
export function isZoneBoundary(
  zones: QualificationZone[],
  index: number,
  tableLength: number
): boolean {
  if (index >= tableLength - 1) return false; // never under the final row
  return zones.some((z) => z.through === index + 1);
}
