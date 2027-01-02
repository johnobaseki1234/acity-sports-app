# Fenrix implementation checklist

## Handoff
- [x] Public scoreboard at `/display/[matchId]` and Copy display link in football and basketball scorer consoles. Anonymous match reads, Realtime with periodic recovery, stale warning, fullscreen and screen wake request. Production build and 295 tests passed. Local Chrome demo covered live updates, disconnect and recovery, fullscreen and three viewport sizes. Live scoring and physical screen sleep were not tested.
- Done — Eight-a-side editors, leaderboard and profile fixes, login and cache protections, and dependency updates. Production build passed, 276 tests passed and npm audit reported zero vulnerabilities.
- Done — Local production browser check after updates covered football Match Stats, admin login redirect and leaderboard. Build and 278 tests passed.
- Released — f445736 on both production domains. Verified the same deployment ID, football Match Stats, leaderboard and admin redirect on both. The release preview used the live database with read-only tests and no persistent preview environment settings.
- Next step — Continue checking large match queries in standings and team pages. Keep subsequent work separate from the approved release.

## P0
- [x] 01 Dependency security updates
- [x] 02 Eight-a-side editors, season creation, rollover and test fixtures
- [ ] 02 Verify database validation and correct season metadata (High, live approval required)
- [x] 03 Exclude shootout penalties from player goals and shots while retaining extra time and discipline. Add a Match Stats explanation.
- [ ] 03 Reconcile historical own goals, recap totals and database shootout scoring (official records and database review required)
- [x] 04 Paginate the competition leaderboard and surface failures
- [x] 04 Repair player history reads and page rating data
- [x] 04 Page active calendar and sport fixtures with stable kickoff ordering. Verified 1,001 synthetic matches, later-page failure, 281 tests, production build and local Chrome calendar, football and basketball pages. Branch only.
- [x] 04 Align match headers and standings, page the table and separate cup, friendly and playoff results. Verified local basketball table, football championship card and match view. 284 tests passed on rerun.
- [ ] 04 Check other multi-match queries for truncation
- [x] 05 Football and basketball finish checks, conditional result save, marker, notifications, recap and progression. Report unconfirmed follow-up work.
- [ ] 05 Durable server retry after a crash and live multi-device validation require separate database review and isolated testing.
- [x] 06 Restrict login redirects, analytics entry points, referrers and offline storage
- [ ] 06 Verify provider logs and historical link handling with owner
- [x] 07 [Read-only review](docs/P0-07.md) of role checks, account aggregates, public visibility and bucket settings. Proposed SQL saved only.
- [ ] 07 Verify live policies, grants, functions, admin MFA and Vercel deployment identity. Next step — owner reviews [metadata inventory](docs/p0-07-inventory.sql) and confirms production branch and commit. No fixes applied.
- [x] 08 Football and basketball local-first event capture, serialized replay, confirmation checks, manual review and finish gate.
- [ ] 08 Database uniqueness for absolute deduplication across devices needs approval.
- [ ] 09 Atomic destructive operations and recovery checks (High, database)

## Next season reminder
- Revisit passing as a player contribution before the next season. Track total attempts first, then key passes and outcomes. Passing deferred by owner.

