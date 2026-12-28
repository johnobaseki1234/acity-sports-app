/**
 * Chunked `.in()` fetching.
 *
 * PostgREST puts filters in the query string, so `.in("player_id", ids)` with a
 * few hundred UUIDs builds a URL several kilobytes long. Proxies and gateways
 * cap request lines (commonly 8–16KB), so a big enough roster silently 414s or
 * gets truncated — the same failure mode as relying on the default 1,000-row
 * ceiling, just moved from the response to the request.
 *
 * A UUID plus its separator costs ~40 bytes, so 100 ids keeps any single URL
 * comfortably under 4KB including the select list and base path.
 */
export const IN_CHUNK_SIZE = 100;

export function chunk<T>(items: readonly T[], size = IN_CHUNK_SIZE): T[][] {
  if (items.length <= size) return items.length ? [items.slice()] : [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Runs `query(idsChunk)` once per chunk and concatenates the rows.
 *
 * @param ids    the full id list to filter on
 * @param query  builds and awaits one PostgREST request for a chunk of ids
 */
export async function fetchInChunks<Row>(
  ids: readonly string[],
  query: (idsChunk: string[]) => PromiseLike<{ data: Row[] | null }>
): Promise<Row[]> {
  const batches = chunk(ids);
  if (batches.length === 0) return [];
  const results = await Promise.all(batches.map((batch) => query(batch)));
  return results.flatMap((r) => r.data ?? []);
}

/** Callers must order by a unique key. Fail the whole read on any missing page. */
export async function readPages<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const size = 500;
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await query(rows.length, rows.length + size - 1);
    if (error || !data) throw new Error("Could not load all results.");
    rows.push(...data);
    if (data.length < size) return rows;
  }
}
