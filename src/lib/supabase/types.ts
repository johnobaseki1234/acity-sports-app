export type Sport = {
  id: string;
  name: string;
  slug: "football" | "basketball" | "volleyball";
  icon: string;
  event_types: EventTypeConfig[];
  scoring_rules: Record<string, number>;
  periods: { count: number; name: string; duration_minutes: number | null };
  created_at: string;
};

export type EventTypeConfig = {
  type: string;
  label: string;
  affects_score: boolean;
  score_value?: number; // for the team that did it
  requires_player: boolean;
  color: "green" | "yellow" | "red" | "blue" | "gray";
  icon: string;
};

export type Season = {
  id: string;
  sport_id: string;
  school_id?: string | null;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  standings_config: {
    points_win: number;
    points_draw: number;
    points_loss: number;
    /** Cup stages this league runs inside its own season (phase-bt), e.g.
     *  ["cup","super_cup"] for ACPL or ["fa_cup","champions_league"] for AFA. */
    stages?: CompetitionStage[];
  };
  /** When set, this season's cup stages rank teams from a DIFFERENT season's
   *  league table instead of their own (phase-bt) — e.g. a new term's Agha
   *  Cup still owed against last term's final standings. Null = use own. */
  standings_source_season_id?: string | null;
  /** Ambassador-provisioned team size for football (9/10/11-aside); null = sport default (phase-l). */
  squad_size?: number | null;
  /** Post-season series length (phase-r). */
  playoff_format: "best_of_3" | "best_of_5" | "best_of_7";
  /** How many matchdays the regular season runs for, before playoffs (phase-s). */
  regular_season_matchweeks?: number | null;
  /** Standalone knockout event, not a real league — seedable from any school's
   *  teams, excluded from the public Standings tab / league picker (phase-ab). */
  is_tournament?: boolean;
  /** Auto-created per-sport "Friendlies · {Sport}" container season (phase-ad).
   *  Carries is_tournament=true too, inheriting every public-picker exclusion;
   *  admin bracket/promo pickers skip it via this flag. */
  is_friendlies?: boolean;
  /** Football competition lineage (phase-bc): a cup / super-cup season points
   *  back to the league season it was spawned from. Null on standalone leagues. */
  parent_season_id?: string | null;
  /** 'fa_cup' / 'champions_league' added in phase-BH for Ashesi's AFA. */
  competition_kind?: "league" | "cup" | "super_cup" | "fa_cup" | "champions_league" | null;
  created_at: string;
  sport?: Sport;
  school?: School;
};

export type School = {
  id: string;
  name: string;
  short_name: string;
  slug: string;
  primary_color: string;
  logo_url: string | null;
  /** Hidden schools drop out of public directories/onboarding but keep their leagues' history (phase-y). */
  is_active?: boolean;
  created_at: string;
};

export type UserPreferences = {
  user_id: string;
  favorite_season_ids: string[];
  onboarding_completed: boolean;
  updated_at: string;
};

export type Team = {
  id: string;
  name: string;
  short_name: string;
  slug: string;
  logo_url: string | null;
  primary_color: string;
  secondary_color: string;
  /** Archived teams (match history exists) drop out of new-match pickers but keep their pages (phase-x). */
  is_active?: boolean;
  created_at: string;
};

export type SeasonTeam = {
  id: string;
  season_id: string;
  team_id: string;
  group_name: string | null;
  team?: Team;
  season?: Season;
};

export type Player = {
  id: string;
  team_id: string;
  name: string;
  jersey_number: number;
  position: string | null;
  secondary_position: string | null;
  photo_url: string | null;
  athlete_key?: string | null;
  status?: "active" | "retired" | "alumni";
  /** Explicit height property surfaced on Transfer Market blocks (phase-l). */
  height_cm?: number | null;
  /** On the open recruitment market — no active team alignment (phase-af). */
  is_free_agent?: boolean;
  /** Permanent squad role set by the coach (phase-bf). At most one captain and
   *  one vice-captain per team. The per-MATCH armband lives on match_lineups,
   *  so a substitution handover never rewrites the squad's standing roles. */
  squad_role?: "captain" | "vice_captain" | null;
  is_active: boolean;
  created_at: string;
  team?: Team;
};

export type StaffRole = "head_coach" | "assistant_coach" | "manager" | "physio";

/** Coaching staff (phase-bf). Deliberately NOT players: staff never enter
 *  rosters, lineups, statistics or transfer logic. */
export type TeamStaff = {
  id: string;
  team_id: string;
  name: string;
  role: StaffRole;
  photo_url: string | null;
  is_active: boolean;
  created_at: string;
};

