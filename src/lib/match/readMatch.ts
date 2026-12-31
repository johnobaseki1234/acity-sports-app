// A successful lookup with no row is different from an unavailable match.
export async function readMatch<T extends { data: unknown; error: unknown }>(query: PromiseLike<T>): Promise<
  { available: true; data: T["data"] } | { available: false; data: null }
> {
  try {
    const { data, error } = await query;
    if (!error) return { available: true as const, data };
  } catch { /* A transport failure also needs a retry. */ }
  return { available: false as const, data: null };
}

export type MissingMatchData = "events" | "lineups" | "roster" | "photos";

export function missingForTab(tab: string, missing: MissingMatchData[]) {
  if (tab === "feed") return missing.includes("events");
  if (tab === "lineups") return missing.includes("lineups") || missing.includes("roster");
  return missing.some(key => key !== "photos");
}
