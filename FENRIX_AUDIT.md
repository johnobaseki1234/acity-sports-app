# FENRIX SPORTS — PRODUCTION AUDIT

**Date:** 2026-07-31
**Scope:** Full platform — 253 TS/TSX source files, ~35,600 LOC, 47 SQL migration files, 3 sports, 12 admin modules, 3 scorer consoles.
**Method:** Direct source review of every major route, component, server action, API route, RPC and RLS policy. Typecheck (`tsc --noEmit`) and unit suite (`vitest`) executed.
**Perspective:** Product founder · ESPN product design · Sky Sports match experience · senior statistician · match commissioner · head coach · student athlete · campus fan · university sports director · Series-A investor · technical architect.

**Ground truth established during this audit:**
- `npx tsc --noEmit` — **clean, 0 errors.**
- `npx vitest run` — **136 tests, 10 files, all passing.**
- Test files cover only pure libraries. **0 component tests, 0 integration tests, 0 end-to-end tests** across 253 source files.

---

> **STATUS UPDATE - 2026-07-31, after two rounds of remediation.**
> Round 1 fixed every issue in **Section 3 (Critical)** of this audit.
> Round 2 cross-checked this audit against an independent Codex review and
> fixed the four real issues Codex caught that this report had under-rated -
> see **Section 3B**. Residual manual actions, both requiring the Supabase SQL
> Editor: apply `supabase/phase-bl-volleyball-career-stats.sql` (volleyball
> career totals) and `supabase/phase-bm-production-hardening.sql` (dev-grant
> revocation + scorer-token scoping). Sections 4-10 are unchanged and still
> describe outstanding work.

## 1. EXECUTIVE SUMMARY

### Overall product score: **6.8 / 10**
### Launch readiness: **NOT READY TODAY — 5–9 days of focused work from ready**

Fenrix is genuinely impressive for a single-founder build. The event-sourced ledger with soft-void semantics, DB-side score cascade, monotonic per-match sequencing, offline IndexedDB queue, three-device scorer split, token-based no-login scorer/coach doors, and pure-function stat libraries with 136 passing tests are architecture decisions I would expect from a small professional team, not one person. The football shot funnel — one entry point per attempt, so a save cannot exist without the shot that produced it — is a genuinely better design than what several commercial products ship.

That quality is not evenly distributed. The core loop (schedule → score → publish → stand) is strong. Everything ringing it — authorization on the API surface, the "reset" tool, statistical scoping, query scalability, accessibility, volleyball — is anywhere between thin and dangerous.

**Three things block a pilot today, and all three are cheap to fix:**

1. **Three service-role API routes have zero authentication.** Any anonymous person on the internet can mutate competition brackets and blast push notifications to your fans.
2. **The "Season Reset" tool is a global database nuke mislabelled as a season tool** — and its admin check is comparing against a role string that does not exist, so the feature is simultaneously broken *and* one typo-fix away from destroying every match in the system.
3. **`LiveDataRefresher` subscribes every visitor on every page to every match event in the database and calls `router.refresh()`.** A single live basketball game will trigger tens of thousands of full server re-renders. This does not fail at 20 users; it fails at 200, which is exactly the number a real Academic City derby will produce.

None of these are architecture problems. They are four files. Fix them and this pilots.

**The honest strategic assessment:** Fenrix is not yet "the operating system for university sports." It is an excellent **live-scoring and league-publishing product** with an admin console attached. The OS claim requires the things it currently does not have: eligibility/compliance, media capture, scheduling that respects venue and academic constraints, and a coach workflow deeper than a lineup picker. Those are earnable, but they are not built, and the pitch should not currently claim them.

---

## 2. SECTION-BY-SECTION SCORES

| # | Module | Score | One-line verdict |
|---|--------|-------|------------------|
| 1 | Architecture & data model | **8.5** | Event sourcing done properly; the ledger is the product's real moat |
| 2 | Authentication & roles | **6.0** | Three roles, clean RLS helpers — but no self-serve signup, no password reset, no MFA |
| 3 | **API route security** | **2.0** | **Three unauthenticated service-role endpoints. The single worst finding.** |
| 4 | Row-Level Security (DB) | **7.5** | Genuinely well-reasoned; gaps around finished matches and null-school seasons |
| 5 | Admin console — usability | **5.5** | Functional, flat, 12 undifferentiated nav items, no bulk actions, no audit log |
| 6 | Admin console — dangerous actions | **2.5** | **Global-wipe tool labelled "Season Reset"; broken guard** |
| 7 | League & season management | **7.0** | Genuinely sophisticated (lineage, child competitions, group stages) |
| 8 | Competition generation (brackets, RR) | **8.0** | Round-robin validated, byes handled, trigger-driven advancement self-heals |
| 9 | Scorer console — football | **8.0** | The shot funnel is best-in-class design |
| 10 | Scorer console — basketball | **7.5** | 3-column HUD, derived ejections, on-court-5; still never courtside-tested |
| 11 | Scorer console — volleyball | **6.0** | Rotation engine solid, but stats dead-end into no public surface |
| 12 | Scorer offline behaviour | **5.5** | Events queue; **clock/period/status changes do not** — the real failure mode |
| 13 | Undo / void / audit trail | **8.5** | Soft-void + DB cascade + restore is textbook |
| 14 | Match Centre — football | **8.0** | Broadcast hero, key incidents, ratings, real stat comparison |
| 15 | Match Centre — basketball | **7.5** | Box score, shot map, lead progression, period scores |
| 16 | Match Centre — volleyball | **3.0** | Two stat rows. Effectively unbuilt. |
| 17 | Live match experience / storytelling | **6.5** | Good data, weak narrative — no momentum, no win probability, no "what just happened" |
| 18 | Statistics — football | **7.0** | Deep event capture; career-only scoping and no per-90 metrics |
| 19 | Statistics — basketball | **6.0** | **No turnovers, no fouls, no minutes, no OREB/DREB split in the career view** |
| 20 | Statistics — volleyball | **2.5** | **Zero volleyball stats reach `player_stats`. Kills and aces vanish.** |
| 21 | Standings & tiebreakers | **5.5** | **No head-to-head; basketball sorted by points instead of win%** |
| 22 | Player profiles | **5.0** | Four football numbers, no career history, no awards, no per-match log |
| 23 | Team pages | **7.0** | Sport-aware rosters, GK/outfield split, staff, captains — solid |
| 24 | Fixtures | **7.5** | Calendar with per-day counts is the right shape |
| 25 | Discovery / search / navigation | **6.0** | Search loads the entire player table into browser memory |
| 26 | News / content (CMS) | **5.5** | Real CMS table, infinite feed — but manual, no scheduling, no social |
| 27 | Media (photo/highlights/stream) | **1.5** | **Does not exist.** No highlights, no galleries, no stream hooks |
| 28 | Transfers portal | **7.0** | Atomic RPC, coach recruit tab, window switch — well built |
| 29 | Notifications & push | **4.0** | Infrastructure exists, endpoints unauthenticated, no in-app inbox |
| 30 | Mobile / responsive / PWA | **7.0** | Sound SW strategy, safe-area handling; no 320px verification |
| 31 | Performance & scalability | **3.5** | **Global refresh storm + unbounded table fetches + no caching** |
| 32 | Branding & visual system | **8.5** | The Charter token system is real and enforced. Best non-engineering asset. |
| 33 | Accessibility | **3.0** | 1 focus ring, 0 sr-only, 9 clickable divs, partial reduced-motion |
| 34 | Test coverage | **4.0** | 136 good tests over pure libs; nothing above that line |
| 35 | Code quality & maintainability | **7.0** | Excellent comments, 18 `any`, one 2,556-line component |
| 36 | Documentation | **8.0** | Charter, phase logs, pending backlog — unusually disciplined |

---

## 3. CRITICAL ISSUES — MUST FIX BEFORE ANY PILOT

### C1. Unauthenticated service-role API routes
**Files:** [route.ts:16](src/app/api/competitions/sync/route.ts:16), [route.ts:12](src/app/api/notifications/key-moment/route.ts:12), [route.ts:9](src/app/api/notifications/match-ended/route.ts:9), [route.ts:8](src/app/api/notifications/match-started/route.ts:8)

All four routes instantiate `createAdminClient()` — the **service-role key, which bypasses every RLS policy in the database** — and perform zero authentication or authorization checks on the caller.

```
POST /api/competitions/sync   { "seasonId": "<any-uuid>" }
```
Anyone can run `runProgression()` against any season: seed brackets prematurely, generate fixtures, advance ties. Season IDs are exposed in public URLs (`/standings/football?season=<id>`), so no guessing is required.

