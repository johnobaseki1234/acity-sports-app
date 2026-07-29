# Fenrix — Pending Feature Backlog

> **2026-07-25 update:** Points 3, 4, 6, and 8 below were executed on explicit
> instruction the same day. Sections 1, 2, 3, and 8 are now DONE — kept below
> with a "✅ DONE" marker for history, since the user may reference "point N"
> again. Sections 5, 6 (single-season restructuring), and 7 remain
> documentation-only, not authorized.

> **Status:** Documentation only. Nothing in this file has been built or executed.
> Logged 2026-07-25 from a verbal walkthrough. Do NOT implement any item here until
> the user explicitly says to proceed with it by name — this file is the source of
> truth for "what was discussed," not an authorized work order.

---

## 1. ✅ DONE (2026-07-25) — Full competition reset

The `/admin/reset` "Reset Competition Data" tool already exists and does exactly
what was asked: zeroes standings, wins/losses/streaks, matches, events, brackets,
series — for **every** season, including both ACBL and ACPL — while keeping
teams, players, rosters, coaches, and schools untouched. It requires typing
`RESET COMPETITION DATA` to confirm.

**It has never been executed.** The previous session's ACBL cleanup was a
narrow, surgical fix for 21 specific corrupted "ghost" matches (voided events
but `status` stuck on `finished`) — that is NOT the same as a full reset, which
is why standings weren't at zero afterward. When the user says go, run the real
tool instead of a manual patch.

## 2. ✅ DONE (2026-07-25) — Admin: delete a match entirely

Today `MatchForm` only supports **Cancel** (sets `status: 'cancelled'`); there is
no way to fully delete a scheduled/finished match so it disappears from
fixtures, standings, and everywhere else. Needed: a real "Delete match" admin
action that removes the `matches` row outright (cascades `match_events`,
clears any `tournament_nodes.match_id` / `playoff_series` link it was feeding).
Confirmed feasible, no schema blockers.

## 3. ✅ DONE (2026-07-25) — Admin dashboard scope: ACBL + ACPL only

Executed exactly as scoped:
- **Central University deleted entirely** — school row, its "Cen Lig" season
  (was already empty: 0 teams, 0 matches), gone completely.
- **Ashesi University's placeholder seasons cleared** (ABA, AFA, and Varsity —
  Varsity was clearly Ashesi test data too, included per "clear Ashesi's
  current test data"): all their teams + players deleted. The Ashesi
  University **school row itself was kept** (now an empty shell) for the real
  rebuild in section 5, once real team names are supplied.
- **Two more orphan test seasons also removed** (no school, unrelated to any
  real system): Carabao cup, CENLIG1.
- **Critical safety check performed before deleting:** one team named
  "Vikings" appeared in Ashesi's Varsity roster but turned out to be the SAME
  team as ACPL's real "Vikings" (shared team id, verified via season_teams
  cross-reference across every candidate team). That team was excluded from
  deletion — only its Varsity registration row was removed; the team and its
  real ACPL/Agha Cup history are untouched.
- Confirmed live: only ACBL Season 8, ACPL Season 1 (+ its Agha Cup/Super
  Cup), ACWPL Season 1, and the system "Friendlies · Basketball" container
  remain. ABA/AFA/Cen Lig/Varsity/Carabao cup/CENLIG1 confirmed gone from
  fixtures/standings/everywhere.

## 4. Standings/Stats "start tab" should respect followed leagues

