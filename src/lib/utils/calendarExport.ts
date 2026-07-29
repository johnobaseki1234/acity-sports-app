import type { Match } from "@/lib/supabase/types";

/** Escapes text per RFC 5545 §3.3.11 — comma, semicolon, backslash, newline. */
function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
    .replace(/\n/g, "\\n");
}

/** UTC timestamp in the compact form .ics requires: 20260718T140000Z. */
function toIcsUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

/** Assumes ~2h for an in-progress or finished-length event when no explicit end exists. */
const DEFAULT_MATCH_DURATION_MS = 2 * 60 * 60 * 1000;

/**
 * Builds a valid RFC 5545 .ics calendar (VCALENDAR/VEVENT per match) — the
 * "downloadable match calendar" the nav drawer offers. Pure string building,
 * no external dependency.
 */
export function buildMatchesIcs(matches: Match[], calendarName = "Fenrix Fixtures"): string {
  const now = toIcsUtc(new Date().toISOString());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fenrix Sports//Match Calendar//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const m of matches) {
    const start = new Date(m.scheduled_at);
    const end = new Date(start.getTime() + DEFAULT_MATCH_DURATION_MS);
    const home = m.home_team?.name ?? "Home";
    const away = m.away_team?.name ?? "Away";
    const league = m.match_type === "friendly" ? "Friendly" : m.season?.name ?? "Fenrix";

    lines.push(
      "BEGIN:VEVENT",
      `UID:${m.id}@fenrix-sports`,
      `DTSTAMP:${now}`,
      `DTSTART:${toIcsUtc(start.toISOString())}`,
      `DTEND:${toIcsUtc(end.toISOString())}`,
      `SUMMARY:${escapeIcsText(`${home} vs ${away}`)}`,
      `DESCRIPTION:${escapeIcsText(league)}`,
      ...(m.venue ? [`LOCATION:${escapeIcsText(m.venue)}`] : []),
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  // RFC 5545 requires CRLF line breaks.
  return lines.join("\r\n");
}

/** Triggers a browser download of the given matches as an .ics file. */
export function downloadMatchesIcs(matches: Match[], filename = "fenrix-fixtures.ics") {
  const ics = buildMatchesIcs(matches);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