```
POST /api/notifications/key-moment  { "matchId":"<public-id>", "eventType":"goal", "playerName":"<arbitrary text>" }
```
Anyone can push arbitrary notification copy, attributed to Fenrix, to every fan following either team. `playerName` is not validated. This is push-notification spoofing on your own users, on day one, with a URL a student will find in DevTools within a week.

**Fix:** Require a shared secret header (`x-fenrix-internal`) checked against an env var, or validate the caller's session/scorer-token and confirm they can score that match. The scorer console calls these fire-and-forget from the client, so the secret must be server-mediated — move the calls behind a server action, or have the client pass its scorer token and validate it in the route.

**Fix landed.** New `src/lib/auth/matchAccess.ts` exposes `authorizeMatchWriter(matchId, scorerToken?)`, which reuses the database's own predicates rather than inventing a credential: an authenticated console is checked with the existing `can_score_match()` RPC via its session cookie, and an anonymous `/score/[token]` device is checked with `scorer_token_resolve()`. All four routes now call it before touching the service-role client, and `/api/competitions/sync` additionally verifies the named match belongs to the season being advanced (a System_Admin bypasses the match requirement). `playerName` is sanitized — control characters stripped, collapsed whitespace, clamped to 60 chars — so it can no longer forge a second line of Fenrix copy on a lock screen.

Verified live against the running app, as an anonymous visitor:

| Request | Before | After |
|---|---|---|
| `POST /api/notifications/key-moment` | executed | `401 Not signed in` |
| `POST /api/notifications/match-started` | executed | `401 Not signed in` |
| `POST /api/notifications/match-ended` | executed | `401 Not signed in` |
| `POST /api/competitions/sync` | executed | `400 A valid matchId is required` |
| …with a random UUID token | — | `403 This scorer link is not valid for that match` |
| …with `'; DROP TABLE matches;--` | — | `403 Invalid scorer link` |
| …with `matchId: "not-a-uuid"` | — | `400 A valid matchId is required` |

---

### C2. "Season Reset" is a whole-database wipe, and its guard is broken
**Files:** [actions.ts:39](src/app/admin/reset/actions.ts:39), [constants.ts](src/app/admin/reset/constants.ts)

Two independent defects that compound:

**(a) The guard never passes.**
```ts
if (role?.role !== "admin") return { supabase, error: "Admins only." };
```
`user_roles.role` is constrained to `'System_Admin' | 'School_Scorer' | 'Student_User'`. The string `"admin"` cannot occur. **The reset tool is currently dead for everyone, including you.** It fails closed, which is the only reason this is not already a disaster.

**(b) It is not scoped to a season.**
`WIPE_ORDER` deletes **every row** in `match_events`, `match_lineups`, `playoff_series`, `tournament_nodes`, `matches` — with `.neq("id", "000…")`, i.e. unfiltered. Not this season. Not this school. Every match ever recorded, across ACBL, ACPL, ACWPL, Ashesi's AFA, cups, friendlies, and every historical season. The confirmation phrase is `RESET COMPETITION DATA`, which reads like a scoped operation.

The docs reinforce the misunderstanding — `docs/PENDING_FEATURES.md` describes it as resetting "every season, including both ACBL and ACPL" as if that were the desired behaviour. In a multi-school platform it is a platform-ending button.

**Fix, in order:** (1) correct the role string to `System_Admin`; (2) add a required `seasonId` parameter and scope every delete to it; (3) require the season *name* to be typed, not a generic phrase; (4) take a Supabase PITR snapshot before a pilot regardless.

**Fix landed (1-3).** The role check now compares against `System_Admin`, so the tool works for real admins for the first time. Both actions take a required `seasonId`; `resolveScope()` expands it to the season plus its child cup/super-cup stages (resetting a league without its own cup would strand a bracket), and **every delete now carries an explicit scope filter** — `match_events`/`match_lineups` by the in-scope match ids, `playoff_series`/`tournament_nodes`/`matches` by the in-scope season ids. There is no unfiltered branch left: with no matches in scope the child tables are skipped entirely.

The confirmation phrase is now the target season's own name, re-derived server-side from the database so a tampered client cannot lower the bar — a fixed constant becomes muscle memory and carries no information about what is being destroyed. The page gained a season picker, the preview lists exactly which seasons are in scope, and it now states how many fixtures elsewhere in the network will **not** be touched.

**(4) is still yours to do:** enable Supabase PITR before the pilot. I can't reach the project settings.

Not verified in-browser — `/admin/reset` correctly redirects to `/login` and I did not enter credentials. It typechecks and builds; exercise it once yourself against a throwaway season before trusting it.

---

### C3. Global realtime refresh storm — the system will not survive a real derby
**File:** [LiveDataRefresher.tsx](src/components/realtime/LiveDataRefresher.tsx)

Mounted in the root layout for **every visitor on every page**. It subscribes to `postgres_changes` on `match_events`, `matches`, and `match_lineups` with **no filter** — every row change anywhere in the database — and calls `router.refresh()` on a 600ms debounce.

Do the arithmetic for one basketball game:
- A scored basketball game produces ~150–250 ledger rows.
- Each row also fires an `UPDATE` on `matches` (the score-cascade trigger), so ~2 broadcasts per event.
- With 200 concurrent visitors, that is **~200 × ~200 = 40,000 full React Server Component re-renders**, each re-running that route's Supabase queries.
- Home alone runs 5 queries including `players.select("id, name")` across the whole table.

That is roughly **100,000+ database round trips per game from the fan side alone**, on top of every fan's own realtime channel. Supabase's free/pro connection and egress ceilings will be hit; Vercel function invocations will spike; the site will feel broken exactly when the most people are watching.

**Fix (do all four):**
1. Filter the subscription to matches the current page actually renders, or drop the global refresher entirely and give live surfaces their own scoped channels (the match view already has one).
2. Raise the debounce to 3–5s and add a max-frequency ceiling.
3. Suppress refresh when `document.visibilityState !== "visible"`.
4. Add `unstable_cache`/`revalidate` to the read-heavy server pages so a refresh is cheap.

**Fix landed (1-3).** The `match_events` and `match_lineups` subscriptions are gone — they were the high-volume ones and bought nothing, because no page outside a match view renders individual events, and the score-cascade trigger already writes every scoring change onto the `matches` row. Only `matches` is subscribed now.

