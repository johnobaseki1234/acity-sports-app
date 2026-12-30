import { footballPeriodLengthMinutes } from "@/lib/utils/matchClock";
import { FOOTBALL_SHOOTOUT_PERIOD } from "@/lib/football/matchPhases";
import type { DisplayMatch } from "./useDisplayMatch";

export function displayClock(match: DisplayMatch, now: number) {
  const sport = match.season?.sport;
  const period = Math.max(1, match.current_period || 1);
  const quarters = sport?.periods?.count || 4;
  const football = sport?.slug === "football";
  const shootout = football && period >= FOOTBALL_SHOOTOUT_PERIOD;
  let label = "Period " + period;
  if (football) {
    label = shootout ? "Penalties" : ["1st half", "2nd half", "Extra time 1", "Extra time 2"][period - 1];
  } else if (sport?.slug === "basketball") {
    label = period > quarters ? "OT " + (period - quarters) : "Q" + period;
  } else if (sport?.slug === "volleyball") {
    label = "Set " + period;
  }

  if (match.status === "scheduled") return { label: "Scheduled", time: "00:00" };
  if (match.status === "postponed" || match.status === "cancelled") return { label: match.status, time: "—" };
  if (shootout) return { label, time: (match.home_shootout_score ?? 0) + "–" + (match.away_shootout_score ?? 0) };
  if (match.status === "finished") return { label, time: "Final" };
  if (match.status === "halftime") return { label, time: football && period === 1 ? "HT" : "Break" };
  if (sport?.slug === "basketball") return { label, time: "• LIVE •" };
  if (!match.clock_running) return { label, time: "Paused" };
  const start = Date.parse(match.period_start_time || match.started_at || "");
  if (!Number.isFinite(start)) return { label, time: "--:--" };
  // Regulation halves accumulate. Extra time is labelled and timed per period.
  const offset = football && period === 2 ? footballPeriodLengthMinutes(match) * 60 : 0;
  const seconds = offset + Math.floor(Math.max(0, now - start) / 1000);
  const boundary = period * footballPeriodLengthMinutes(match);
  if (football && period <= 2 && seconds >= boundary * 60) {
    return { label, time: `${boundary}+${Math.floor(seconds / 60) - boundary + 1}′` };
  }
  const digits = (n: number) => String(n).padStart(2, "0");
  return { label, time: digits(Math.floor(seconds / 60)) + ":" + digits(seconds % 60) };
}
