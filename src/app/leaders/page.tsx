"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SportIcon } from "@/components/ui/SportIcon";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { LeagueTags } from "@/components/home/LeagueTags";
import { leagueTagLabel } from "@/lib/utils/leagueLabel";
import { calculatePPG, calculateRPG, calculateAPG, calculateFGPercent } from "@/lib/stats/basketball";
import { isSeasonLive } from "@/lib/utils/leagues";
import { useLeagueOfInterest } from "@/hooks/useLeagueOfInterest";
import { Trophy, Shield, Zap, Target, Star, SlidersHorizontal, Gauge, Sparkles } from "lucide-react";
import {
  aggregateCompetitionStats,
  type CompetitionStatRow,
  type LedgerEvent,
  type LineupStarter,
} from "@/lib/stats/competitionStats";
import { stageLabel, stageOrder, seasonCupStages } from "@/lib/competitions/labels";
import { fetchInChunks } from "@/lib/supabase/batch";
import type { CompetitionStage, Season } from "@/lib/supabase/types";

type StatRow = Record<string, any>;

export default function LeagueLeadersPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <LeagueLeadersContent />
    </Suspense>
  );
}

/** Competition selector chip inside a league's stats view. */
function CompetitionTab({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wide transition ${
        active
          ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
          : "bg-white/5 border border-white/10 text-zinc-300 hover:bg-white/10"
      }`}
    >
      {label}
    </button>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-fenrix-charcoal text-white flex items-center justify-center">
      {/* This is what a crawler sees in the SSR'd HTML — the real <h1> below
       *  only renders once client-side data fetching finishes (audit fix). */}
      <h1 className="sr-only">League Leaders | Fenrix Sports</h1>
      <div className="w-8 h-8 border-4 border-white/10 border-t-fenrix-volt rounded-full animate-spin" />
    </div>
  );
}

function LeagueLeadersContent() {
  const supabase = createClient();
  const searchParams = useSearchParams();
  const activeLeagueId = searchParams.get("league");
  const { leagueIds } = useLeagueOfInterest();

  const [statsData, setStatsData] = useState<StatRow[]>([]);
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const [teamSlugMap, setTeamSlugMap] = useState<Record<string, string>>({});
  const [gameCounts, setGameCounts] = useState<Record<string, number>>({});
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonTeams, setSeasonTeams] = useState<{ season_id: string; team_id: string }[]>([]);
  const [loading, setLoading] = useState(true);
  /** Bumped by realtime so the boards reload themselves after a match is
   *  scored — this page fetches on the client, so a route refresh alone
   *  would never reach it. */
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    const channel = supabase
      .channel("leaders-refresh")
      .on("postgres_changes", { event: "*", schema: "public", table: "match_events" }, () =>
        setDataVersion((v) => v + 1)
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, () =>
        setDataVersion((v) => v + 1)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  useEffect(() => {
    /**
     * Two phases, deliberately not one Promise.all.
     *
     * This page previously fetched `player_stats`, `player_game_counts`, every
     * `season_teams` row, every player photo and every team — all unpaginated,
     * all in the browser — and then threw most of it away client-side by
     * filtering to `scopedTeamIds`. Past PostgREST's 1,000-row ceiling that
     * truncates silently, so leaderboards start losing entries with no error.
     *
     * Phase 1 resolves which teams are actually in scope (the active,
     * non-tournament seasons). Phase 2 fetches only rows belonging to those
     * teams. The visible result is identical; the payload is bounded by the
     * size of the live competitions rather than by all history.
     */
    async function fetchAll() {
      const [{ data: seasonRows }, { data: seasonTeamRows }] = await Promise.all([
        supabase.from("seasons").select("*, sport:sports(*)").eq("is_active", true),
        supabase.from("season_teams").select("season_id, team_id"),
      ]);

      // Standalone tournaments don't get a league filter chip here either.
      const liveSeasons = ((seasonRows ?? []) as Season[]).filter(isSeasonLive).filter((s) => !s.is_tournament);
      setSeasons(liveSeasons);
      setSeasonTeams(seasonTeamRows ?? []);

      const liveSeasonIds = new Set(liveSeasons.map((s) => s.id));
      const inScopeTeamIds = [
        ...new Set((seasonTeamRows ?? []).filter((st) => liveSeasonIds.has(st.season_id)).map((st) => st.team_id)),
      ];

      if (inScopeTeamIds.length === 0) {
        setStatsData([]);
        setLoading(false);
        return;
      }

      const [{ data: stats }, { data: photoRows }, { data: teamRows }] = await Promise.all([
        supabase.from("player_stats").select("*").in("team_id", inScopeTeamIds),
        supabase
          .from("players")
          .select("id, photo_url")
          .in("team_id", inScopeTeamIds)
          .not("photo_url", "is", null),
        supabase.from("teams").select("id, slug").in("id", inScopeTeamIds),
      ]);

      if (stats) setStatsData(stats);
      if (photoRows) {
        setPhotoMap(Object.fromEntries(photoRows.filter((p) => p.photo_url).map((p) => [p.id, p.photo_url as string])));
      }
      if (teamRows) {
        setTeamSlugMap(Object.fromEntries(teamRows.map((t) => [t.id, t.slug as string])));
      }

      // Game counts only for the players whose boards can actually render.
      // Chunked: a whole league's roster in one `.in()` builds a multi-kilobyte
      // URL that proxies will reject.
      const playerIds = (stats ?? []).map((s) => s.player_id as string);
      const counts = await fetchInChunks<{ player_id: string; games_played: number }>(
        playerIds,
        (batch) =>
          supabase.from("player_game_counts").select("player_id, games_played").in("player_id", batch)
      );
      setGameCounts(Object.fromEntries(counts.map((c) => [c.player_id, c.games_played])));

      setLoading(false);
    }
    fetchAll();
  }, [supabase, dataVersion]);

  // Leagues the visitor follows (onboarding picks). There is deliberately no
  // "All leagues mixed together" view here — a basketball board and a football
  // board side by side is just noise, not a useful default (unlike Fixtures,
  // where an all-sports feed is genuinely useful). If nothing is followed,
  // default to the first real league instead of an aggregate.
  const followedSeasons = useMemo(
    () => (leagueIds.length > 0 ? seasons.filter((s) => leagueIds.includes(s.id)) : []),
    [seasons, leagueIds]
  );
  const defaultSeason = followedSeasons[0] ?? seasons[0] ?? null;
  const activeSeason = seasons.find((s) => s.id === activeLeagueId) ?? defaultSeason;

  // ── Competition stages (phase-bt) ──────────────────────────────────────────
  // A league season may run cup / super-cup stages inside itself, tagged on
  // matches/tournament_nodes. Their stats belong to the parent competition but
  // must stay SEPARATE from the league's, so we aggregate from the event
  // ledger per stage rather than reusing the career-wide player_stats view
  // (which has no season dimension).
  const [stages, setStages] = useState<CompetitionStage[]>([]);
  const [competition, setCompetition] = useState<string>("league");
  const [compRows, setCompRows] = useState<CompetitionStatRow[] | null>(null);
  const [compLoading, setCompLoading] = useState(false);

  // Keyed on the season ID (a stable string), NOT the season object or the
  // supabase client — both get fresh identities on every render, which would
  // re-run this effect continuously and snap the selected tab back to League.
  const activeSeasonId = activeSeason?.id ?? null;

  useEffect(() => {
    setCompetition("league");
    setCompRows(null);
    if (!activeSeasonId) {
      setStages([]);
      return;
    }
    let cancelled = false;
    supabase
      .from("matches")
      .select("stage")
      .eq("season_id", activeSeasonId)
      .then(({ data }) => {
        if (!cancelled) setStages(seasonCupStages(null, (data ?? []) as { stage?: CompetitionStage | null }[]));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSeasonId]);

  // Load ledger-derived stats for whichever competition is selected.
  useEffect(() => {
    if (!activeSeasonId) {
      setCompRows(null);
      return;
    }

    let cancelled = false;
    setCompLoading(true);
    (async () => {
      let matchQuery = supabase
        .from("matches")
        .select("id, stage")
        .eq("season_id", activeSeasonId)
        // Only finished matches count — same rule as the player_stats view.
        // Without this, a LIVE match's in-progress events leaked onto the
        // competition leaderboards while the career view ignored them, so the
        // two surfaces disagreed for the duration of every live game.
        .eq("status", "finished")
        .neq("match_type", "friendly");
      // "All Competitions" pulls every stage of this season; a named stage (or
      // the default "league") filters down to just that one.
      if (competition !== "all") {
        matchQuery = matchQuery.eq("stage", competition);
      }
      const { data: matchRows } = await matchQuery;
      const matchIds = new Set((matchRows ?? []).map((m) => m.id as string));
      if (matchIds.size === 0) {
        if (!cancelled) {
          setCompRows([]);
          setCompLoading(false);
        }
        return;
      }
      const [{ data: eventRows }, { data: starterRows }] = await Promise.all([
        supabase
          .from("match_events")
          .select("match_id, player_id, assist_player_id, team_id, event_type, voided_at")
          .in("match_id", [...matchIds]),
        // Starters count as appearances even when they log no event.
        supabase
          .from("match_lineups")
          .select("match_id, player_id, team_id")
          .in("match_id", [...matchIds])
          .eq("is_starter", true)
          .not("submitted_at", "is", null),
      ]);
      if (!cancelled) {
        setCompRows(
          aggregateCompetitionStats(
            (eventRows ?? []) as LedgerEvent[],
            matchIds,
            (starterRows ?? []) as LineupStarter[]
          )
        );
        setCompLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSeasonId, competition, dataVersion]);

  // Team ids rostered under the selected (or followed) league(s) — scopes
  // player_stats (a career-wide aggregate with no season_id) down accordingly.
  const scopedTeamIds = useMemo(() => {
    if (activeSeason) {
      return new Set(seasonTeams.filter((st) => st.season_id === activeSeason.id).map((st) => st.team_id));
    }
    if (followedSeasons.length > 0) {
      const followedIds = new Set(followedSeasons.map((s) => s.id));
      return new Set(seasonTeams.filter((st) => followedIds.has(st.season_id)).map((st) => st.team_id));
    }
    return null;
  }, [activeSeason, followedSeasons, seasonTeams]);

  const footballLeaders = statsData.filter((s) => s.sport_slug === "football" && (!scopedTeamIds || scopedTeamIds.has(s.team_id)));
  const basketballLeaders = statsData.filter((s) => s.sport_slug === "basketball" && (!scopedTeamIds || scopedTeamIds.has(s.team_id)));
  // Volleyball columns land with phase-bl; until that migration is applied
  // every vb_* field reads 0 and the board renders its empty state — the same
  // forward-compatible pattern `interceptions` used through phase-bi.
  const volleyballLeaders = statsData
    .filter((s) => s.sport_slug === "volleyball" && (!scopedTeamIds || scopedTeamIds.has(s.team_id)))
    .map((p): StatRow => ({
      ...p,
      vb_points: p.vb_points ?? 0,
      vb_kills: p.vb_kills ?? 0,
      vb_aces: p.vb_aces ?? 0,
      vb_blocks: p.vb_blocks ?? 0,
      vb_digs: p.vb_digs ?? 0,
      vb_set_assists: p.vb_set_assists ?? 0,
    }));

  const basketballAverages = useMemo(
    () =>
      basketballLeaders
        .map((p) => {
          const games = gameCounts[p.player_id] ?? 0;
          const totalPoints = (p.two_pointers_made ?? 0) * 2 + (p.three_pointers_made ?? 0) * 3 + (p.free_throws_made ?? 0);
          const fgMade = (p.two_pointers_made ?? 0) + (p.three_pointers_made ?? 0);
          const fgAttempted = (p.two_pointers_attempted ?? 0) + (p.three_pointers_attempted ?? 0);
          return {
            ...p,
            gamesPlayed: games,
            ppg: calculatePPG(totalPoints, games),
            rpg: calculateRPG(p.rebounds ?? 0, games),
            apg: calculateAPG(p.assists ?? 0, games),
            bpg: calculateRPG(p.blocks ?? 0, games),
            spg: calculateRPG(p.steals ?? 0, games),
            fgPct: fgAttempted >= 5 ? calculateFGPercent(fgMade, fgAttempted) : null,
          };
        })
        .filter((p) => p.gamesPlayed > 0),
    [basketballLeaders, gameCounts]
  );

  // Clean sheets come straight from the player_stats view (per-keeper, derived
  // from the submitted-lineup GK) so this board and the player profile agree.
  const footballTotals = useMemo(
    () =>
      footballLeaders.map((p): StatRow => ({
        ...p,
        cleanSheets: p.clean_sheets ?? 0,
        tackles: p.tackles ?? 0,
        saves: p.saves ?? 0,
        // Populated once the phase-bi view ships the column; 0 until then.
        interceptions: p.interceptions ?? 0,
      })),
    [footballLeaders]
  );

  const getTopLeaders = (list: StatRow[], key: string, limit = 5) =>
    [...list]
      .filter((a) => (a[key] ?? 0) > 0)
      .sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0))
      .slice(0, limit);

  const getPercentageLeaders = (list: StatRow[], madeKey: string, attKey: string, limit = 5) =>
    [...list]
      .filter((a) => (a[attKey] ?? 0) >= 5)
      .map((item) => ({ ...item, computed_pct: ((item[madeKey] ?? 0) / (item[attKey] ?? 1)) * 100 }))
      .sort((a, b) => b.computed_pct - a.computed_pct)
      .slice(0, limit);

  const getTotalPoints = (list: StatRow[], limit = 5) =>
    [...list]
      .map((item) => ({
        ...item,
        total_points: (item.two_pointers_made ?? 0) * 2 + (item.three_pointers_made ?? 0) * 3 + (item.free_throws_made ?? 0),
      }))
      .filter((a) => a.total_points > 0)
      .sort((a, b) => b.total_points - a.total_points)
      .slice(0, limit);

  if (loading) return <LoadingScreen />;

  const showBasketball = activeSeason?.sport?.slug === "basketball";
  const showFootball = activeSeason?.sport?.slug === "football";
  const showVolleyball = activeSeason?.sport?.slug === "volleyball";
  const leagueLabel = activeSeason ? leagueTagLabel(activeSeason) : null;

  return (
    <div className="min-h-screen bg-fenrix-charcoal text-zinc-100 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto mb-8 border-b border-white/10 pb-6 space-y-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-white flex items-center gap-2">
            <Trophy className="h-8 w-8 text-fenrix-volt shrink-0" /> LEAGUE LEADERS
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {activeSeason ? activeSeason.name : "Real-time performance analytics across active divisions."}
          </p>
        </div>
        <LeagueTags mode="filter" seasons={seasons} basePath="/leaders" activeSeasonId={activeSeason?.id} hideAll />
      </div>

      <div className="max-w-7xl mx-auto space-y-12">
        {!activeSeason ? (
          <p className="text-zinc-500 text-sm text-center py-16">No leagues configured yet.</p>
        ) : (
          <>
            {showBasketball && basketballAverages.length > 0 && (
              <PerGameSection
                label={`${leagueLabel} · Per Game Averages`}
                sportSlug="basketball"
                photoMap={photoMap} teamSlugMap={teamSlugMap}
                rows={basketballAverages}
                columns={[
                  { key: "ppg", label: "PPG" },
                  { key: "rpg", label: "RPG" },
                  { key: "apg", label: "APG" },
                  { key: "bpg", label: "BPG" },
                  { key: "spg", label: "SPG" },
                ]}
                sortKey="ppg"
              />
            )}
            {showFootball && stages.length > 0 && (
              <div className="animate-in fade-in duration-200">
                <div className="flex items-center gap-2 mb-4 border-l-4 border-fenrix-volt pl-3">
                  <SportIcon slug="football" className="h-5 w-5 text-fenrix-volt" />
                  <h2 className="text-xl font-bold tracking-wide uppercase text-white">{leagueLabel} Stats</h2>
                </div>

                {/* Competition tabs — the cup and super cup belong to this
                    league, but their stats stay separate unless "All" is picked. */}
                <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1 mb-5">
                  <CompetitionTab label="League" active={competition === "league"} onClick={() => setCompetition("league")} />
                  {stages
                    .slice()
                    .sort((a, b) => stageOrder(a) - stageOrder(b))
                    .map((s) => (
                      <CompetitionTab
                        key={s}
                        label={stageLabel(s)}
                        active={competition === s}
                        onClick={() => setCompetition(s)}
                      />
                    ))}
                  <CompetitionTab label="All Competitions" active={competition === "all"} onClick={() => setCompetition("all")} />
                </div>

                {compLoading ? (
                  <p className="text-zinc-500 text-sm py-6">Loading {competition === "league" ? "league" : "competition"} stats…</p>
                ) : !compRows || compRows.length === 0 ? (
                  <p className="text-zinc-500 text-sm py-6">
                    No stats recorded in this competition yet.
                  </p>
                ) : (
                  (() => {
                    // player_stats carries the display names; the ledger rows
                    // only carry ids, so enrich from the view we already loaded.
                    const meta = new Map(statsData.map((s) => [s.player_id, s]));
                    const enriched = compRows.map((r) => ({
                      ...(meta.get(r.player_id) ?? {}),
                      ...r,
                    })) as StatRow[];
                    // Appearances is deliberately absent: in a school league
                    // nearly every squad member features in nearly every game,
                    // so the board carried no information.
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        <LeaderCard title="Top Goalscorers" icon={<Star className="h-4 w-4 text-fenrix-volt" />}
                          items={getTopLeaders(enriched, "goals")} renderStat={(i) => `${i.goals} G`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                        <LeaderCard title="Assists" icon={<Zap className="h-4 w-4 text-fenrix-volt" />}
                          items={getTopLeaders(enriched, "assists")} renderStat={(i) => `${i.assists} A`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                        <LeaderCard title="Tackles" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                          items={getTopLeaders(enriched, "tackles")} renderStat={(i) => `${i.tackles} TK`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                        <LeaderCard title="Interceptions" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                          items={getTopLeaders(enriched, "interceptions")} renderStat={(i) => `${i.interceptions} INT`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                        <LeaderCard title="Saves" icon={<Gauge className="h-4 w-4 text-fenrix-volt" />}
                          items={getTopLeaders(enriched, "saves")} renderStat={(i) => `${i.saves} SV`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                      </div>
                    );
                  })()
                )}
              </div>
            )}

            {showFootball && stages.length === 0 && (
              <div className="animate-in fade-in duration-200">
                <div className="flex items-center gap-2 mb-6 border-l-4 border-fenrix-volt pl-3">
                  <SportIcon slug="football" className="h-5 w-5 text-fenrix-volt" />
                  <h2 className="text-xl font-bold tracking-wide uppercase text-white">{leagueLabel} Season Totals</h2>
                </div>
                {footballLeaders.length === 0 ? (
                  <p className="text-zinc-500 text-sm">No football stats yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    <LeaderCard title="Top Goalscorers" icon={<Star className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(footballTotals, "goals")} renderStat={(i) => `${i.goals} G`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Assists" icon={<Zap className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(footballTotals, "assists")} renderStat={(i) => `${i.assists} A`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Clean Sheets" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(footballTotals, "cleanSheets")} renderStat={(i) => `${i.cleanSheets} CS`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Tackles" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(footballTotals, "tackles")} renderStat={(i) => `${i.tackles} TK`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Interceptions" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(footballTotals, "interceptions")} renderStat={(i) => `${i.interceptions} INT`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Saves" icon={<Gauge className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(footballTotals, "saves")} renderStat={(i) => `${i.saves} SV`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                  </div>
                )}
              </div>
            )}

            {showVolleyball && (
              <div className="animate-in fade-in duration-200">
                <div className="flex items-center gap-2 mb-6 border-l-4 border-fenrix-volt pl-3">
                  <SportIcon slug="volleyball" className="h-5 w-5 text-fenrix-volt" />
                  <h2 className="text-xl font-bold tracking-wide uppercase text-white">{leagueLabel} Season Totals</h2>
                </div>
                {volleyballLeaders.filter((p) => (p.vb_points ?? 0) > 0 || (p.vb_digs ?? 0) > 0).length === 0 ? (
                  <p className="text-zinc-500 text-sm">No volleyball stats yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    <LeaderCard title="Points" icon={<Star className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(volleyballLeaders, "vb_points")} renderStat={(i) => `${i.vb_points} PTS`} footnote="*Kills + aces + blocks" photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Kills" icon={<Zap className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(volleyballLeaders, "vb_kills")} renderStat={(i) => `${i.vb_kills} K`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Aces" icon={<Target className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(volleyballLeaders, "vb_aces")} renderStat={(i) => `${i.vb_aces} ACE`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Blocks" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(volleyballLeaders, "vb_blocks")} renderStat={(i) => `${i.vb_blocks} BLK`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Digs" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(volleyballLeaders, "vb_digs")} renderStat={(i) => `${i.vb_digs} DIG`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    <LeaderCard title="Set Assists" icon={<Sparkles className="h-4 w-4 text-fenrix-volt" />}
                      items={getTopLeaders(volleyballLeaders, "vb_set_assists")} renderStat={(i) => `${i.vb_set_assists} AST`} photoMap={photoMap} teamSlugMap={teamSlugMap} />
                  </div>
                )}
              </div>
            )}

            {showBasketball && (
              <div className="space-y-8 animate-in fade-in duration-200">
                <div className="flex items-center gap-2 mb-2 border-l-4 border-fenrix-volt pl-3">
                  <SportIcon slug="basketball" className="h-5 w-5 text-fenrix-volt" />
                  <h2 className="text-xl font-bold tracking-wide uppercase text-white">{leagueLabel} Season Totals</h2>
                </div>
                {basketballLeaders.length === 0 ? (
                  <p className="text-zinc-500 text-sm">No basketball stats yet.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
                      <LeaderCard title="Points" icon={<Star className="h-4 w-4 text-fenrix-volt" />}
                        items={getTotalPoints(basketballLeaders)} renderStat={(i) => `${i.total_points} PTS`} compact photoMap={photoMap} teamSlugMap={teamSlugMap} />
                      <LeaderCard title="Rebounds" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                        items={getTopLeaders(basketballLeaders, "rebounds")} renderStat={(i) => `${i.rebounds} REB`} compact photoMap={photoMap} teamSlugMap={teamSlugMap} />
                      <LeaderCard title="Assists" icon={<Zap className="h-4 w-4 text-fenrix-volt" />}
                        items={getTopLeaders(basketballLeaders, "assists")} renderStat={(i) => `${i.assists} AST`} compact photoMap={photoMap} teamSlugMap={teamSlugMap} />
                      <LeaderCard title="Steals" icon={<Target className="h-4 w-4 text-fenrix-volt" />}
                        items={getTopLeaders(basketballLeaders, "steals")} renderStat={(i) => `${i.steals} STL`} compact photoMap={photoMap} teamSlugMap={teamSlugMap} />
                      <LeaderCard title="Blocks" icon={<Shield className="h-4 w-4 text-fenrix-volt" />}
                        items={getTopLeaders(basketballLeaders, "blocks")} renderStat={(i) => `${i.blocks} BLK`} compact photoMap={photoMap} teamSlugMap={teamSlugMap} />
                    </div>

                    <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-6">
                      <div className="flex items-center gap-2 mb-4">
                        <SlidersHorizontal className="h-4 w-4 text-zinc-400" />
                        <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Shooting Efficiency</h3>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <LeaderCard title="2PT Field Goal %" icon={<Target className="h-4 w-4 text-fenrix-volt" />}
                          items={getPercentageLeaders(basketballLeaders, "two_pointers_made", "two_pointers_attempted")}
                          renderStat={(i) => `${i.computed_pct.toFixed(1)}%`} footnote="*Min 5 attempts" photoMap={photoMap} teamSlugMap={teamSlugMap} />
                        <LeaderCard title="3-Point %" icon={<Target className="h-4 w-4 text-fenrix-volt" />}
                          items={getPercentageLeaders(basketballLeaders, "three_pointers_made", "three_pointers_attempted")}
                          renderStat={(i) => `${i.computed_pct.toFixed(1)}%`} footnote="*Min 5 attempts" photoMap={photoMap} teamSlugMap={teamSlugMap} />
                        <LeaderCard title="Free Throw %" icon={<Target className="h-4 w-4 text-fenrix-volt" />}
                          items={getPercentageLeaders(basketballLeaders, "free_throws_made", "free_throws_attempted")}
                          renderStat={(i) => `${i.computed_pct.toFixed(1)}%`} footnote="*Min 5 attempts" photoMap={photoMap} teamSlugMap={teamSlugMap} />
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Small circular player headshot with jersey-number fallback. */
function PlayerAvatar({ photoUrl, jerseyNumber, size = "h-8 w-8" }: { photoUrl?: string | null; jerseyNumber?: number | string | null; size?: string }) {
  if (photoUrl) {
    return (
      <div className={`relative ${size} shrink-0 rounded-full overflow-hidden bg-zinc-800 border border-white/10`}>
        <RemoteImage src={photoUrl} alt="" className="object-cover" sizes="40px" />
      </div>
    );
  }
  return (
    <span className={`${size} shrink-0 grid place-items-center rounded-full bg-zinc-800 border border-white/10 text-[9px] font-black text-zinc-400`}>
      #{jerseyNumber ?? "00"}
    </span>
  );
}

function PerGameSection({
  label,
  sportSlug: _sportSlug,
  rows,
  columns,
  sortKey,
  photoMap,
  teamSlugMap,
}: {
  label: string;
  sportSlug: string;
  rows: StatRow[];
  columns: { key: string; label: string }[];
  sortKey: string;
  photoMap?: Record<string, string>;
  teamSlugMap?: Record<string, string>;
}) {
  // Exactly 5 names per board — mirrors MVP voting criteria.
  const sorted = [...rows].sort((a, b) => b[sortKey] - a[sortKey]).slice(0, 5);

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <Gauge className="h-5 w-5 text-fenrix-volt" />
        <h2 className="text-lg font-black tracking-tight text-white uppercase">{label}</h2>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-fenrix-volt/20 bg-zinc-900/70">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="bg-white/[0.03] border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="pl-4 pr-2 py-2.5 text-left font-black w-8">#</th>
              <th className="px-2 py-2.5 text-left font-black">Player</th>
              <th className="px-2 py-2.5 text-center font-black hidden sm:table-cell">GP</th>
              {columns.map((c) => (
                <th key={c.key} className="px-2 py-2.5 text-center font-black">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="text-zinc-300">
            {sorted.map((row, i) => (
              <tr key={row.player_id ?? i} className={`h-10 border-b border-white/5 last:border-0 ${i === 0 ? "bg-fenrix-volt/[0.06]" : ""}`}>
                <td className="pl-4 pr-2 py-1.5">
                  <span className={`grid place-items-center w-5 h-5 rounded text-[10px] font-black tabular-nums ${i === 0 ? "bg-fenrix-volt text-black" : "text-zinc-500"}`}>
                    {i + 1}
                  </span>
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerAvatar photoUrl={photoMap?.[row.player_id]} jerseyNumber={row.jersey_number} size="h-7 w-7" />
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate text-[13px]">
                        <Link href={`/player/${row.player_id}`} className="hover:underline">{row.player_name ?? "Player"}</Link>
                      </p>
                      <p className="text-[10px] text-zinc-500">
                        {teamSlugMap?.[row.team_id] ? (
                          <Link href={`/team/${teamSlugMap[row.team_id]}`} className="hover:underline">{row.team_short_name ?? "FA"}</Link>
                        ) : (
                          row.team_short_name ?? "FA"
                        )}{" "}
                        · #{row.jersey_number ?? "00"}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-2 py-1.5 text-center tabular-nums text-xs hidden sm:table-cell">{row.gamesPlayed}</td>
                {columns.map((c) => (
                  <td key={c.key} className="px-2 py-1.5 text-center tabular-nums font-black text-fenrix-volt">
                    {row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LeaderCard({ title, icon, items, renderStat, compact = false, footnote, photoMap, teamSlugMap }: {
  title: string; icon: React.ReactNode; items: StatRow[];
  renderStat: (item: StatRow) => string; compact?: boolean; footnote?: string;
  photoMap?: Record<string, string>;
  teamSlugMap?: Record<string, string>;
}) {
  return (
    <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 flex flex-col">
      <div className="flex items-center gap-2 mb-4 border-b border-white/10 pb-2">
        {icon}
        <h3 className="font-bold text-xs tracking-wider uppercase text-zinc-200">{title}</h3>
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-6 text-xs text-zinc-500 italic">No entries yet</div>
      ) : (
        <div className="space-y-2 flex-1">
          {items.map((item, idx) => {
            const isFirst = idx === 0;
            return (
              <div key={item.player_id || idx} className="flex items-center justify-between gap-2 p-1.5 rounded-xl hover:bg-white/[0.04] transition-colors">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`text-xs font-black w-4 text-center ${isFirst ? "text-fenrix-volt" : "text-zinc-500"}`}>{idx + 1}</span>
                  <PlayerAvatar photoUrl={photoMap?.[item.player_id]} jerseyNumber={item.jersey_number} size="h-7 w-7" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate leading-none">
                      <Link href={`/player/${item.player_id}`} className="hover:underline">{item.player_name || "Player"}</Link>
                    </p>
                    {!compact && (
                      <p className="text-[11px] text-zinc-400 truncate mt-1">
                        {teamSlugMap?.[item.team_id] ? (
                          <Link href={`/team/${teamSlugMap[item.team_id]}`} className="hover:underline">{item.team_short_name || "FA"}</Link>
                        ) : (
                          item.team_short_name || "FA"
                        )}{" "}
                        · #{item.jersey_number ?? "00"}
                      </p>
                    )}
                  </div>
                </div>
                <span className={`text-xs font-mono font-black px-2.5 py-1 rounded-lg border shrink-0 ${
                  isFirst ? "bg-fenrix-volt/10 text-fenrix-volt border-fenrix-volt/20" : "bg-black/30 text-zinc-300 border-white/10"
                }`}>
                  {renderStat(item)}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {footnote && <span className="text-[10px] text-zinc-500 mt-2 block text-right italic">{footnote}</span>}
    </div>
  );
}
