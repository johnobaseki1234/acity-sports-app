# Fenrix implementation checklist

## Handoff
- Done — Eight-a-side editors, leaderboard and profile fixes, login and cache protections, and dependency updates. Production build passed, 276 tests passed and npm audit reported zero vulnerabilities.
- Not done — Browser smoke check after dependency updates, remaining unchecked work below, preview and production.
- Next step — Smoke-test the updated build locally, then resume P0 shootout accounting. Leave live records unchanged pending approval.

## P0
- [x] 01 Dependency security updates
- [x] 02 Eight-a-side editors, season creation, rollover and test fixtures
- [ ] 02 Verify database validation and correct season metadata (High, live approval required)
- [ ] 03 Reconcile own goals and shootouts (official records and database review required)
- [x] 04 Paginate the competition leaderboard and surface failures
- [x] 04 Repair player history reads and page rating data
- [ ] 04 Check other multi-match queries for truncation
- [ ] 05 Finalization, notifications and progression (High, database)
- [x] 06 Restrict login redirects, analytics entry points, referrers and offline storage
- [ ] 06 Verify provider logs and historical link handling with owner
- [x] 07 [Read-only review](docs/P0-07.md) of role checks, account aggregates, public visibility and bucket settings. Proposed SQL saved only.
- [ ] 07 Verify live policies, grants, functions, admin MFA and Vercel deployment identity. Next step — owner reviews [metadata inventory](docs/p0-07-inventory.sql) and confirms production branch and commit. No fixes applied.
- [ ] 08 Durable offline replay and volleyball confirmation (High)
- [ ] 09 Atomic destructive operations and recovery checks (High, database)

## P1
- [ ] Football fouls
- [ ] Total passes
- [ ] Key passes
- [ ] Completed and incomplete passes
- [ ] Registration, recovery and role destinations
- [ ] Preferences, standings and season rollover
- [ ] Competition and roster readiness
- [ ] Errors, retry states and scheduling time zones
- [ ] Narrow header and resilient smoke tests
- [ ] Pilot operations and rehearsal

## P2
- [ ] Accessibility, performance and design consistency
- [ ] Lint, types, CI and clean install
- [ ] Migration inventory, docs and unused modules

## Shipping
- [ ] Push reviewed commits, verify preview isolation and test preview
- [ ] Obtain approval before production
