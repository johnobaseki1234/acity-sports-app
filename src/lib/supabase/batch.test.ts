import { describe, it, expect } from "vitest";
import { readPages, chunk, fetchInChunks, IN_CHUNK_SIZE } from "./batch";

describe("chunk", () => {
  it("returns nothing for an empty list", () => {
    expect(chunk([])).toEqual([]);
  });

  it("keeps a short list as a single batch", () => {
    expect(chunk([1, 2, 3])).toEqual([[1, 2, 3]]);
  });

  it("splits at the chunk size boundary", () => {
    const ids = Array.from({ length: IN_CHUNK_SIZE * 2 + 5 }, (_, i) => i);
    const batches = chunk(ids);
    expect(batches).toHaveLength(3);
    expect(batches[0]).toHaveLength(IN_CHUNK_SIZE);
    expect(batches[1]).toHaveLength(IN_CHUNK_SIZE);
    expect(batches[2]).toHaveLength(5);
    expect(batches.flat()).toEqual(ids);
  });

  it("does not split at exactly the chunk size", () => {
    expect(chunk(Array.from({ length: IN_CHUNK_SIZE }, (_, i) => i))).toHaveLength(1);
  });

  it("copies rather than aliasing the input", () => {
    const input = [1, 2, 3];
    const [batch] = chunk(input);
    batch.push(4);
    expect(input).toEqual([1, 2, 3]);
  });
});

describe("fetchInChunks", () => {
  it("issues no request at all for an empty id list", async () => {
    let calls = 0;
    const rows = await fetchInChunks<{ id: string }>([], () => {
      calls++;
      return Promise.resolve({ data: [] });
    });
    expect(calls).toBe(0);
    expect(rows).toEqual([]);
  });

  it("concatenates rows across batches, preserving order", async () => {
    const ids = Array.from({ length: IN_CHUNK_SIZE + 3 }, (_, i) => `id-${i}`);
    const seen: number[] = [];
    const rows = await fetchInChunks<{ id: string }>(ids, (batch) => {
      seen.push(batch.length);
      return Promise.resolve({ data: batch.map((id) => ({ id })) });
    });
    expect(seen).toEqual([IN_CHUNK_SIZE, 3]);
    expect(rows.map((r) => r.id)).toEqual(ids);
  });

  it("treats a null data payload as no rows rather than throwing", async () => {
    const rows = await fetchInChunks<{ id: string }>(["a"], () => Promise.resolve({ data: null }));
    expect(rows).toEqual([]);
  });
});

describe("readPages", () => {
  it.each([0, 999, 1000, 1001, 1528])("returns all %i ordered records", async size => {
    const expected = Array.from({ length: size }, (_, i) => i);
    const rows = await readPages(async (from, to) => ({
      data: expected.slice(from, to + 1), error: null,
    }));
    expect(rows).toEqual(expected);
  });

  it("rejects partial data if a later page fails", async () => {
    await expect(readPages(async from => from
      ? { data: null, error: new Error("Unavailable") }
      : { data: Array(500).fill(1), error: null }
    )).rejects.toThrow("Could not load all results");
  });
});
