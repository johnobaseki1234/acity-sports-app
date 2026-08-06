import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BasketballScorerConsole } from "./BasketballScorerConsole";
import { useScorerEngine } from "@/lib/scorer/useScorerEngine";
import type { Match, Player, Sport, Team } from "@/lib/supabase/types";

vi.mock("@/lib/scorer/useScorerEngine", () => ({
  useScorerEngine: vi.fn(),
}));

// BasketballHud's on-court/sub rail pulls in DeviceLinks, which calls
// createClient() and would otherwise hit real Supabase env/network from jsdom.
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: vi.fn(),
    channel: vi.fn(),
  }),
}));

const homeTeam: Team = { id: "home-team", name: "Home Hawks", short_name: "HH" } as Team;
const awayTeam: Team = { id: "away-team", name: "Away Eagles", short_name: "AE" } as Team;

const sport: Sport = {
  id: "sport-basketball",
  name: "Basketball",
  slug: "basketball",
  icon: "basketball",
  event_types: [],
  scoring_rules: {},
  periods: { count: 4, name: "Quarter", duration_minutes: 10 },
  created_at: new Date().toISOString(),
};

const match: Match = {
  id: "match-1",
  season_id: "season-1",
  home_team_id: homeTeam.id,
  away_team_id: awayTeam.id,
  scheduled_at: new Date().toISOString(),
  venue: "Main Court",
  status: "live",
  current_period: 2,
  period_start_time: new Date().toISOString(),
  clock_running: true,
  home_score: 40,
  away_score: 38,
  home_sets: null,
  away_sets: null,
  home_team: homeTeam,
  away_team: awayTeam,
  home_timeouts_left: 5,
  away_timeouts_left: 5,
} as unknown as Match;

const scorer: Player = {
  id: "player-1",
  team_id: homeTeam.id,
  name: "Sam Shooter",
  jersey_number: 23,
  position: "PG",
  secondary_position: null,
  photo_url: null,
  is_active: true,
  created_at: new Date().toISOString(),
};

/** Builds the full shape BasketballScorerConsole reads off the engine, with a
 *  zone picker already open (as it is right after a made/missed 2PT/3PT
 *  answer) — the specific point in the flow Fix 22's regression covers. */
function makeEngine(overrides: Record<string, unknown> = {}) {
  return {
    router: { push: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() },
    isRoleScoped: false,
    role: "full" as const,
    scorerToken: undefined,
    showControls: true,
    canScoreHome: true,
    canScoreAway: true,
    visibleSides: ["home", "away"] as ("home" | "away")[],
    match,
    sport,
    homePlayers: [scorer],
    awayPlayers: [],
    isBasketball: true,
    isVolleyball: false,
    isLive: true,
    isBasketballTiedAtEnd: false,
    sportPeriodsCount: 4,
    sportPeriodsName: "Quarter",
    sportEventTypes: [],
    syncAlert: null,
    setSyncAlert: vi.fn(),
    ejectionAlert: null,
    setEjectionAlert: vi.fn(),
    isOnline: true,
    queueSize: 0,
    isFlushing: false,
    saving: false,
    pending: null,
    setPending: vi.fn(),
    pendingAssist: null,
    setPendingAssist: vi.fn(),
    pendingSubOut: null,
    setPendingSubOut: vi.fn(),
    editingEvent: null,
    setEditingEvent: vi.fn(),
    reattributing: null,
    setReattributing: vi.fn(),
    keymap: {},
    setKeymap: vi.fn(),
    showKeyboard: false,
    setShowKeyboard: vi.fn(),
    pendingShotSide: null,
    setPendingShotSide: vi.fn(),
    periodScores: [],
    currentPeriodScore: undefined,
    periodLabel: () => "Q2",
    nextPeriodLabel: "Q3",
    startMatch: vi.fn(),
    endPeriod: vi.fn(),
    startNextPeriod: vi.fn(),
    undoLast: vi.fn(),
    setPeriodLength: vi.fn(),
    periodLengthMinutes: 10,
    scoreEventTypes: [],
    microEventTypes: [],
    otherEventTypes: [],
    orderedEvents: [],
    handleEventButton: vi.fn(),
    logEvent: vi.fn(),
    pendingShot: null,
    setPendingShot: vi.fn(),
    shotWasSaved: false,
    setShotWasSaved: vi.fn(),
    pendingSaveSide: null,
    setPendingSaveSide: vi.fn(),
    creditSaveToDefendingGk: vi.fn(),
    shootoutState: { isComplete: false },
    isShootoutActive: false,
    canStartShootout: false,
    canStartExtraTime: false,
    startExtraTime: vi.fn(),
    startShootout: vi.fn(),
    logShootoutKick: vi.fn(),
    endMatchAfterShootout: vi.fn(),
    isFirstLegOfTwoLeggedTie: false,
    onCourt: { home: [scorer.id], away: [] },
    personalFouls: {},
    ejectedIds: new Set<string>(),
    flashKey: null,
    subSide: null,
    setSubSide: vi.fn(),
    shotFunnel: null,
    setShotFunnel: vi.fn(),
    zoneAwaiting: {
      eventType: { type: "points_2", label: "2PT", affects_score: true, score_value: 2 },
      teamId: homeTeam.id,
      side: "home" as const,
      isMissed: false,
    },
    setZoneAwaiting: vi.fn(),
    resolveZone: vi.fn(),
    resolveShotOutcome: vi.fn(),
    startShot: vi.fn(),
    startMetric: vi.fn(),
    adjustTimeout: vi.fn(),
    commitSub: vi.fn(),
    voidEvent: vi.fn(),
    restoreEvent: vi.fn(),
    reattributeEvent: vi.fn(),
    homeCaptaincy: { teamId: homeTeam.id, onFieldIds: [], state: { needsNomination: false } },
    awayCaptaincy: { teamId: awayTeam.id, onFieldIds: [], state: { needsNomination: false } },
    nominationSide: null,
    captaincyDismissed: false,
    setCaptaincyDismissed: vi.fn(),
    nominateCaptain: vi.fn(),
    offFieldIds: new Set<string>(),
    sentOffIds: new Set<string>(),
    gkByTeam: {},
    ...overrides,
  };
}

