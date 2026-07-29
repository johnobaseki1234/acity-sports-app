/** Converts a raw backend event_type (e.g. "missed_2pt", "RED_CARD") into a consumer-facing label. */
export function humanizeEventType(type: string): string {
  return type
    .toLowerCase()
    .split("_")
    .map((word) => (/^\d/.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}