export type MatchStatus =
  | "scheduled"
  | "live"
  | "halftime"
  | "finished"
  | "postponed"
  | "cancelled";

/** One league season hosts multiple competitions (phase-bt): the league itself
 *  plus any cup stages. 'league' is the default for every ordinary fixture. */
export type CompetitionStage = "league" | "cup" | "super_cup" | "fa_cup" | "champions_league";

export type Match = {
  id: string;
  season_id: string;
  home_team_id: string;
  away_team_id: string;
  scheduled_at: string;
  venue: string;
  status: MatchStatus;
  current_period: number;
  period_start_time: string | null;
  clock_running: boolean;
  home_score: number;
  away_score: number;
  home_sets: number[] | null;
  away_sets: number[] | null;
  /** Football regulation half length in minutes (phase-bx). Officials set it
   *  per match — 30' women's halves, 40' schools games — so the live clock and
   *  auto-stamped minutes count correctly. NULL = the 45-minute standard. */
  period_length_minutes?: number | null;
  /** Penalty shootout tally (phase-bw). Derived by the score trigger from
   *  shootout_goal events — never written by the client. NULL when no
   *  shootout was taken; the match score itself stays at the drawn result. */
  home_shootout_score?: number | null;
  away_shootout_score?: number | null;
  /** Basketball timeout counters, synced live to every device + public view (phase-ag). */
  home_timeouts_left?: number;
  away_timeouts_left?: number;
  scorer_id: string | null;
  matchday: number | null;
  /** Classification (phase-ad): friendlies score live like any match but never
   *  touch standings, leaderboards, or brackets. */
  match_type?: "league" | "tournament" | "friendly";
  /** Competition stage inside a single league season (phase-bt): 'league' for
   *  regular fixtures, or the cup competition this match belongs to. Absent on
   *  rows read before the migration — always coalesce to 'league'. */
  stage?: CompetitionStage | null;
  /** Basketball playoff series linkage (phase-bb): set when this match is one
   *  game of a best-of-N series. game_number is 1-based within the series. */
  playoff_series_id?: string | null;
  series_game_number?: number | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  /** Auto-generated WhatsApp/Instagram-ready recap graphic — a pure Cloudinary
   *  URL transform saved once the match finishes (phase-bq, audit Fix 21). */
  recap_card_url?: string | null;
  /** True when this finished match's result was awarded by forfeit/walkover
   *  rather than played (phase-cb, audit H4). */
  is_forfeit?: boolean;
  forfeit_reason?: string | null;
  home_team?: Team;
  away_team?: Team;
  season?: Season & { sport?: Sport };
};

export type MatchEvent = {
  id: string;
  match_id: string;
  event_type: string;
  team_id: string;
  player_id: string | null;
  assist_player_id: string | null;
  period: number;
  match_minute: number | null;
  details: Record<string, unknown> | null;
  created_at: string;
  created_by: string;
  /** Monotonic per-match ordering authority assigned server-side (Phase J). */
  sequence?: number | null;
  /** Soft-delete: non-null means the event was voided and must be ignored by all aggregates. */
  voided_at?: string | null;
  voided_by?: string | null;
  updated_at?: string | null;
  team?: Team;
  player?: Player;
  assist_player?: Player;
};

/** True for ledger rows that still count (not voided). */
export function isActiveEvent(e: { voided_at?: string | null }): boolean {
  return e.voided_at == null;
}

export type Standing = {
  season_id: string;
  team_id: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_diff: number;
  points: number;
  team?: Team;
};

export type AdminUser = {
  id: string;
  user_id: string;
  role: "super_admin" | "scorer";
  name: string;
  created_at: string;
};

export type CompetitionType = "league" | "cup" | "super_cup";

export type Competition = {
  id: string;
  name: string;
  season_id: string;
  sport_id: string;
  type: CompetitionType;
  created_at: string;
};

export type FormationPosition = {
  role: string;
  x: number;
  y: number;
};

export type Formation = {
  id: string;
  sport_id: string;
  name: string;
  positions: FormationPosition[];
  created_at: string;
};

export type LineupEntry = {
  id: string;
  match_id: string;
  team_id: string;
  player_id: string;
  role: string;
  x: number;
  y: number;
  is_starter: boolean;
  created_at: string;
};

export type CompetitionMatch = {
  id: string;
  competition_id: string;
  home_team_id: string;
  away_team_id: string;
  week: number | null;
  round: string | null;
  status: MatchStatus;
  scheduled_at: string | null;
  created_at: string;

  home_team?: Team;
  away_team?: Team;
  competition?: Competition;
};