## P1
- [x] Retry pregame lineup and suspension checks without losing scorer selections. Tested overlapping reads and both team sizes in Chrome with demo data. 31 focused tests passed.
- [x] Show ~1 in basketball MIN for positive time below one minute. Keep DNP and untracked games distinct. Verified in mobile Chrome and 17 tests.
- [x] Use submitted coach starters or scorer picks for both sports in Match Center. Show whole basketball minutes and restrict shot selection to the court. Local production build, Chrome checks and 28 tests passed.
- [x] Track basketball playing time across substitutions, clock stops and periods. Use floor time for appearances, DNP and averages in timed games. Keep legacy counts for untracked games. Tested 48 checks and a local Chrome scorer rehearsal with simulated saves and finish.
- [x] Pin rank, badge and team name in football and basketball standings while all stats scroll horizontally. Verified the production build in local Chrome with touch swipes and widths from 320 to 1100 px.
- [x] League Leaders loads complete pages, retains previous stats on failed refresh and offers retry for unavailable basketball averages. Production build, 24 tests and isolated mobile Chrome checks passed.
- [x] Public Leagues and admin Seasons and Players retry incomplete reads and page through large lists. The public directory keeps season names available during a registration outage. Nine isolated Chrome checks passed.
- [x] Admin team directory searches full names and abbreviations, filters by sport and league, and counts teams once across registrations. Verified all three live leagues have teams and matches.
- [x] Photographer hub in Admin → Matches → Photographer hub. Latest match photo backs the live home cards and final recap. Tested upload retry, both home cards, and the recap PNG with and without a photo using demo data.
- [x] Serve Fenrix recap images directly from public finished matches and replace obsolete fetch links on read without rewriting match history.
- [x] Production a9b230e verified. Fenrix returned 200, the retired address returned 404 and all three homepage recap PNGs loaded. Match Center used the new share link.
- [x] Match-day controls for football and basketball. Side-by-side tablet scoring, optional team foul type and field area, linked shot and save feed entries for newly tagged plays, and same-device handover with a queue and score check. Production build and 305 tests passed. Demo Chrome checks included phone and tablet layouts, both keeper paths, mismatch retry and offline blocking.
- [x] Keep shootout kicks in the penalty section and show only the tally in the header. Include all match goals and cards. Verified focused tests, production build and a simulated shootout on three Chrome viewport sizes.
- [x] Reuse Match Center headers on the public display with competition name, added time, basketball live indicator, team fouls and opponent bonus. Checked 299 tests, production build and Chrome demos.
- [x] Correct reversed own-goal totals in the scorer, Match Center and display when the event ledger confirms the error. Simulated Home own goal, wrong server echo and Undo showed 0–1, 0–1 and 0–0.
- [ ] High and owner approval required for the [database own-goal review](docs/own-goal-review.md). Verify the deployed trigger before applying changes or reconciling results. Finalization is blocked when saved totals disagree with the correction.
- [x] Football team foul button and match totals, no player attribution. Basketball foul controls unchanged.
- Verified branch build and 292 tests. Chrome used simulated writes for offline reload and replay. No production deployment for these changes.
- [ ] Total passes
- [ ] Key passes
- [ ] Completed and incomplete passes
- [ ] Registration, recovery and role destinations
- [x] Device preferences, standings and season rollover. Standings and Stats use the first active pick, allow browsing all leagues and prompt visitors to replace expired picks. Failed league reads can be retried.
- [x] Align signed-in league picks with the existing followed_leagues column. Tested account switching, clearing, retries and ordered restore with simulated accounts in separate browser profiles. Live schema and empty table confirmed read-only.
- [ ] Verify live preference policies with [the metadata query](docs/preference-check.sql) and test authenticated saves on isolated data with approval. The empty table cannot prove row isolation. No database changes made.
- [ ] Competition and roster readiness
- [x] Check complete registrations and fixture lists before league and group draws. Stop league regeneration on live, paused, postponed or cancelled games. Generate games at 16:00 Ghana time and flag incorrect season sizes and reversed rollover dates. Tested with 18 focused cases and isolated Chrome controls.
- [ ] Organizer to confirm eligibility and the intended football season. Current public Academic City registration check found two football teams and four basketball teams meeting roster minimums. Both football teams list keepers. The current football squad size is unset. Historical leagues need separate review.
- [ ] High — protect concurrent schedule changes and prevent partial rollover if registration copying fails. Get approval before database changes.
- [x] Edit Season checks active registrations, roster sizes, missing positions and listed keepers. Group previews count unassigned teams and uneven draws. Six tests, a production build and isolated Chrome demos passed.
- [ ] Confirm team eligibility and correct missing positions with the organizer before scheduling. No roster edits or draws performed.
- [x] Use Ghana time for match, bracket, series and cup scheduling. Build and 297 tests passed. Chrome tested MatchForm with simulated saves from Los Angeles and Tokyo. Other scheduling panels still need a pilot rehearsal.
- [ ] Errors and retry states
- [x] Fixture and sport pages show retry during outages. A failed team list keeps matches visible and the team filter can still be cleared. Production build, 10 focused tests and ten local Chrome scenarios passed. Clearing the team filter worked by keyboard in basketball. A repeat Chrome pointer test also cleared the filter successfully.
- [x] Public team and player profiles distinguish missing records from outages. Team sections recover independently and player bios stay visible when stats fail. Production build, 71 focused tests and eight local Chrome demo cases passed.
- [x] Match Center distinguishes unavailable reads from missing matches, keeps working tabs accessible, hides incomplete stats and offers retry for stale data. Production build, 90 focused tests and local Chrome outage simulations passed.
- [x] Home and admin match lists use Ghana dates, keep available games visible on a partial outage and offer retry. The admin picker preserves its selection until both lists return. Five tests, production build and local Chrome demos passed.
- [x] Search page and global search distinguish failures from empty results, keep available categories, retry the current query and ignore late responses.
- [x] Home news and recaps now track each source separately, keep existing cards during a failed read and let visitors retry the same page.
- [ ] Ask the owner about scoreboard UI changes after their trial.
- [x] Narrow header and resilient smoke tests. Production build and five local Chrome tests passed. Checked six pages at nine widths from 320 to 912 px. Run after building with npm.cmd run test:e2e -- --config=playwright.local.config.ts. Uses public data and blocks browser writes.
- [x] Rehearse same-device handovers in Chrome with demo matches. Tested interrupted writes, reload, scorer change, closed periods and queue changes during acceptance. See [Saturday rehearsal](docs/match-day-rehearsal.md).
- [ ] Pilot operations and rehearsal on-site with authorized scorers, real devices and isolated test data.

## P2
- [ ] Accessibility, performance and design consistency
- [ ] Lint, types, CI and clean install
- [ ] Migration inventory, docs and unused modules

## Shipping
- [x] Push f445736, confirm the release preview shares production data and test read-only
- [x] Obtain approval and publish f445736. Both production domains now follow the same project.
- [ ] Use an isolated preview database before any future write tests. Obtain separate approval before the next production release.
