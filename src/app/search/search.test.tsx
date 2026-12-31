import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HeaderSearch } from "@/components/ui/HeaderSearch";
import SearchPage from "./page";

const read = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from(table: string) {
      return {
        select() { return this; }, eq() { return this; },
        ilike() { return this; }, or() { return this; },
        limit() { return read(table); },
      };
    },
  }),
}));

afterEach(() => {
  cleanup();
  read.mockReset();
  vi.useRealTimers();
});

const team = { id: "demo", name: "Demo Hawks", short_name: "DHW", slug: "hawks" };
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(350); });
for (const mode of ["page", "header"]) {
  function search() {
    vi.useFakeTimers();
    render(mode === "page" ? <SearchPage /> : <HeaderSearch />);
    if (mode === "header") fireEvent.click(screen.getByLabelText("Open global search"));
    return (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });
  }

  it(mode + " keeps partial results and retries without retyping", async () => {
    read.mockImplementation(async table => {
      if (table === "players") throw new Error("demo failure");
      return { data: table === "teams" ? [team] : [] };
    });
    search()("Demo");
    await tick();
    expect(screen.getByText(team.name)).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Some results");
    read.mockResolvedValue({ data: [] });
    fireEvent.click(screen.getByText("Try again"));
    await tick();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("textbox")).toHaveValue("Demo");
    expect(screen.getByText(/No results found|No leagues, teams/)).toBeVisible();
  });

  it(mode + " keeps failure and no matches separate", async () => {
    read.mockResolvedValue({ data: null, error: true });
    const enter = search();
    enter("Demo");
    await tick();
    expect(screen.getByRole("alert")).toHaveTextContent("Search unavailable");
    expect(screen.queryByText(/No results found|No leagues, teams/)).toBeNull();
    enter("");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it(mode + " ignores a delayed response from an older search", async () => {
    let finish!: (response: unknown) => void;
    const delayed = new Promise(resolve => { finish = resolve; });
    read.mockReturnValue(delayed);
    const enter = search();
    enter("Old");
    await tick();
    read.mockImplementation(async table => ({ data: table === "teams" ? [team] : [] }));
    enter("Demo");
    await tick();
    await act(async () => { finish({ data: null, error: true }); });
    expect(screen.getByText(team.name)).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });
}