Debounce is 4s with a hard 15s floor between refreshes, computed as `max(DEBOUNCE, MIN_INTERVAL - sinceLast)` — so a burst of 200 events costs **one** refresh per 15s window regardless of arrival rate. A hidden tab does no work at all; the visibility handler resyncs on return (still rate-floored, so tab-flicking can't hammer the server). `/score/` joined `/match/` and `/scorer/` on the self-managed opt-out list.

Worst case per client drops from unbounded to ≤4 refreshes/minute.

**(4) is not done** — no `revalidate` was added. That stays on the High list as M4.

---

### C4. Voided events still count toward MVP and volleyball profile stats
**Files:** [MvpCard.tsx:34](src/components/matches/MvpCard.tsx:34), [page.tsx:169](src/app/player/[id]/page.tsx:169)

```ts
.from("match_events").select(...).eq("match_id", matchId)   // no .is("voided_at", null)
```

The soft-void ledger is the integrity backbone of this product — 27 files correctly filter `voided_at`. These two do not.

Consequences: a scorer voids a mis-attributed goal; the scoreboard corrects (DB trigger), the box score corrects, the timeline corrects — **but the Man of the Match card still crowns the wrong player**, publicly, permanently. On the player profile, `aggregateVolleyball(rawEvents)` counts voided kills/aces/blocks, and `zoneEvents` plots voided shots on the shot map.

**Fix:** one-line `.is("voided_at", null)` on both queries. Then add a lint rule or a shared `fetchActiveEvents()` helper so this class of bug cannot recur.

**Fix landed.** Both queries now filter `.is("voided_at", null)`. On the player profile this also corrects the season shot map and the recent-form list, which were both plotting struck-off plays.

I did not add the shared helper — PostgREST's chained builder doesn't wrap cleanly without obscuring the query, and the explicit filter reads better at each call site. The recurrence guard stays open as a task.

---

### C5. Volleyball statistics never reach any public surface
**Files:** [phase-bi-…sql](supabase/phase-bi-football-interceptions-and-appearances.sql), [MatchCenter.tsx:76](src/components/matches/MatchCenter.tsx:76)

`src/lib/volleyball/stats.ts` is a genuinely good library — kills, attack errors, aces, service errors, blocks, block assists, digs, hitting %, serve %, MVP weighting, correct `.333` formatting. The dedicated console records all of it.

Then it dies. The `player_stats` view counts **zero** volleyball event types. `kill`, `ace`, `dig`, `attack_error`, `block_assist`, `reception_error` appear nowhere. The one overlap — `block` — is counted into the **basketball** `blocks` column, so a volleyball middle blocker's stats land in a basketball field. The Match Centre for volleyball renders exactly two rows: Points and Blocks. The leaders board has no volleyball tab.

A volleyball player at Academic City can play a full season, be recorded meticulously, and have a public profile showing nothing. **If volleyball is in the pilot, this is a launch blocker. If it is not, remove volleyball from the product surface before the pilot** — a visibly empty sport damages trust in the two that work.

**Fix landed (code), one step left (SQL).**

Everything ledger-derived now works immediately, with no migration:
- **Match Centre** — `buildVolleyballStatGroups()` replaces the two-row placeholder with five real groups: Match (sets won, attack points), Attack (kills, errors, terminal hitting %), Serve & Receive (aces, service errors, serve %, reception errors), Block & Defence (blocks, block assists, digs, set assists) and Errors. Untracked metrics return `null` with a `todo` string rather than a fake zero, matching the football/basketball convention.
- **Box score** — a dedicated `VolleyballTeamGrid` (PTS/K/ACE/BLK/DIG/AST/ERR/HIT%) replaces the generic grid that showed a meaningless always-zero fouls column. Players with no terminal touch are hidden unless nobody registered at all.
- **Player profile** — now calls the shared `computeVolleyballPlayerStats()` engine instead of a hand-rolled tally that counted 4 of the 14 recorded event types; a libero's entire contribution used to render as four zeroes.
- Hitting % is labelled **"(terminal)"** everywhere, because Fenrix logs rally-ending touches rather than every attempt — it reads high against DataVolley and says so rather than passing itself off as the standard metric.

**13 new unit tests** (`src/lib/match/volleyballStats.test.ts`) cover attribution, void filtering, negative hitting %, null-not-zero for no attempts, and sets-won coming from the match row rather than the ledger.

**Still to do — you must run this:** `supabase/phase-bl-volleyball-career-stats.sql` in the Supabase SQL Editor. It adds `vb_kills / vb_aces / vb_blocks / vb_block_assists / vb_digs / vb_set_assists / vb_attack_errors / vb_service_errors / vb_reception_errors / vb_other_errors / vb_points` to `player_stats` as trailing columns, and gives volleyball blocks their own column instead of landing in the **basketball** `blocks` field. A volleyball board was added to Leaders and reads those columns defensively (`?? 0`), so it renders its empty state until the migration lands — the same forward-compatible pattern `interceptions` used through phase-bi.

**Not browser-verified:** production has zero volleyball fixtures, and per your standing rule I did not insert test rows to check the UI. The logic is covered by the unit tests; the rendering needs one real volleyball match.

---

### C6. Unbounded table fetches on high-traffic pages
**Files:** [page.tsx:94](src/app/leaders/page.tsx:94), [page.tsx:151](src/app/player/[id]/page.tsx:151), [HeaderSearch.tsx:53](src/components/ui/HeaderSearch.tsx:53), [page.tsx:63](src/app/page.tsx:63)

- **Every player profile page** fetches `player_stats.select("*")` — the career row for *every player in the platform* — to compute one player's league rank.
- **Leaders** fetches `player_stats`, `player_game_counts`, all `season_teams`, all `players`, all `teams` client-side, unpaginated.
- **Header search** loads every active player, team and season into browser memory to build a client-side index.
- **Home** fetches every active team and every active player name on every render.

PostgREST caps responses at 1,000 rows by default. At Academic City (~200 players) this is merely wasteful. At three schools it starts silently truncating — **ranks become wrong and search results start disappearing with no error**. That is worse than failing loudly.

**Fix:** move ranking into a SQL view/RPC that returns one row; paginate leaders server-side; replace client-side search with a `text_search`/`ilike` RPC hitting the DB per keystroke (debounced).

**Fix landed** — without needing any SQL, since direct Postgres is unreachable from this machine.

- **Player profile** — no longer fetches every career row in the platform. It resolves the player's seasons, then the teams in those seasons, and fetches only ~15 named columns for that peer set. This is also the more correct definition: "3rd in the league" should mean *this* league, not every basketball player Fenrix has ever stored.
- **Leaders** — split into two phases. Phase 1 resolves the in-scope teams (active, non-tournament seasons); phase 2 fetches `player_stats`, photos and team slugs filtered to those teams. Previously it pulled everything and discarded most of it client-side.
- **Header search** — the in-memory index is gone. It now issues debounced (220ms) `ilike` queries with per-section limits (20 players / 12 teams / 10 leagues) and requires 2 characters. Verified live: typing `hum` produced `players?...&name=ilike.%hum%&limit=20` and returned exactly the one matching player.
- **Home** — the link directory is scoped to teams competing in an active season instead of two unbounded table reads on the highest-traffic route.

**One thing I caught while verifying my own fix:** scoping by team produced a `player_game_counts` request with ~200 UUIDs in a single `.in()` — a ~9KB URL, which is the same failure mode moved from the response to the request (proxies cap request lines around 8-16KB). Added `src/lib/supabase/batch.ts` (`chunk` / `fetchInChunks`, 100 ids per request) with 8 unit tests, and applied it on both the leaders and player-profile paths.

---

---

## 3B. CROSS-AUDIT vs. CODEX — WHAT THE SECOND OPINION CAUGHT

An independent Codex review scored Fenrix **7.0/10, YES WITH CONDITIONS**
(this report said 6.8/10, YES WITH CONDITIONS). The two audits agree on
substance. Codex's critical list, mapped against this one:

| Codex critical | This audit | Status |
|---|---|---|
| Service-role endpoints lack caller authorization | **C1** | Fixed round 1 |
| Admin reset checks `"admin"` not `"System_Admin"` | **C2** | Fixed round 1 |
| `player_stats` career/global used for leaderboards + profiles | **H3 / C6** | Fetch scoping fixed; season-awareness still open |
| Dev-open grants/policies still in production SQL | **T8** (rated tech debt) | **Under-rated — now fixed** |
| Score integrity can race (client patches score alongside DB trigger) | *missed* | **Now fixed** |
| Token RPCs allow cross-team void/restore/reattribute | **H5** (rated high) | **Under-rated — now fixed** |
| Volleyball token scoring incomplete | *missed* | **Now fixed** |

**Two genuine misses in this report**, both worth owning: the score-write race
and the volleyball token gap. Codex also correctly argued that two items this
audit filed as "high" or "tech debt" belonged on the critical list.

Codex additionally noted `npm run lint` fails — confirmed: `next lint` is
deprecated in Next 15 and drops into an interactive ESLint setup prompt, so
there is effectively **no working lint step**. Real, and still open.

---

### C7. Score integrity race — the client fought the database for the score
**File:** [ScorerConsole.tsx](src/components/scorer/ScorerConsole.tsx)

`trg_update_match_score` recomputes `home_score`/`away_score` by **summing the
whole ledger** on every event insert/update/delete. It is the single authority
and is right by construction. The console *also* patched the score from the
client, using `prevScores.home + score_value` — arithmetic on a snapshot taken
*before* the insert.

With the three-device split that is a classic lost update:

```
Home device reads 10-8, logs a 2-point basket.
Away device reads 10-8, logs a free throw.
Trigger (ledger-derived, correct):        12-9
Home device then writes its stale sum:    12-8   <- away's point silently gone
```

The public scoreboard loses points and stays wrong until some later event
happens to fire the trigger again.

The offline-flush path was worse — not a race but an unconditional
**double-count**. It replayed each queued event (firing the trigger, which
recomputed the score *including* those events), then re-read that
already-correct score and added the same deltas on top. Reconnecting after
logging three offline goals published six.

**Fix landed.** Both client score writes are deleted. The trigger is the only
writer; optimistic local state still updates instantly for the scorer, and the
authoritative value arrives over the realtime `matches` subscription. Volleyball
is unaffected — the trigger deliberately short-circuits for it (sets are not a
ledger sum), and volleyball never reaches this component.

---

### C8. Volleyball scorer tokens rendered a console that could not write
**Files:** [page.tsx](src/app/score/[token]/page.tsx), [VolleyballScorerConsole.tsx](src/components/scorer/VolleyballScorerConsole.tsx)

`/score/[token]` rendered `VolleyballScorerConsole` but passed no token, and
that console wrote directly to `match_events` / `matches`. A token device has
no Supabase auth session, so `can_score_match()` — which reads `auth.uid()` —
can only ever return false for it. **Every write failed.** A courtside
volunteer could open the link, tap through an entire set, and record nothing.

**Fix landed.** The console now takes `scorerToken` and routes all three
mutation paths (`insertMatchEvent`, `patchMatch`, `setVoided`) through the
`scorer_token_*` RPCs, mirroring `ScorerConsole` exactly. The token page passes
the token through.

---

### C9. Scorer-token links could edit the opposition's events
**File:** [phase-bk-scorer-tokens.sql](supabase/phase-bk-scorer-tokens.sql)

`scorer_token_void_event`, `_restore_event` and `_reattribute_event` checked
only that the token belonged to the match — so the **Home Scorer link could
void the away team's goals**, or move a goal onto an opposition player. These
links are forwarded to student volunteers over WhatsApp.

**Fix written — `supabase/phase-bm-production-hardening.sql`, needs applying.**
Adds `scorer_token_may_edit_event()`: `official` may edit anything on its match
(that is the commissioner role), while `home`/`away` may only touch events
belonging to their own team. Re-attribution additionally requires the new player
to be on the same team as the event.

---

### C10. Dev-mode write policies still shipped in the production SQL files
**Files:** [supabase-schema.sql](supabase-schema.sql), [fix-schools-rls.sql](supabase/fix-schools-rls.sql), [supabase-dev-access.sql](supabase-dev-access.sql)

`supabase-schema.sql` ends with blanket `grant insert, update, delete on all
tables ... to anon, authenticated` plus `create policy "Dev write X" ... using
(true)` for seven tables; `fix-schools-rls.sql` does the same for `schools`.
`anon` is the key shipped in every visitor's browser bundle, and Postgres ORs
policies together — one permissive `using (true)` defeats every strict policy
beside it. Worse, `supabase-schema.sql` actively invites a re-run:
*"Re-run supabase-dev-access.sql if you reset the DB."*

**Verified against the live database — this is latent, not active.** Probing
production with the anon key:

| Probe | Result |
|---|---|
| `INSERT` into teams / players / seasons / matches / schools | `401`, PostgreSQL `42501` — **RLS denied** |
| `UPDATE` on `matches` (no-op self-write, real row) | `200`, **0 rows affected — RLS filtered** |

So phase-f's strict policies *are* the live policy set, and the dev policies were
never applied to production. The initial `204 No Content` responses to anon
`UPDATE` were a false positive — they prove only that the table *grant* exists,
not that a permissive policy does; a denying policy filters to zero rows and
also returns 204. The INSERT error code (`42501` vs a validation code) is what
distinguishes the two, and it says RLS is holding.

**Codex was right that this is a serious footgun; it is not a live breach.**
The correct severity is High, not Critical — but the fix is cheap and the
downside of being wrong is total.

**Fix written — `supabase/phase-bm-production-hardening.sql`, needs applying.**
Drops any `Dev %` policy wherever it landed, revokes `INSERT/UPDATE/DELETE`
from `anon` (every legitimate anonymous write already goes through a
`SECURITY DEFINER` RPC; `demo_requests` INSERT is re-granted as the one
exception), and fixes the `alter default privileges` that made new tables
inherit anonymous write access. All three legacy files now carry a
**DO NOT RUN AGAINST PRODUCTION** header.


## 4. HIGH PRIORITY IMPROVEMENTS

> **STATUS — 2026-07-31, High-priority round complete.** Every H-item below is
> now addressed in code; details inline under each. Two require the Supabase SQL
> Editor to take full effect: **`supabase/phase-bn-stats-audit-scoring.sql`**
> (basketball fundamentals + `player_season_stats` + `can_score_match` gate +
> `admin_audit_log`) and the already-pending **`phase-bm`** (scorer-token
> scoping). Verification: `tsc` clean, **191 unit tests pass**, `next build`
> succeeds, `npm run lint` exits 0. Browser-verified: standings legend now
> states the ordering rule ("Ranked by: Points → Head-to-head → Goal
> difference → …" for football; "Win % → Head-to-head → …" for basketball),
> and player profiles render appearances + a per-match log with result badges.

**Fix summary (H1–H10):**
- **H1** — `computeStandings` rewritten with a configurable tiebreaker chain (`standings_config.tiebreakers`, no migration): real FIFA-style **head-to-head mini-league** (handles 3-way ties), plus win_pct / goal_diff / goals_for / goals_against / disciplinary. Basketball now defaults to **win-percentage** order, fixing both the wrong sort and the games-behind-vs-points-leader bug. Chain shown in the legend for auditability. 21 tests.
- **H2** — `player_stats` (phase-bn) gains **turnovers, personal fouls, technical fouls, OREB/DREB split**; the `PlayerStats` TS type stopped declaring fields the view never returned (the "type lie" is gone — percentages are marked as client-derived, not view columns).
- **H3** — new **`player_season_stats`** view keyed `(player_id, season_id)`; the two-engine disagreement closed at the source: the Leaders competition query now filters `status = 'finished'` + non-friendly, matching the career view, so a live match no longer leaks onto the boards.
- **H4** — scorer offline hardening: match-control writes (start / end period / next period) now go through `commitControl`, which **fails loudly** on offline/error instead of silently freezing on "Not started"; **local-first undo** works offline; queue flush **revalidates** each event against closed periods before replay (no resurrecting a point into a finished quarter).
- **H5 / C9** — scorer-token edit scoping — see C9 (phase-bm).
- **H6** — `can_score_match` (phase-bn) now requires the match be **live/scheduled** (no editing a finished result months later) and no longer treats a null-school season as open to every scorer; a separate admin-only `can_amend_match` covers corrections.
- **H7** — accessibility: a single global **`:focus-visible` volt ring** (was 1 focus style in the whole app), OS **reduced-motion** now honoured app-wide (was 2 classes), the ledger sheet got `role="dialog"` + Escape-to-close, and the `fx-meta` metadata token moved zinc-500 → zinc-400 to clear WCAG AA contrast everywhere it's used.
- **H8** — player profiles: **appearances** headline + a real **per-match log** (opponent, date, W/D/L badge, the player's own contribution line, links to the match) replacing the flat "last 10 event labels". Pure `buildPlayerMatchLog`, 13 tests.
- **H9** — **`admin_audit_log`** table (phase-bn, append-only, service-role writes) + an `/admin/audit` viewer; every destructive/state-changing admin action now writes a trail entry.
- **H10** — a shared **`requireAdmin` / `checkAdmin` guard** (`src/lib/auth/adminGuard.ts`) is now the first line of **every** admin server action across teams, players, matches, seasons, transfers, tournaments, competitions, content, network, staff, import, leads — defence in depth instead of trusting RLS alone. `resetTeam` (voids a team's whole history) is guarded and audited.

---

### Original findings (for reference)


### H1. Standings tiebreakers are not competition-grade
**File:** [standings.ts:45](src/lib/utils/standings.ts:45)

Current order: points → wins → goal difference → goals for → alphabetical.

**Missing head-to-head.** Every serious football competition (Premier League uses GD first; UEFA, La Liga, most African federations use head-to-head first) resolves level teams on their meetings. In a 6-team double round-robin — exactly ACPL's and AFA's shape — ties on points are not an edge case, they are the *expected* outcome. Deciding a champion alphabetically is a governance failure a sports director will notice immediately.

**Basketball is sorted by football logic.** `computeStandings` ranks basketball by `points` from `standings_config`. Basketball standings are **win percentage** ordered — that is the entire reason `gamesBehind` exists, and `enrichBasketballStandings` computes both correctly and then displays them under a points-sorted table. With unequal games played (guaranteed mid-season, and certain once postponements happen) the displayed order is wrong.

**Also missing:** forfeits/walkovers (no `match_status` for them), disciplinary points as a tiebreaker, and away-goals or aggregate handling shown in the table for two-legged ties.

**Fix:** add a `tiebreakers: string[]` array to `standings_config` (the column is already JSONB — no migration), implement `head_to_head`, `win_pct`, `goal_diff`, `goals_for`, `disciplinary`, and default basketball seasons to `["win_pct", "head_to_head", "point_diff"]`.

---

### H2. Basketball career stats are missing the fundamentals
**File:** [phase-bi-…sql](supabase/phase-bi-football-interceptions-and-appearances.sql)

The `player_stats` view has no **turnovers**, no **personal fouls**, no **minutes played**, and no **offensive/defensive rebound split** — despite the scorer console recording turnovers and fouls (the HUD has TO and PF buttons, and the ejection engine counts technicals).

Worse, `src/lib/supabase/types.ts` declares `PlayerStats` with `offensive_rebounds`, `defensive_rebounds`, `free_throw_percentage`, `field_goal_percentage`, `three_point_percentage` and `minutes_played` — **fields the view does not produce**. TypeScript reports them as `number`; at runtime they are `undefined`. That is a lie in the type system, and it will surface as `NaN` or `0` in a UI that trusts it.

No box-score-literate person will accept a basketball stat page without TO and PF. Add them (they are pure `count(*) filter` additions), split rebounds, and either compute minutes from the substitution ledger or delete the field from the type.

---

### H3. `player_stats` has no season dimension — every career number is all-time
The view aggregates across every finished non-friendly match ever played. There is no `season_id`. A player's profile shows lifetime goals, not "ACPL Season 1 goals."

`competitionStats.ts` was built to work around this for the Leaders page, and does so well — but that means **two different aggregation engines with two different rule sets**. `player_stats` filters `m.status = 'finished'`; `aggregateCompetitionStats` does not filter status at all, so live and scheduled matches enter the competition boards. Two surfaces, two answers, same question. That is exactly the class of inconsistency that destroys trust in a stats product.

**Fix:** rebuild `player_stats` as `player_season_stats` keyed `(player_id, season_id)`, and derive both career totals and per-competition boards from that one source.

---

### H4. Scorer console: offline mode only protects half the console
**File:** [ScorerConsole.tsx:920](src/components/scorer/ScorerConsole.tsx:920)

`logEvent()` queues to IndexedDB when offline — excellent. But `patchMatch()` does not. `startMatch`, `endPeriod`, `startNextPeriod` and the timeout counter all write directly and **none of them check the returned error**.

Real courtside failure: Wi-Fi drops in the sports hall (it will). The official presses **Start Match**. Nothing queues, nothing errors visibly, `setMatch` is never called optimistically — the console just sits on "Not started." The scorer presses it again. And again. When connectivity returns, none of those presses replay. The match never goes live, the event buttons never appear, and the two team-scorer devices — which wait on the realtime status flip — are dead too.

Additionally `undoLast()` queries the database for the latest active event, so **undo is impossible offline** — the single most important recovery action fails in the exact scenario it is needed.

**Fix:** route match-state patches through the same queue with last-write-wins on `updated_at`; surface every `patchMatch` error to the existing `raiseSyncAlert` banner; implement a local-first undo that voids the newest local event and reconciles on reconnect.

---

### H5. Scorer tokens have no role restriction on destructive actions
**File:** [phase-bk-scorer-tokens.sql](supabase/phase-bk-scorer-tokens.sql)

`scorer_token_void_event`, `scorer_token_restore_event` and `scorer_token_reattribute_event` check only that the token belongs to the match. The migration comments acknowledge this ("reachable by any role today… matching that existing behaviour").

Which means: the **Home Scorer link can void the away team's goals.** These links are handed to student volunteers and forwarded over WhatsApp. Combined with `scorer_token_update_match` letting the `official` token write `home_score`/`away_score` **directly, bypassing the ledger entirely**, a single leaked link can silently rewrite a result.

**Fix:** restrict void/restore/reattribute to events whose `team_id` matches the token's side (with `official` retaining full authority); remove `home_score`/`away_score` from `v_allowed` for non-volleyball sports so the trigger stays the sole score authority; add `expires_at` to tokens (kickoff + 4h) and rotate on match finish.

---

### H6. `can_score_match()` does not check match status or school for null-school seasons
**File:** [phase-f-auth-rls.sql](supabase/phase-f-auth-rls.sql)

Two gaps:
- **No status check.** A `School_Scorer` can insert or void events on a **finished** match — months later — retroactively rewriting results, standings, and every derived statistic, with no admin approval and no notification.
- **`s.school_id IS NULL` grants access to every scorer at every school.** Tournaments, friendlies containers and cross-school competitions all carry a null school. Any scorer in the network can score them.

**Fix:** add `AND m.status IN ('scheduled','live','halftime')` to `can_score_match`, and introduce a separate admin-only `can_amend_match()` for post-match corrections with an `event_amendments` audit table.

---

### H7. Accessibility is effectively unaddressed
Measured across the codebase:
- **1** focus-visible/focus-ring declaration in 253 files. Keyboard users cannot see where they are.
- **0** `sr-only` utilities. Icon-only buttons (theme toggle, follow, back, calendar arrows) are unlabelled to screen readers beyond the 95 `aria-*` attributes that do exist.
- **9** clickable `<div>`s — not focusable, not Enter/Space-activatable.
- `prefers-reduced-motion` covers exactly two classes; it does not cover `animate-pulse` (the live dot, the ejection banner), framer-motion transitions, or the ticker.
- Volt `#CCFF00` on charcoal `#0D0E10` is ~17:1 — excellent. But **volt-on-white and `text-zinc-500` on `#0D0E10` (~4.0:1)** appear throughout metadata rows and fail WCAG AA for body text.
- Live status is conveyed by colour + pulse alone in several places — a red/green colour-blind user cannot distinguish a crimson away-scorer banner from a volt official banner by hue.

A university is a public institution. Ghanaian and international accessibility expectations, plus basic institutional procurement checklists, will surface this. It is also a week of work, not a quarter.

---

### H8. Player profiles are too thin to motivate the athlete
**File:** [page.tsx:88](src/app/player/[id]/page.tsx:88)

A footballer's profile shows **Goals, Assists, Saves, Clean Sheets** — and last-10 raw event labels. That is it.

Missing everything an athlete would screenshot and post: appearances, minutes, match-by-match log, match ratings (the `matchRating.ts` engine exists and is unused here), season-by-season career history, cards, shot accuracy, tackles/interceptions (recorded, in the view, not displayed), any award or milestone, any comparison to teammates or the league.

This is the single biggest **retention** gap. Student athletes are the organic distribution channel for a campus sports product — they share their own numbers, and their friends install the app to see them. A four-number card gives them nothing to share. Everything needed is already in the database.

---

### H9. No audit log for administrative actions
`match_events` has a beautiful audit trail. Nothing else does. Who cancelled that fixture? Who archived that team? Who changed the scorer assignment? Who moved that transfer to completed? No record.

In a real league office with multiple staff, disputes about administrative changes are more common than disputes about scores. Add an `admin_audit_log` table written by every server action in `src/app/admin/**/actions.ts`.

---

### H10. Admin server actions rely entirely on RLS with no defence in depth
`saveTeam`, `deleteTeam`, `archiveTeam`, `resetTeam`, `setTeamHidden` and their siblings across the admin tree perform **no role check** — they simply issue queries and trust the policies. That works today. It stops working the moment anyone adds a `createAdminClient()` call to an admin action for convenience, or an RLS policy is loosened during a migration.

`resetTeam` in particular voids **every event a team ever produced across every match in history** with a single call and no confirmation phrase, no preview, and no scoping to a season.

Add a shared `requireAdmin()` guard (fixing the `"admin"`/`"System_Admin"` bug in the process) and call it first in every admin action.

---

## 5. MEDIUM PRIORITY IMPROVEMENTS

### M1. `ScorerConsole.tsx` is 2,556 lines
One file holds three sports, four roles, two write paths (direct + token), the offline queue, hotkeys, captaincy resolution, ejection tracking, on-court-5 management, six modal funnels and the entire render tree. It is well-commented — genuinely, unusually well-commented — but it is one file that no second engineer can safely change. Extract `useScorerWrites` (token/direct branching), `useOfflineQueue`, `useBasketballState`, and the sport-specific HUDs.

### M2. Live match storytelling is data, not narrative
Sky Sports' question is "what is happening and why does it matter?" Fenrix answers "here are the numbers." Missing: a momentum bar, a "since Q3" run indicator, personal-best flags mid-match ("career-high 24 points"), streak context ("5th straight win"), head-to-head history, and a scannable "key moments" strip above the fold. `keyIncidents.ts` and `matchPhases.ts` already compute much of the raw material.

### M3. No image optimization
**36 raw `<img>` tags, 1 `next/image` usage.** `next.config.ts` correctly whitelists the Supabase storage host, then almost nothing uses it. Team logos, player photos and full-bleed 16:9 news flyers ship at whatever resolution was uploaded, to phones on Ghanaian mobile data. This is the cheapest performance win available.

### M4. No caching strategy anywhere
Not one `export const revalidate` in `src/app`. `/transfers` explicitly sets `force-dynamic`. Every page view is a cold set of Supabase round trips. Standings, fixtures, team pages and player profiles change on the order of minutes, not milliseconds — `revalidate = 60` plus tag-based invalidation from the scorer would cut database load by an order of magnitude.

### M5. Realtime fan-out re-queries per subscriber
Both `LiveMatchView` and `ScorerConsole` respond to each `INSERT` broadcast by issuing a fresh `SELECT` to enrich the row with player/team joins. With 300 fans on a match page, one goal produces **300 identical enrichment queries**. Include the joined fields in the broadcast payload or hydrate from the roster already in client memory.

### M6. Basketball standings show `gamesBehind` computed from a points-sorted leader
Because `table[0]` is chosen by points rather than win percentage, `gamesBehind` can be computed against a team that is not actually leading. Fixing H1 fixes this.

### M7. Goalkeeper stats break on substitution
`clean_sheets` and `goals_against` in `player_stats` attribute the **entire match's** conceded goals to any player whose lineup slot is `gk`. A keeper substituted at half-time is charged with the second half's goals; a keeper who came on is charged with the first half's. If both are listed, both are charged the full amount — the same goals are double-counted across two players. Attribute against substitution timestamps, or document the limitation on the UI.

### M8. `player_stats.assists` conflates two sports and one football convention
The `ast` CTE counts `assist_player_id` on any event. In football that is a goal assist; in basketball it is a scoring assist — different denominators, same column, and no per-sport separation. Additionally, a football assist on a penalty (`penalty_scored`) counts, which no professional provider does.

### M9. Admin nav is 12 flat items in a horizontal scroll
Dashboard, Teams, Players, Seasons, Matches, Brackets, Transfers, Import, Content, Network, Leads, Season Reset — all identically weighted, with a data-destroying tool sitting one pixel from "Leads." Group into **Competitions / Roster / Content / System**, and move Season Reset behind a Settings screen with a distinct visual treatment.

### M10. No bulk actions or automation in admin
Every fixture is scheduled one at a time (outside the generators). No CSV export. No bulk reschedule after a rain-out. No "postpone all Saturday matches." No recurring venue/time templates. The bulk *import* exists; bulk *edit* does not. A sports director juggling 30 fixtures will feel this in week one.

### M11. Volleyball match state can desync from the ledger
The score trigger short-circuits for volleyball (`if sport_slug = 'volleyball' then return`), so volleyball set counts are written by the client in `endPeriod`. `resetTeam`'s own comment acknowledges the consequence: voiding a volleyball team's events "does not rewrite the match's set/point counters." Volleyball has no self-healing path — it is the one sport where the ledger is not authoritative.

### M12. `BottomNav` defaults Standings to basketball
Hardcoded `/standings/basketball` until `useLeagueOfInterest` resolves client-side. A football-only school sees a basketball table on first paint, every cold load.

### M13. Login is password-only with no recovery
No magic link, no "forgot password", no self-serve signup, no MFA on an account that can delete every team. Onboarding a new school means you manually create every account in the Supabase dashboard. That is a hard ceiling on the sales motion.

### M14. `MvpCard` is the weakest code in the repo
198 lines, heavy `any`, a nested `events.find()` inside a `forEach` (O(n²)), and hand-rolled weights that duplicate `src/lib/ratings/*.ts` — which is properly tested with 20 passing tests. Delete the ad-hoc scoring and call the rating engine.

### M15. No error boundaries beyond two routes
Only `player/[id]` and `team/[slug]` have `error.tsx`. A malformed row anywhere else yields Next's default error screen with no Fenrix branding and no recovery path.

---

## 6. LOW PRIORITY / ROADMAP

> **STATUS — 2026-08-01, Low-priority code pass.** Worked the L-list for anything
> implementable in code alone (no external services, no new infrastructure, no
> migration — direct Postgres remains unreachable from this machine).
> Verification: `tsc --noEmit` clean, **197 unit tests pass**.
>
> **Implemented:**
> - **L2 (partial) — advanced basketball shooting metrics.** Added pure
>   `effectiveFgPct` and `trueShootingPct` helpers
>   ([singleGameStats.ts](src/lib/utils/singleGameStats.ts)) derived entirely
>   from the made/missed shot pairs already in the ledger — no new event type.
>   Surfaced as a **"Shooting Efficiency"** group (Effective FG %, True Shooting %)
>   in the basketball Match Centre. Both return `null` (not a fake `0%`) when a
>   side took no attempts, so the row drops out under the same convention as
>   everything else. **6 new unit tests.** The rest of L2 (usage rate,
>   plus/minus, pace, ORtg/DRtg) needs possession counts and per-player minutes
>   — neither is recorded — so it stays on the roadmap.
> - **L6 (already shipped — verified, note was stale).** WhatsApp deep links and
>   one-tap share are *already live*: `whatsAppShareUrl()`
>   ([formatter.ts](src/lib/notifications/formatter.ts)) plus a
>   `navigator.share` path in [ToastProvider.tsx](src/components/realtime/ToastProvider.tsx),
>   fired from [LiveTicker.tsx](src/components/realtime/LiveTicker.tsx). The
>   "formatter exists and is unused" note below is out of date. OG image
>   generation (`@vercel/og`) is the only remaining L6 piece and needs the edge
>   runtime — deferred as infrastructure.
>
> **Related, same session:** the Match Centre was cleaned of every metric Fenrix
> cannot record (possession %, pass accuracy, big chances, O/D rebound split,
> fast-break / second-chance points, volleyball total-attempts / reception
> grade). Those untracked rows are now dropped and replaced by a single muted
> "Advanced stats coming soon" placeholder ([StatComparison.tsx](src/components/matches/StatComparison.tsx))
> — the inverse of the L1/L3 wishlist below, done honestly rather than faked.
>
> **Deferred — needs external services, new tables, or a migration (out of
> scope for a code-only pass):**
> - **L1** — xG needs a trained probability model + historical shot outcomes;
>   progressive passes and duel win % are not recorded event types; per-90
>   normalisation needs career minutes the `player_stats` view does not expose.
> - **L3** — volleyball parity (side-out %, points/rotation, reception grading)
>   needs rally context and 0–3 pass grades the console never captures (it
>   records errors only).
> - **L4** — awards engine needs new persisted tables (`match_awards`, honours)
>   applied via the Supabase SQL Editor; "Golden Boot" already exists implicitly
>   as the Leaders top-scorer board.
> - **L5** — media layer needs object storage, an upload pipeline and external
>   embeds. Pure infrastructure.
> - **L7 / L8** — coach tooling and fan engagement (predictions, voting,
>   fantasy) need new data models, authenticated user accounts and realtime
>   channels.
> - **L9** — promotion/relegation needs data-mutating season-rollover logic and
>   schema; too risky for a pass with no DB access.
> - **L10** — referee/official assignment needs schema.
> - **L11** — multi-language is code-only but a cross-cutting i18n rewrite of
>   every string across 253 files; deferred by scope, not capability.
> - **L12** — commissioner app / hardened offline PWA is platform work.

- **L1.** Advanced football metrics: xG (zone capture already exists for basketball — the same model works for football), progressive passes, duel win %, per-90 normalisation.
- **L2.** Advanced basketball metrics: true shooting %, effective FG%, usage rate, plus/minus (the on-court-5 engine already tracks the substitution data needed), pace, offensive/defensive rating.
- **L3.** Volleyball to parity: side-out %, points per rotation, reception grading, set distribution charts.
- **L4.** Awards engine: Player of the Match persisted (not recomputed on every card render), Team of the Week, Golden Boot/Glove tracking, MVP races, end-of-season honours with shareable cards.
- **L5.** Media layer: match photo galleries, highlight clip upload/embed, YouTube/Instagram embeds in the news feed, a livestream URL field on `matches`.
- **L6.** Social sharing: OG image generation per match/player (`@vercel/og`), one-tap share cards, WhatsApp deep links (the formatter already exists and is unused for this).
- **L7.** Coach tooling: opposition scouting reports, formation-vs-formation history, player workload/minutes management, training attendance.
- **L8.** Fan engagement: predictions, MOTM voting, live reactions, fantasy leagues.
- **L9.** Promotion/relegation support — the standings zone engine already supports a `relegate` tone; the season-rollover logic to act on it does not exist.
- **L10.** Referee/official assignment and match reports.
- **L11.** Multi-language (English/Twi/French for West African expansion).
- **L12.** Commissioner mobile app or a hardened offline-first PWA specifically for scorers.

---

## 7. TECHNICAL DEBT REGISTER

| # | Debt | Severity | Effort |
|---|------|----------|--------|
| T1 | 47 loose SQL files in `supabase/`, no migration runner, applied by hand in the SQL Editor | **High** | M |
| T2 | Direct Postgres access blocked (IPv6) — no repeatable deploy path for schema | **High** | M |
| T3 | `phase-bj` (offside) and `phase-bk` (scorer tokens) written but **not applied to production** | **High** | S |
| T4 | Two parallel stat engines (`player_stats` view vs `competitionStats.ts`) with different filters | **High** | L |
| T5 | `ScorerConsole.tsx` at 2,556 lines | **High** | L |
| T6 | `PlayerStats` TypeScript type declares 6 fields the view does not return | **High** | S |
| T7 | Zero component/integration/E2E tests | **High** | L |
| T8 | `supabase-schema.sql` still contains `Dev write *` policies granting `using (true)` to everyone — superseded by phase-f but present as a footgun if re-run | **High** | S |
| T9 | No caching / `revalidate` anywhere | **Medium** | M |
| T10 | 36 `<img>` vs 1 `next/image` | **Medium** | S |
| T11 | 18 `any` casts, concentrated in `MvpCard`, `seeding.ts`, coach pages | **Medium** | M |
| T12 | `admins` table (from base schema) superseded by `user_roles` but never dropped | **Medium** | S |
| T13 | Dead/duplicate types: `AdminUser`, `Competition`, `CompetitionMatch`, `PlayerMatchStats`, `Formation`, `LineupEntry` — none map to live tables | **Medium** | S |
| T14 | Root directory clutter: `_fmttest.mjs` (empty), `ai reviews`, `test tpurnament/`, a 23MB zip, a 3.4MB PNG, 8 loose `.sql` files, `.obsidian/` — none gitignored | **Medium** | S |
| T15 | `tsconfig.tsbuildinfo` (187KB) committed | **Low** | S |
| T16 | Branding drift: `package.json` name is `acity-sports-app`; strategic docs still say "Vanguard"; product is "Fenrix" | **Low** | S |
| T17 | Only 16 indexes across all migrations; no index on `matches(season_id, status)`, `match_events(player_id)`, `season_teams(season_id)` | **Medium** | S |
| T18 | Volleyball excluded from the score-cascade trigger — one sport where the ledger is not authoritative | **Medium** | M |
| T19 | `team_sport` CTE derives a team's sport from its most recent season; a team in no season is invisible to every sport-filtered board | **Medium** | S |
| T20 | Env-var BOM-stripping hacks in `env.ts`/`admin.ts` — a symptom of no validated env schema (use `zod` at boot) | **Low** | S |
| T21 | `npm run lint` is non-functional — `next lint` is deprecated in Next 15 and drops into an interactive ESLint setup prompt, so no lint runs in CI or locally | **High** | S |

**Fix landed.** Added `eslint.config.mjs` (flat config, via `FlatCompat` since `eslint-config-next` still only ships legacy format), added `@eslint/eslintrc` as an explicit dev dependency, and pointed `npm run lint` at `eslint .` instead of the deprecated `next lint`. `any` and unused-vars are set to `warn` rather than `error` — deliberately, given 18 pre-existing `any` usages this audit already tracks as debt (T11) — so the step is enforceable in CI without a large unrelated rewrite blocking it. Ran it for the first time ever: found 7 real errors (unescaped apostrophes, an `<a>` that should be `Link`, a `let` that should be `const`) and 38 warnings. All 7 errors fixed; warnings triaged — 10 were real dead code (unused imports/vars/types) and removed, the rest are pre-existing `any`/`no-img-element`/`exhaustive-deps` findings already tracked elsewhere in this audit (T10, T11) and left as visible warnings rather than silently fixed sight-unseen. `npm run lint` now exits 0.

---

## 8. PRODUCT VISION REVIEW

### Can Fenrix become the operating system for university sports?

**Yes — but it is not one yet, and the gap is not primarily technical.**

**What Fenrix genuinely has that competitors do not:**

1. **A real event-sourced ledger.** Most campus sports tools store a final score. Fenrix stores every action, soft-voids rather than deletes, assigns monotonic sequences, and recomputes derived state from the ledger via database triggers. Corrections self-heal all the way through to bracket advancement. That is the correct architecture, and it is the thing that makes every future statistic possible without a rewrite.
2. **A no-login courtside path.** The scorer-token and coach-token pattern — dedicated tables with zero public grants, every access through `SECURITY DEFINER` functions — solves the actual adoption problem: volunteers will not create accounts. This is the single most commercially important design decision in the codebase.
3. **Genuine multi-competition modelling.** Season lineage, child cups, group stages with cross-over semifinals, two-legged ties, best-of-N series, standalone tournaments, friendly containers. Most competitors model "a league." Fenrix models a federation.
4. **A design system with teeth.** The Charter tokens are documented, enforced, and consistently applied. This is why the product photographs well and feels expensive — which matters enormously when selling to institutions.

**What "operating system" would require that does not exist:**

- **Eligibility and compliance** — academic standing, year of study, registration windows, transfer eligibility, medical clearance. This is the *actual* daily pain of a university sports office, and it is what makes a system unremovable once adopted. Fenrix has a transfer ledger; it has no eligibility engine.
- **Scheduling intelligence** — venue conflicts, academic calendar, exam blackouts, travel. Fenrix generates fixtures; it does not schedule them against real-world constraints.
- **Media** — the thing students actually consume. Currently near-zero.
- **Financials** — registration fees, budgets, equipment. Absent.
- **Multi-tenancy at scale** — `schools` exists and `School_Scorer` is school-scoped, but the admin console is single-tenant in practice, and the reset tool proves the isolation model has not been thought through end to end.

### Recommended strategic milestones

| Milestone | Target | Definition of done |
|---|---|---|
| **M0 — Harden** | 1–2 weeks | Every Critical issue closed. PITR snapshots on. Pilot-safe. |
| **M1 — Prove at Academic City** | 1 semester | One full ACPL + ACBL season scored end-to-end with no manual DB intervention. Measure: % matches scored live, scorer error rate, WAU/MAU, athlete profile share rate. |
| **M2 — Athlete loop** | +6 weeks | Rich profiles, awards, shareable cards, OG images. This is what makes students return daily rather than on matchdays. |
| **M3 — Second school, self-serve** | +3 months | A school onboards without founder involvement. Requires real multi-tenancy, self-serve auth, and per-school admin scoping. This is the point Fenrix becomes a product rather than a service. |
| **M4 — Media** | +3 months | Photo galleries, highlight embeds, stream links. Turns a utility into a destination. |
| **M5 — Compliance** | +6 months | Eligibility, registration, medical clearance. This is what converts a nice-to-have into infrastructure a university cannot remove. |

---

## 9. FINAL VERDICT

# ⚠️ YES — WITH CONDITIONS

**I would approve Fenrix for a pilot at Academic City, conditional on closing every Critical issue in Section 3 first. I would not approve it today, and I would not approve a volleyball pilot at all in its current state.**

### Why yes

The hard part is done and done well. The event ledger, the score cascade, the void/restore audit trail, the offline queue, the three-device scorer split, the token-based no-login doors, the competition lineage model, and the 136 passing tests over the pure statistical libraries represent real engineering maturity. A pilot's job is to validate that volunteers can operate the console under match pressure and that fans come back — and the product is good enough to answer both questions honestly. The design system means it will *look* like a real product to a Dean, which materially affects whether a pilot becomes a contract.

### Why with conditions, not unconditional

Three of the Critical issues are not "bugs that would embarrass you." They are failure modes that would end the pilot:

- **An unauthenticated service-role endpoint** at a university, where the student body includes computer science majors who will open DevTools, is not a theoretical risk. Someone will find `/api/notifications/key-moment` and push a fake goal to every fan following a team. That is a campus-wide credibility event you do not recover from in one semester.
- **A global-wipe button labelled "Season Reset"** with a broken guard is a loaded weapon with a jammed safety. The day someone "fixes" that role string, every match in the system is one confirmation phrase away from deletion — and you have no snapshot policy documented.
- **The refresh storm** will not degrade gracefully. It will make the site feel broken at precisely the moment of the biggest derby, in front of the largest audience you will ever get for free.

And two are integrity failures in a product whose entire value proposition is that its numbers are trustworthy: **voided events still crowning the wrong MVP**, and **volleyball statistics that are recorded and then discarded**.

### The conditions

**Blocking — must ship before the first pilot match:**
1. Authenticate all four service-role API routes (C1).
2. Scope the reset tool to a season, fix the role-string guard, require the season name as confirmation (C2).
3. Kill or scope the global `LiveDataRefresher`; add debounce and visibility gating (C3).
4. Add `.is("voided_at", null)` to `MvpCard` and the player profile event query (C4).
5. Either ship volleyball stats to the public surfaces or remove volleyball from the pilot scope (C5).
6. Enable Supabase PITR and document a restore runbook.
7. Run one full 90-minute rehearsal match with real student volunteers on all three devices, including a deliberate Wi-Fi cut — and fix whatever that surfaces (this will surface H4).

**Strongly recommended within the first two weeks:**
8. Head-to-head tiebreakers and win-percentage sorting for basketball (H1).
9. Basketball turnovers, fouls, and the rebound split (H2).
10. Focus rings, `sr-only` labels on icon buttons, and keyboard access on the 9 clickable divs (H7).
11. Scorer-token role restriction on void/reattribute (H5).

### Investment view — would I put in $2M?

**Yes, at a seed valuation, conditional on the same fixes and on one specific proof point.**

**Strengths:** unusually strong technical foundation for the stage; correct architecture choices that will not need rewriting; a real design asset; genuine domain insight (the no-login volunteer path, the shot funnel, the void-not-delete ledger); and a founder who documents decisions and their reasoning better than most funded teams. The Africa-first collegiate sports market is underserved and the wedge is credible.

**Risks, in order of severity:**
1. **Single-founder key-person risk.** One 2,556-line file, no second engineer, no CI, no component tests. If the founder is unavailable for a month, nothing ships.
2. **Unproven retention.** Every engagement mechanic (news feed, notifications, follows) is either manually curated or unbuilt. Nobody has demonstrated that a student opens this on a Tuesday.
3. **Unproven scale economics.** The current query patterns mean per-user cost grows super-linearly. Nobody has measured cost-per-live-match.
4. **The "OS" claim outruns the product.** Investors who probe eligibility, compliance and media will find gaps, and the pitch deck should be adjusted before that conversation rather than during it.
5. **Monetisation is a banner component.** No pricing, no institutional contract motion validated.

**The one proof point I would require before the cheque:** one complete season at Academic City scored entirely through Fenrix, by student volunteers, with no manual database intervention — plus WAU/MAU and athlete profile share rates. Everything else about this product is a judgement call. That single number is not.

---

# 10. PRIORITIZED BACKLOG

## 🔴 CRITICAL — blocks pilot launch

| ID | Task | Files | Est. |
|----|------|-------|------|
| P0-1 | Add auth (shared secret or scorer-token validation) to `/api/competitions/sync` | `src/app/api/competitions/sync/route.ts` | 2h |
| P0-2 | Add auth to all three `/api/notifications/*` routes; validate `playerName` | `src/app/api/notifications/*/route.ts` | 3h |
| P0-3 | Fix `assertAdmin` role string `"admin"` → `"System_Admin"` | `src/app/admin/reset/actions.ts:39` | 15m |
| P0-4 | Scope reset to a single `seasonId`; require typed season name | `src/app/admin/reset/{actions,constants,page}.tsx` | 4h |
| P0-5 | Scope or remove `LiveDataRefresher`; debounce to 3–5s; gate on visibility | `src/components/realtime/LiveDataRefresher.tsx` | 3h |
| P0-6 | Add `.is("voided_at", null)` to MVP query | `src/components/matches/MvpCard.tsx:34` | 15m |
| P0-7 | Add `.is("voided_at", null)` to player-profile event query | `src/app/player/[id]/page.tsx:169` | 15m |
| P0-8 | Volleyball stats into `player_stats` (kills/aces/digs/errors) + separate `vb_blocks` column, or remove volleyball from pilot | new migration; `MatchCenter.tsx` | 1–2d |
| P0-9 | Replace `player_stats.select("*")` on profile with a rank RPC | `src/app/player/[id]/page.tsx:151` | 4h |
| P0-10 | Paginate/server-render the Leaders board | `src/app/leaders/page.tsx` | 6h |
| P0-11 | Apply pending migrations `phase-bj`, `phase-bk` to production | Supabase SQL Editor | 1h |
| P0-12 | Enable Supabase PITR; write a restore runbook | infra | 1h |
| P0-13 | Full rehearsal match, 3 devices, deliberate network cut | ops | 1d |

## 🟠 HIGH — significantly improves the pilot

| ID | Task | Est. |
|----|------|------|
| P1-1 | Head-to-head tiebreaker + configurable `tiebreakers[]` in `standings_config` | 1d |
| P1-2 | Sort basketball standings by win% not points | 3h |
| P1-3 | Add turnovers, personal fouls, OREB/DREB split to `player_stats` | 4h |
| P1-4 | Remove or implement the 6 phantom fields on the `PlayerStats` type | 2h |
| P1-5 | Queue match-state patches offline; surface all `patchMatch` errors | 1d |
| P1-6 | Local-first `undoLast` that works offline | 6h |
| P1-7 | Restrict scorer-token void/reattribute to the token's own side | 4h |
| P1-8 | Remove `home_score`/`away_score` from token-patchable fields (non-volleyball) | 2h |
| P1-9 | Add `expires_at` to scorer tokens; rotate on match finish | 3h |
| P1-10 | `can_score_match`: require live/scheduled status; tighten null-school access | 3h |
| P1-11 | Shared `requireAdmin()` guard in every admin server action | 4h |
| P1-12 | Focus-visible rings on all interactive elements | 4h |
| P1-13 | `sr-only` labels on every icon-only control | 3h |
| P1-14 | Convert 9 clickable divs to buttons with keyboard handlers | 2h |
| P1-15 | Extend `prefers-reduced-motion` to all animations incl. framer-motion | 2h |
| P1-16 | Fix `text-zinc-500`-on-charcoal contrast failures | 3h |
| P1-17 | Rich player profile: appearances, minutes, ratings, match log, career history | 3d |
| P1-18 | `admin_audit_log` table + writes from every admin action | 1d |
| P1-19 | `player_season_stats` view; retire the dual stat engines | 2d |
| P1-20 | Scope `HeaderSearch` to a debounced DB RPC | 6h |

## 🟡 MEDIUM — quality and scale

| ID | Task | Est. |
|----|------|------|
| P2-1 | Split `ScorerConsole.tsx` into hooks + per-sport HUDs | 3d |
| P2-2 | Migrate 36 `<img>` to `next/image` | 1d |
| P2-3 | `revalidate` + tag invalidation on standings/fixtures/team/player | 1d |
| P2-4 | Include joins in realtime payloads; stop per-subscriber enrichment | 6h |
| P2-5 | Add the 5 missing indexes (T17) | 2h |
| P2-6 | Fix GK clean-sheet/goals-against attribution across substitutions | 1d |
| P2-7 | Separate football vs basketball assists in `player_stats` | 4h |
| P2-8 | Group admin nav into 4 sections; isolate destructive tools | 4h |
| P2-9 | Bulk actions: reschedule, postpone-day, CSV export | 2d |
| P2-10 | Make volleyball authoritative from the ledger (extend the trigger) | 1d |
| P2-11 | `BottomNav` standings default from server-side league preference | 2h |
| P2-12 | Magic-link login + password reset | 1d |
| P2-13 | Rewrite `MvpCard` on top of `lib/ratings/*` | 4h |
| P2-14 | Root-level `error.tsx` + per-section boundaries | 3h |
| P2-15 | Momentum bar, run indicators, key-moments strip in Match Centre | 2d |
| P2-16 | Repo hygiene: gitignore artefacts, delete dead types, drop `admins` | 3h |
| P2-17 | Component tests for scorer flows (Vitest + Testing Library) | 3d |
| P2-18 | CI: typecheck + tests + lint on push | 3h |
| P2-19 | Consolidate 47 SQL files into a numbered migration runner | 1d |
| P2-20 | `zod` env validation at boot; remove BOM-stripping hacks | 3h |

## 🟢 LOW — roadmap

| ID | Task |
|----|------|
| P3-1 | xG for football (reuse zone capture) |
| P3-2 | TS%, eFG%, usage, plus/minus, pace, ORtg/DRtg for basketball |
| P3-3 | Volleyball parity: side-out %, points/rotation, reception grading |
| P3-4 | Awards engine: MOTM persisted, Team of the Week, Golden Boot/Glove, season honours |
| P3-5 | Media layer: galleries, highlight embeds, livestream field on `matches` |
| P3-6 | OG image generation + one-tap share cards |
| P3-7 | Coach tooling: scouting reports, formation history, workload management |
| P3-8 | Fan engagement: predictions, MOTM voting, reactions, fantasy |
| P3-9 | Promotion/relegation season rollover |
| P3-10 | Referee assignment + match reports |
| P3-11 | Multi-language (Twi / French) |
| P3-12 | E2E suite (Playwright) covering score → publish → stand |

---

## APPENDIX — WHAT IS GENUINELY EXCELLENT

Stated plainly, because a brutal audit that omits this is not an honest one:

1. **The football shot funnel.** One entry point per attempt means a save cannot exist without the shot that produced it, and nothing can be double-logged. Several commercial products get this wrong.
2. **Soft-void + DB score cascade + bracket recompute.** A correction made 40 minutes later propagates through the scoreboard, the box score, the standings and the bracket automatically. This is the hard part of sports software and it is done correctly.
3. **Token-based no-login doors.** Dedicated tables, zero public grants, every path through `SECURITY DEFINER`. The right pattern, applied consistently to coaches and scorers.
4. **`teamStats.ts` returning `null` with a `todo` note for untracked metrics** instead of a zero that looks like data. That is statistical integrity as a design principle, and most products fail it.
5. **`computeLeadProgression`** implementing the FIBA convention correctly, including a lead passing *through* a tie counting as one change. Someone thought about this properly.
6. **The comment quality.** Comments explain *why*, cite the phase that introduced the behaviour, and record the bug that motivated it. This codebase is unusually teachable.
7. **The service-worker strategy.** Network-only for HTML with a static offline shell, correctly reasoned about hashed build assets and stale deployments. Better than most PWA implementations.
8. **The Charter design tokens**, documented in `globals.css` with an explicit statement that raw Tailwind utilities are a violation — and largely honoured across 253 files.

The distance between the best and worst code in this repository is large. The best of it is genuinely professional. Close the Critical list, and the pilot deserves to happen.
