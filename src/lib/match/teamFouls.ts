import type { MatchEvent } from "@/lib/supabase/types";

export const foulReasons = ["Trip", "Push", "Holding", "Handball", "Late challenge", "Other"] as const;
export const foulAreas = ["Defensive third", "Middle third", "Attacking third"] as const;

export function foulDescription(event: Pick<MatchEvent, "event_type" | "details">) {
  if (event.event_type !== "foul") return "";
  return [
    foulReasons.find(reason => reason === event.details?.foul_reason),
    foulAreas.find(area => area === event.details?.foul_area),
  ].filter(Boolean).join(" · ");
}