describe("BasketballScorerConsole — zone picker cancel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the zone picker when a shot's location is awaited", () => {
    vi.mocked(useScorerEngine).mockReturnValue(makeEngine() as unknown as ReturnType<typeof useScorerEngine>);
    render(<BasketballScorerConsole match={match} sport={sport} homePlayers={[scorer]} awayPlayers={[]} />);

    expect(screen.getByText("Tap the shot location")).toBeInTheDocument();
  });

  it("pressing Cancel on the zone picker closes it without logging a shot or resolving a zone", async () => {
    const user = userEvent.setup();
    const engine = makeEngine();
    vi.mocked(useScorerEngine).mockReturnValue(engine as unknown as ReturnType<typeof useScorerEngine>);

    render(<BasketballScorerConsole match={match} sport={sport} homePlayers={[scorer]} awayPlayers={[]} />);

    // The zone picker is wrapped in a PickerShell whose bottom button cancels
    // the whole attempt — this is distinct from ZonePicker's own "Skip
    // location" link, which still proceeds to log the shot with no zone.
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(engine.setZoneAwaiting).toHaveBeenCalledWith(null);
    expect(engine.resolveZone).not.toHaveBeenCalled();
    expect(engine.logEvent).not.toHaveBeenCalled();
    expect(engine.setPending).not.toHaveBeenCalled();
  });

  it("tapping a court zone DOES resolve the zone (the non-cancel path still logs a shot)", () => {
    const engine = makeEngine();
    vi.mocked(useScorerEngine).mockReturnValue(engine as unknown as ReturnType<typeof useScorerEngine>);

    render(<BasketballScorerConsole match={match} sport={sport} homePlayers={[scorer]} awayPlayers={[]} />);

    // Scope to the zone map's own <svg> — lucide icons elsewhere on the page
    // (X, Wifi, ChevronLeft, ...) also render as <svg><path/></svg>, so an
    // unscoped "svg path" query can silently click the wrong element.
    // SVG <path> zones have no layout box in jsdom, so user-event's
    // visibility check rejects them — fireEvent dispatches the click directly.
    const courtSvg = screen.getByRole("img", { name: "Tap a court zone to log this shot's location" });
    const zonePaths = courtSvg.querySelectorAll("path");
    expect(zonePaths.length).toBeGreaterThan(0);
    fireEvent.click(zonePaths[0]);

    expect(engine.resolveZone).toHaveBeenCalledTimes(1);
    expect(engine.setZoneAwaiting).not.toHaveBeenCalled();
  });
});
