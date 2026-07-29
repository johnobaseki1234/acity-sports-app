/**
 * Entity auto-linking for freeform editorial text: any athlete or team name
 * mentioned inside news copy becomes a route target to its dedicated page.
 *
 * Only full names of 4+ characters participate — short fragments ("Al", "St")
 * would over-match campus prose. Longest names win overlapping matches.
 */

export type EntityLink = { name: string; href: string };

export type LinkedSegment =
  | { type: "text"; value: string }
  | { type: "link"; value: string; href: string };

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Splits `text` into plain/link segments against the entity directory. */
export function linkifyEntities(text: string, directory: EntityLink[]): LinkedSegment[] {
  const eligible = directory
    .filter((e) => e.name.trim().length >= 4)
    // Longest first so "Reapers FC" beats "Reapers" on overlap.
    .sort((a, b) => b.name.length - a.name.length);

  if (!text || eligible.length === 0) return [{ type: "text", value: text }];

  const byLowerName = new Map(eligible.map((e) => [e.name.toLowerCase(), e.href]));
  const pattern = new RegExp(
    `\\b(${eligible.map((e) => escapeRegex(e.name)).join("|")})\\b`,
    "gi"
  );

  const segments: LinkedSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const idx = match.index ?? 0;
    const hit = match[0];
    const href = byLowerName.get(hit.toLowerCase());
    if (!href) continue;
    if (idx > cursor) segments.push({ type: "text", value: text.slice(cursor, idx) });
    segments.push({ type: "link", value: hit, href });
    cursor = idx + hit.length;
  }
  if (cursor < text.length) segments.push({ type: "text", value: text.slice(cursor) });
  return segments.length > 0 ? segments : [{ type: "text", value: text }];
}