export type PlayerMatchStats = {
  id: string;
  match_id: string;
  player_id: string;

  points: number;

  fg2_made: number;
  fg2_attempts: number;

  fg3_made: number;
  fg3_attempts: number;

  rebounds: number;
  assists: number;
  steals: number;
  turnovers: number;

  goals: number;
  yellow_cards: number;
  red_cards: number;
  saves: number;
  clean_sheet: boolean;

  created_at: string;

  player?: Player;
};
export type MatchLineup = {
  id: string;
  match_id: string;
  team_id: string;
  player_id: string;
  role: string | null;
  x: number | null;
  y: number | null;
  is_starter: boolean;
  /** Tactical slot key, e.g. "gk", "lcm" (phase-l). */
  slot_id: string | null;
  /** Human-readable formation slot, e.g. "GK", "LCM" (phase-n). */
  position_in_formation: string | null;
  jersey_number: number | null;
  /** Wearing the armband for THIS match (phase-bf). Seeded from the squad
   *  captain, then reassigned in-match if the captain is substituted off. */
  is_match_captain?: boolean;
  /** Non-null once the lineup was submitted — only then is it publicly visible. */
  submitted_at: string | null;
  created_at: string;

  player?: Player;
};

export type Substitution = {
  id: string;
  match_id: string;
  team_id: string;
  player_out_id: string;
  player_in_id: string;
  minute: number | null;
  created_at: string;

  player_out?: Player;
  player_in?: Player;
};

/** Single-elimination bracket node (phase-aa). Round 1 is the widest round;
 *  the winner of a node advances into parent_node_id (even positions → slot A,
 *  odd → slot B). match_id links the real fixture once both teams are known. */
export type TournamentNode = {
  id: string;
  season_id: string;
  /** Which competition stage of the season this bracket belongs to (phase-bt). */
  stage?: CompetitionStage | null;
  round_number: number;
  position: number;
  team_a_id: string | null;
  team_b_id: string | null;
  seed_a: number | null;
  seed_b: number | null;
  parent_node_id: string | null;
  match_id: string | null;
  created_at: string;

  team_a?: Team | null;
  team_b?: Team | null;
  match?: Match | null;
};

export type PlayoffSeriesStatus = "pending" | "in_progress" | "complete";

/**
 * Basketball-only best-of-N playoff series (phase-bb). One series per bracket
 * node; each game is a real `matches` row linked via matches.playoff_series_id.
 * Wins/status/winner are recomputed from finished games by a DB trigger — never
 * hardcoded — so score corrections and reversals recalculate the bracket.
 */
export type PlayoffSeries = {
  id: string;
  season_id: string;
  node_id: string;
  round_number: number;
  position: number;
  best_of: number;
  required_wins: number;
  team_a_id: string | null;
  team_b_id: string | null;
  seed_a: number | null;
  seed_b: number | null;
  team_a_wins: number;
  team_b_wins: number;
  winner_team_id: string | null;
  status: PlayoffSeriesStatus;
  created_at: string;

  team_a?: Team | null;
  team_b?: Team | null;
  winner_team?: Team | null;
  games?: Match[];
};

/** "Bring Fenrix to your school" lead-capture submission (phase-ae). */
export type DemoRequest = {
  id: string;
  name: string;
  school_email: string;
  role: "coach" | "director" | "student" | "other";
  message: string | null;
  created_at: string;
};

export type TransferType = "loan" | "permanent" | "free";

/** Transfer Market ledger entry (phase-n). */
export type Transfer = {
  id: string;
  player_id: string;
  from_team_id: string | null;
  to_team_id: string | null;
  season_id: string | null;
  transfer_type: TransferType;
  transfer_date: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  player?: Player;
  from_team?: Team;
  to_team?: Team;
  season?: Season;
};

/** Singleton homepage promo config (phase-ac): countdown banner + featured tournament flyer. */
export type SiteSettings = {
  id: number;
  is_countdown_active: boolean;
  countdown_target_time: string | null;
  countdown_label: string;
  featured_tournament_id: string | null;
  flyer_image_url: string | null;
  flyer_title: string | null;
  /** Admin-pinned match for Home's marquee banner — wins over the auto-picked
   *  live/next match while it's still on today's board. */
  featured_match_id: string | null;
  /** League-office switch gating coach transfer invites (phase-af). */
  transfer_window_open?: boolean;
  updated_at: string;
};

/** Coach-initiated roster invite awaiting league-office action (phase-af).
 *  Players have no accounts — the admin records the player's answer and
 *  Complete runs the atomic move (roster + free agency + transfers ledger). */
export type TransferRequestStatus = "pending" | "approved_by_player" | "rejected" | "completed";

