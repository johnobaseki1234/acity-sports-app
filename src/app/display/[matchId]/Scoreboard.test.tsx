import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CopyDisplayLink } from "@/components/scorer/ScorerShared";
import { Scoreboard } from "./Scoreboard";
import { displayClock } from "./clock";
import type { DisplayMatch } from "./useDisplayMatch";

const { client } = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: client }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

const demo: DisplayMatch = {
  home_team_id: "h", away_team_id: "a", events: [], scheduled_at: new Date(0).toISOString(),
  home_team: { id: "h", name: "Hawks", short_name: "HWK", logo_url: null, primary_color: "#222222" },
  away_team: { id: "a", name: "Lions", short_name: "LIO", logo_url: null, primary_color: "#555555" },
  home_score: 2, away_score: 1, current_period: 2, status: "live",
  clock_running: true, period_start_time: new Date(0).toISOString(), started_at: null,
  period_length_minutes: 30,
  season: { name: "Demo League", sport: { slug: "football", periods: { count: 2, name: "half", duration_minutes: 45 } } },
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("uses configured halves, added time and a live basketball indicator", () => {
  expect(displayClock(demo, 65000)).toEqual({ label: "2nd half", time: "31:05" });
  expect(displayClock({ ...demo, current_period: 1, status: "halftime" }, 65000).time).toBe("HT");
  const sport = { slug: "basketball" as const, periods: { count: 4, name: "quarter", duration_minutes: 10 } };
  expect(displayClock({ ...demo, season: { ...demo.season!, sport } }, 65000)).toEqual({ label: "Q2", time: "• LIVE •" });
  expect(displayClock({ ...demo, current_period: 1, period_length_minutes: 45 }, 2700000).time).toBe("45+1′");
  expect(displayClock({ ...demo, current_period: 1, period_length_minutes: 45 }, 2760000).time).toBe("45+2′");
  expect(displayClock(demo, 1920000).time).toBe("60+3′");
  expect(displayClock({ ...demo, status: "finished" }, 65000).time).toBe("Final");
});

it("copies only the public display URL, even in a scoped scorer session", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const previous = window.location.href;
  try {
    history.replaceState(null, "", "/score/demo?role=home");
    render(<CopyDisplayLink matchId="demo-match" />);
    await act(async () => { fireEvent.click(screen.getByText("Copy display link")); });
    expect(writeText).toHaveBeenCalledWith(location.origin + "/display/demo-match");
  } finally {
    history.replaceState(null, "", previous);
  }
});

it("resyncs after a gap, retains stale scores and checks again without a socket", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.useFakeTimers();
  vi.setSystemTime(65000);
  let update!: () => Promise<void>;
  let status!: (state: string) => void;
  const channel = {
    on: vi.fn().mockImplementation((_event, _filter, callback) => { update = callback; return channel; }),
    subscribe: vi.fn().mockImplementation(callback => { status = callback; return channel; }),
  };
  const read = vi.fn().mockResolvedValue({ data: demo });
  const db = {
    from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(), abortSignal: vi.fn().mockReturnThis(), maybeSingle: read,
    channel: () => channel, removeChannel: vi.fn(),
  };
  client.mockReturnValue(db);
  await act(async () => { render(<Scoreboard matchId="demo" />); });
  expect(screen.getByText("31:05")).toBeInTheDocument();
  expect(screen.getByText("Demo League")).toBeInTheDocument();
  expect(screen.queryByRole("tablist")).toBeNull();
  expect(db.eq).toHaveBeenCalledWith("id", "demo");
  expect(channel.on.mock.calls[0][1].filter).toBe("id=eq.demo");
  read.mockResolvedValue({ data: { ...demo, home_score: 3 } });
  await act(async () => { status("SUBSCRIBED"); });
  expect(screen.getByText("3")).toBeInTheDocument();
  read.mockResolvedValueOnce({ error: new Error("offline") });
  await act(async () => { await update(); });
  expect(screen.getByText(/Stale/)).toBeInTheDocument();
  expect(screen.getByText("3")).toBeInTheDocument();
  expect(screen.getByText("--:--")).toBeInTheDocument();
  read.mockResolvedValue({ data: { ...demo, home_score: 4 } });
  await act(async () => { status("CHANNEL_ERROR"); await vi.advanceTimersByTimeAsync(15000); });
  expect(screen.getByText("4")).toBeInTheDocument();
  expect(screen.getByText("31:20")).toBeInTheDocument();
  read.mockResolvedValue({ data: { ...demo, home_score: 5 } });
  await act(async () => { status("SUBSCRIBED"); });
  expect(screen.getByText("5")).toBeInTheDocument();
  cleanup();
  expect(db.removeChannel).toHaveBeenCalledWith(channel);
});