User wants: when opening the Standings (or the general "start" stats surface),
show data for the leagues they selected during onboarding ("leagues of
interest"); if they selected nothing, show all leagues. This pattern **already
exists** on the Leaders page (`useLeagueOfInterest` + `followedSeasons` +
"All" fallback) — it needs to be extended to the Standings page, which
currently doesn't have this filtering.

## 5. Ashesi University — real football (AFA) structure

> **REVISED 2026-07-26** by a second, much more specific walkthrough from the
> user. This supersedes the earlier draft of this section — several details are
> now the OPPOSITE of what was first recorded (FA Cup runs first, group stage
> is SINGLE not double round-robin, the league play-off is 3v5 + 4v6 for TWO
> spots not 3v4 for one, tiebreakers are settled). The previously "UNCLEAR"
> flags are resolved. **ABA (Ashesi basketball) is explicitly NOT to be
> built** — the user will set it up themselves, since basketball reuses the
> ACBL shape end-to-end.

**Competition order: FA Cup → Main League → Champions League.**

### 5a. FA Cup (runs FIRST, standalone)
- 6 teams in **2 groups of 3**.
- **SINGLE round-robin** inside each group — every team plays the other two
  **once** → 2 games per team, 3 games per group, **6 group games total**.
- **Top 2 from each group** (4 teams) advance, cross-seeded: **A1 v B2** and
  **B1 v A2** — so the group winners can only meet in the final.
- **Semifinals → Final, single matches** (reuses the existing single-elim
  `tournament_nodes` engine).

### 5b. Main League
- 6 teams, **double round-robin** → 10 games per team, **30 total** — the exact
  shape ACPL already uses, so the existing generator applies unchanged.
- **Tiebreakers: same logic as ACPL** (goal difference etc.). *Resolved — the
  user confirmed "same logic as the ACPL", so no new standings config needed.*
- **Top 2 qualify directly to the Champions League.**
- **3rd v 5th and 4th v 6th**, one game each. Both winners also qualify →
  Champions League field is **4 teams**.

### 5c. Champions League
- **4 teams** (2 league qualifiers + 2 play-off winners).
- **Semifinals are TWO-LEGGED** (home & away, decided on aggregate).
- **Final is a SINGLE game.**
- The two-legged tie is a **genuinely new engine capability** — a third pattern,
  distinct from both the single-match knockout AND the basketball best-of-N
  series (both legs are always played and summed; there is no "first to N").
  Shipped as `two_legged` + `leg2_match_id` on `tournament_nodes` with an
  aggregate-aware `advance_bracket_winner` trigger — see
  `supabase/phase-bh-afa-group-stage-and-two-legged-ties.sql`.

### 5d. Build status (2026-07-26)
- ✅ `supabase/phase-bh-afa-group-stage-and-two-legged-ties.sql` written —
  adds `fa_cup`/`champions_league` competition kinds, `season_teams.group_label`
  for group stages, and two-legged aggregate ties. **Needs running in the
  Supabase SQL Editor.**
- ✅ `src/lib/football/groupStage.ts` — pure group draw, single round-robin,
  and cross-over semifinal seeding. Verified over 500 randomised draws.
- ⛔ **Blocked: the 6 AFA team names have never been supplied.** Ashesi's
  school row exists but has zero seasons and zero teams. Teams carry no
  `school_id` — they attach to a school through `season_teams` — so the teams
  and the AFA seasons must be created together, and that needs real names.
- ⏳ Not yet built: the admin generation flows (group draw UI, CL bracket with
  two-legged semis) and the public group-table rendering.

### 5d. Ashesi Basketball — "Summer League"
- 6 teams, double round-robin (each plays every other twice), 10 games per
  team, most points wins. **Same shape as ACBL's normal league format** —
  directly reusable, no new engine needed. No cup/Champions League mentioned
  for basketball at Ashesi (yet).

### 5e. ✅ DONE (2026-07-25) — Shot flow + Tackles

Shipped: a unified "Shot" section in the football scorer console (mirrors
basketball's 2PT/3PT made/missed picker) — press Shot → **On Target** (saved,
`shot_on_target`) or **Off Target** (`shot_missed`, new) → then the standard
player picker. **Goal stays a separate button**, unchanged — it's the score
outcome, not a Shot-flow branch. A plain **Tackle** button was also added
(shows up automatically in the generic event grid).

`shot_on_target` had actually been dead since phase-ah: the `shots_on_target`
column existed on `player_stats` but no event-type config entry ever let a
scorer create one — same class of bug as the earlier standalone-assist issue.
Fixed by adding `shot_on_target`, `shot_missed`, `tackle` to football's
`sports.event_types` (done live via REST) and explicitly excluding the first
two from the generic grid (`SHOT_OUTCOME_TYPES` filter in `ScorerConsole.tsx`)
so there is exactly one path to log either — no double-logging risk.

**⚠️ One piece still needs the Supabase SQL Editor:** `supabase/phase-bg-football-shot-tackle-stats.sql`
adds the `shots_missed` and `tackles` columns to the `player_stats` view (a
view replacement = DDL, can't run via REST from this workstation — see
[[project_db_access_blocked]]). Until it's run, those two columns don't exist,
so the new football team-stats cards for Shots Off Target / Tackles will show
nothing (not zero — the column read will just be absent) even though the
scorer buttons already work and are logging real events. Run that file, then
the cards populate automatically — no further code change needed.
"Shots" as a total is intentionally not its own column — compute it as
`goals + shots_on_target + shots_missed` wherever needed.

## 6. Single-season restructuring (ACPL League + Agha Cup + Super Cup)

User wants League, Agha Cup, and Super Cup presented/stored as **one** ACPL
Season 1 record instead of the current model (3 separate `seasons` rows linked
by `parent_season_id` + `competition_kind`, surfaced together via the
`CompetitionStages` nav). **Confirmed technically possible** — but a real
migration, not a UI tweak: would mean introducing a "stage" concept scoped
within a single season (on `matches`, `tournament_nodes`, `playoff_series`)
and reworking the admin generation flows (`generateAghaCup`, `setupSuperCup`,
the bracket seeding panel) plus every page that currently branches on
`competition_kind`/`parent_season_id`. **Not authorized — explicitly told to
wait until instructed.**

## 7. AI Rulebook / League Setup Copilot

User asked again, wants a clear answer: **yes, this is possible.** Flow: admin
uploads a league rulebook (PDF/doc) → AI extracts structured competition rules
→ produces a reviewable "Competition Blueprint" → admin approves → Fenrix
auto-provisions the season(s) (teams, format, matchweeks, points system,
qualification/playoff/cup rules, tie-breakers, eligibility, dates, venue
rules, match duration, substitution rules).

This maps cleanly onto schema that already exists (`standings_config`,
`regular_season_matchweeks`, `playoff_format`, `competition_kind`,
`parent_season_id`) — the AI's job is mostly "PDF → those fields," with a
human-in-the-loop approval gate before anything writes, per the user's own
spec from an earlier conversation.

**Real blocker:** no AI provider is currently wired up. `ANTHROPIC_API_KEY` is
present in `.env.local` but **empty** — this needs a real key before any of
this can run. This would also be the natural mechanism to onboard Ashesi's AFA
structure (section 5) instead of hand-building it from a dictated description.

## 8. Already done (confirmed, no action needed)

- **"Live Telemetry" badge removed** from the Season Shot Chart on the public
  player profile page (kept, correctly, on the live in-match drawer). Shipped
  in an earlier phase (BE). Re-confirmed 2026-07-25 per user's repeated ask —
  nothing further to do here unless new info surfaces.
- **Public "REEL" buttons removed** from the play-by-play feed (also phase BE).
  User wants a real highlight-reel button back later, once video equipment
  exists — noted as a future idea, not scoped yet.

## 9. Social media match recaps (user's own plan, not a Fenrix build item)

Since in-app AI match-recap notifications aren't feasible yet (no AI provider,
per the standing [[project_notifications_gap]] memory), the user's plan is to
post match recaps to social media directly to drive traffic to the app. This
is the user's own external workflow — no Fenrix feature requested here, just
noting it so a future session understands why AI recap notifications aren't a
priority right now.
