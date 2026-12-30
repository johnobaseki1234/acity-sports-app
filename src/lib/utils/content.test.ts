import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getNewsFeed } from "./content";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn() }));

function demo(posts: number[], matches: number[], failure = "") {
  return {
    from(table: string) {
      const rows = (table === "matches" ? matches : posts).map(day => ({
        id: String(day),
        scheduled_at: new Date(day * 86400000).toISOString(),
        published_at: new Date(day * 86400000).toISOString(),
      }));
      return {
        select() { return this; }, order() { return this; },
        in() { return this; }, eq() { return this; },
        range(start: number, end: number) {
          return table === failure ? { error: {} } : { data: rows.slice(start, end + 1) };
        },
      };
    },
  } as unknown as SupabaseClient;
}

it("keeps unused rows from both sources across full pages", async () => {
  const db = demo([8, 7, 6, 2], [5, 4, 3, 1, 0]);
  const first = await getNewsFeed(db, undefined, 3);
  expect(first.next).toEqual({ posts: 3, matches: 0 });
  const second = await getNewsFeed(db, first.next!, 3);
  expect(second.next).toEqual({ posts: 3, matches: 3 });
  const last = await getNewsFeed(db, second.next!, 3);
  expect(last.next).toBeNull();
  expect([...first.items, ...second.items, ...last.items].map(row => row.id)).toEqual([
    "8", "7", "6", "match-recap-5", "match-recap-4", "match-recap-3", "2", "match-recap-1", "match-recap-0",
  ]);
});

it.each(["site_content", "matches"])("rejects an incomplete page when %s fails", async source => {
  await expect(getNewsFeed(demo([1], [2], source))).rejects.toThrow("News unavailable");
});

it("distinguishes a successful empty page", async () => {
  expect(await getNewsFeed(demo([], []))).toEqual({ items: [], next: null });
});
