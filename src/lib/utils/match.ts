import type { Match, MatchStatus } from "@/lib/supabase/types";

export function formatMatchTime(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit", hour12: true });
}

export function formatMatchDate(isoString: string): string {
  const date = new Date(isoString);
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return date.toLocaleDateString("en-GH", { weekday: "short", month: "short", day: "numeric" });
}

export function getStatusLabel(status: MatchStatus): string {
  const labels: Record<MatchStatus, string> = {
    scheduled: "Upcoming",
    live: "Live",
    halftime: "Half-time",
    finished: "Full-time",
    postponed: "Postponed",
    cancelled: "Cancelled",
  };
  return labels[status];
}

const otLabel = (n: number) => (n === 1 ? "OT" : `OT${n}`);

/**
 * Canonical compact period tag for match cards, tape, and feed — e.g.
 * Q3 / HT / 1H / S2 / FT / OT. Centralized so basketball breaks read the
 * correct quarter (end of Q1 → "Q1", end of Q2 → "HT", end of Q3 → "Q3")
 * instead of the football-only "HT" everywhere. Returns "" for pre-match.
 */
export function periodShortTag(match: Match): string {
  const slug = match.season?.sport?.slug;
  const p = match.current_period ?? 0;
  const count =
    match.season?.sport?.periods?.count ??
    (slug === "football" ? 2 : slug === "volleyball" ? 5 : 4);

  if (match.status === "finished") return "FT";
  if (match.status === "postponed") return "PPD";
  if (match.status === "cancelled") return "CANC";

  if (match.status === "halftime") {
    // "halftime" is a generic period-break state. Map it per sport.
    if (slug === "football") return "HT";
    if (slug === "volleyball") return "SB"; // set break
    if (slug === "basketball") {
      if (p > count) return otLabel(p - count); // OT break
      if (p === Math.round(count / 2)) return "HT"; // true halftime (end of Q2)
      return `Q${p}`; // end of Q1 / Q3
    }
    return "HT";
  }

  if (match.status === "live") {
    if (slug === "basketball") return p > count ? otLabel(p - count) : `Q${p}`;
    if (slug === "football") return p === 1 ? "1H" : "2H";
    if (slug === "volleyball") return `S${p}`;
    return "LIVE";
  }
  return "";
}