export type TransferRequest = {
  id: string;
  player_id: string;
  source_team_id: string | null;
  destination_team_id: string;
  initiated_by: "coach" | "admin";
  status: TransferRequestStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;

  player?: Player;
  source_team?: Team | null;
  destination_team?: Team;
};

export type ContentType = "hero_spotlight" | "announcement" | "editorial_feature";

export type SiteContent = {
  id: string;
  type: ContentType;
  title: string;
  subtitle: string | null;
  body: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_href: string | null;
  is_active: boolean;
  priority: number;
  published_at: string;
  expires_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Admin-managed sponsor placement (phase-bo, audit Fix 24). `slot_name`
 *  identifies where it renders — "footer" today, more slots later. */
export type SponsorSlot = {
  id: string;
  slot_name: string;
  sponsor_name: string;
  logo_url: string | null;
  link_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

/** Post-match photo, admin-uploaded (phase-bp, audit Fix 20). */
export type MatchPhoto = {
  id: string;
  match_id: string;
  photo_url: string;
  caption: string | null;
  uploaded_by: string | null;
  created_at: string;
};

/** Self-serve Coach/Athlete registration record (phase-br, audit Fix 23).
 *  Separate from `user_roles` — approving a profile is a manual admin call,
 *  not an automatic permission grant. */
export type ProfileRole = "coach" | "athlete";
export type ProfileStatus = "pending" | "active" | "rejected";

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: ProfileRole;
  status: ProfileStatus;
  created_at: string;
  updated_at: string;
};

export type PlayerStats = {
  player_id: string;

  // Football Performance Fields
  goals: number;
  assists: number;
  yellow_cards: number;
  red_cards: number;
  saves: number;
  /** Finished matches this keeper's team conceded zero (derived from the submitted lineup GK). */
  clean_sheets: number;
  /** Shots on target — football, derived from shot_on_target events (phase-ah). */
  shots_on_target?: number;
  /** Goals conceded while the submitted GK — football keepers (phase-ah). */
  goals_against?: number;
  /** Shots off target / blocked, tackles, interceptions, clearances (phase-bg/bi). */
  shots_missed?: number;
  tackles?: number;
  interceptions?: number;
  clearances?: number;
  shots_blocked?: number;
  /** phase-bn: the view returns 0 until a game clock is captured; kept
   *  optional and honest rather than typed as always-present. */
  minutes_played?: number;

  // Basketball Performance Fields
  two_pointers_made: number;
  two_pointers_attempted: number;
  three_pointers_made: number;
  three_pointers_attempted: number;
  free_throws_made: number;
  free_throws_attempted: number;
  rebounds: number;
  /** phase-bn — the console records these; the view splits them out. */
  offensive_rebounds?: number;
  defensive_rebounds?: number;
  steals: number;
  blocks: number;
  /** phase-bn basketball fundamentals — no box score is credible without them. */
  turnovers?: number;
  personal_fouls?: number;
  technical_fouls?: number;

  // Volleyball Performance Fields (phase-bl / phase-bn)
  vb_kills?: number;
  vb_aces?: number;
  vb_blocks?: number;
  vb_block_assists?: number;
  vb_digs?: number;
  vb_set_assists?: number;
  vb_attack_errors?: number;
  vb_service_errors?: number;
  vb_reception_errors?: number;
  vb_other_errors?: number;
  vb_points?: number;

  // Derived Performance Metrics.
  // NOTE: these are NOT columns on the player_stats view — the view returns the
  // raw made/attempted counts and the client computes the percentages (see
  // lib/stats/basketball.ts). Optional so a raw view row satisfies the type
  // without claiming a field the database does not return.
  field_goal_percentage?: number;
  three_point_percentage?: number;
  free_throw_percentage?: number;
};

/**
 * One row of the phase-bn `player_season_stats` view — the same aggregates as
 * `PlayerStats`, but scoped to a single (player, season) instead of a lifetime.
 */
export type PlayerSeasonStats = {
  player_id: string;
  season_id: string;
  appearances: number;
  goals: number;
  assists: number;
  yellow_cards: number;
  red_cards: number;
  own_goals: number;
  saves: number;
  shots_on_target: number;
  shots_missed: number;
  tackles: number;
  interceptions: number;
  clearances: number;
  shots_blocked: number;
  two_pointers_made: number;
  two_pointers_attempted: number;
  three_pointers_made: number;
  three_pointers_attempted: number;
  free_throws_made: number;
  free_throws_attempted: number;
  rebounds: number;
  offensive_rebounds: number;
  defensive_rebounds: number;
  steals: number;
  blocks: number;
  turnovers: number;
  personal_fouls: number;
  technical_fouls: number;
  vb_kills: number;
  vb_aces: number;
  vb_blocks: number;
  vb_digs: number;
};