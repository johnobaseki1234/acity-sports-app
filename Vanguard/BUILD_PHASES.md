# VANGUARD — Build Phases
**Created:** 2026-07-07
**Author:** Claude (synthesized from `Vanguard/`, `LEAGUEOS_DOCS/`, `docs/`, `claude.brief.md`)
**Purpose:** A single, doable-phase execution plan for everything currently in flight — stealth mode, the Midnight Vanguard reskin, the live match dashboard, and the next slice of the platform roadmap. Phases are lettered (A, B, C…) rather than numbered to avoid colliding with `ROADMAP.md`'s Phase 1–4 (those are the investor/commercial-facing phases; this doc is the engineering execution breakdown that feeds into them).

Work starts only when the Founder gives the go-ahead per phase. Each phase lists: goal, concrete tasks, files touched, and exit criteria (how we know it's actually done, not just "looks done").

---

## Two open decisions this plan depends on

Flagging these now so they don't get silently decided by drift. Recommended defaults are marked — proceed on the default unless told otherwise.

1. **Brand palette conflict.** `LEAGUEOS_DOCS/00_VANGUARD_CHARTER.md` (Charcoal `#0D0E10` / Volt `#CCFF00` / Crimson `#E50914`) and `Vanguard/THE_HANDBOOK/Volume_II_Brand.md` (Black `#0A0A0C` / Violet `#6366F1` / Emerald `#10B981` / Gold `#F59E0B`) both claim to be "Midnight Vanguard" but specify different colors. **Default: Charter wins** — it's what's actually implemented in `tailwind.config.ts` and verified in-browser. Volume II gets rewritten to match in Phase C, not the other way around.
2. **RBAC role set.** `Architecture_V2.md` specifies 5 roles (`user`, `scorer`, `campus_ambassador`, `university_admin`, `platform_admin`); `ROADMAP.md` Phase 2 specifies 3 (`System_Admin`, `School_Scorer`, `Student_User`). **Default: build the Roadmap's 3-role set first** (it's the near-term commercial phase), design the schema so the other 2 roles slot in later without a migration rewrite.

---

## Phase A — Land what's already built
**Goal:** Get the uncommitted stealth mode + reskin + live match work into git history in reviewable chunks, before any more code stacks on top of an uncommitted tree.

- Commit in 3 logical chunks (per `claude.brief.md`'s own recommendation):
  1. Stealth mode: `stealth-mode-setup.sql`, `src/middleware.ts`, `src/app/stealth/`, route-exclusion edits in `Header.tsx`/`BottomNav.tsx`/`LiveTicker.tsx`.
  2. Midnight Vanguard reskin: `tailwind.config.ts`, `globals.css`, the 44+ reskinned component files.
  3. Live match dashboard: `LiveMatchView.tsx`, new `BoxScore.tsx`/`PlayerDrawer.tsx`, `singleGameStats.ts`, `match/[id]/page.tsx`.
- Run `npx tsc --noEmit` once more immediately before each commit (brief says it was clean at session end, but re-verify post-any-edits).
- **Do not** run `stealth-mode-setup.sql` against Supabase in this phase — that's Phase B, gated on the email fix.

**Exit criteria:** `git status` clean or only showing genuinely new unrelated work; 3 commits on `main` with clear messages; typecheck passes.

---

## Phase B — Activate stealth mode safely
**Goal:** Turn the gate on for real, without locking out the Founder, and give it a minimal management surface.

- Edit `stealth-mode-setup.sql`: replace `you@example.com` with the real founder email before it ever touches Supabase.
- Run the migration in the Supabase SQL editor (manual step — confirm with user before/while doing, this touches production data).
- Verify: sign in as the allowlisted email → full app access; sign in as a non-allowlisted email → redirected to `/stealth?denied=1`; signed-out → redirected to `/stealth`.
- Add a minimal allowlist management path — either a small `/admin` sub-page gated to `platform_admin`/founder that inserts rows into `stealth_allowlist`, or (cheaper for now) just document the manual SQL insert flow in a new doc. Given Phase A/B urgency, default to documenting the manual flow now and defer a real admin UI to Phase F when RBAC exists.
- Write a short spec for what stealth mode should ultimately cover — right now it's all-or-nothing (every route except `/stealth`). Decide: should an unauthenticated public landing/waitlist page exist outside the gate? If yes, scope that page and add it to the middleware's public-path list.

**Exit criteria:** Migration run in Supabase; founder can log in; a stranger cannot; the current all-or-nothing gating behavior is either confirmed intentional or scoped with a public landing page.

---

## Phase C — Reconcile brand & finish the reskin
**Goal:** One consistent Midnight Vanguard identity, applied everywhere, documented once.

- Rewrite `Vanguard/THE_HANDBOOK/Volume_II_Brand.md` color section to match the Charter (Charcoal/Volt/Crimson), keep the Wolf totem symbolism content as-is (that part isn't in conflict).
- Decide and execute Header logo unification: "ACITY SPORTS" → "VANGUARD" site-wide in `src/components/layout/Header.tsx`, or an explicit decision to keep "ACITY SPORTS" as the literal in-app product name distinct from the VANGUARD company brand (this mirrors the LeagueOS/VANGUARD company-vs-product split already established in `Vanguard/README.md` — worth using the same logic here rather than inventing new logic).
- Sweep for any remaining old-red-brand instances outside the 44 files already reskinned (search for stray hex values matching the deprecated `01_FIGMA_DESIGN_SYSTEM.md` palette: `#1E3A5F`, `#C0392B`, `#F39C12`).
- Cross-check `Vanguard/PLATFORM/Architecture_V2.md` vs `docs/vanguard-architecture-v2.md` with an actual diff (report claimed they're mirrors but didn't verify line-by-line) — fix drift if any.

**Exit criteria:** Single documented palette across Charter + Volume II; Header logo decision made and applied consistently; no stray legacy hex colors in `src/`; mirrored docs confirmed identical or reconciled.

---

## Phase D — Update the stale doc trail
**Goal:** Make `LEAGUEOS_DOCS/` reflect reality again, and give stealth mode a permanent home in the doc system instead of living only in the ephemeral `claude.brief.md`.

- Add a new numbered doc, e.g. `LEAGUEOS_DOCS/14_STEALTH_MODE.md`, documenting purpose, schema (`app_config`, `stealth_allowlist`), middleware behavior, and the allowlist management flow from Phase B.
- Update `LEAGUEOS_DOCS/06_LAUNCH_NOTES_LOG.md` Product Progress Log with the actual code work done (stealth mode, reskin, live match dashboard) — it currently shows zero code entries despite real feature work having shipped.
- Update `LEAGUEOS_DOCS/12_CURRENT_PROJECT_STATUS.md` to reflect that the session pivoted to code work at direct user direction, so the next agent reading it cold doesn't get the wrong picture.
- Add `LEAGUEOS_DOCS/`, `docs/`, and `src/app/stealth/` to `Vanguard/README.md`'s Repository Map — it currently only lists `Vanguard/`'s own contents.
- Resolve the RBAC role-set mismatch (decision already made above) by adding a short note to `Architecture_V2.md` and `ROADMAP.md` cross-referencing each other.

**Exit criteria:** A cold read of `Vanguard/README.md` → `LEAGUEOS_DOCS/` accurately reflects current app state; stealth mode has a real spec doc.

---

## Phase E — Finish the Live Match Dashboard
**Goal:** Close out the one explicit placeholder from this session's UI work.

- Decide scope for the "14-Zone Shot Distribution" in `PlayerDrawer.tsx`: either (a) build a real data model — add shot-location capture to the scorer console event flow and a `match_events` column/table for zone coordinates, or (b) explicitly de-scope it and replace the placeholder with a "coming soon" state or remove it, if shot-location capture isn't realistic before launch given no mention of it anywhere in `LEAGUEOS_DOCS/11_SCORER_OPERATIONS_GUIDE.md`.
- Regression-pass the dashboard against a live (not just finished) match to confirm `LiveClock` behavior across live play, not just the one finished-match test done this session.
- Confirm Box Score and Player Drawer numbers stay in sync under concurrent realtime event writes (multiple scorers/events landing while a viewer has the drawer open).

**Exit criteria:** Shot distribution is either real or explicitly cut with a clean UI fallback — no more silent placeholders; live match tested, not just finished match.

---

## Phase F — Auth, roles, and RLS (Roadmap Phase 2)
**Goal:** Move from "stealth allowlist as the only gate" to real RBAC, per `ROADMAP.md` Phase 2 and `Architecture_V2.md` §Auth/RBAC.

- Implement the 3-role set (`System_Admin`, `School_Scorer`, `Student_User`) via Supabase Auth + `user_roles`, with schema headroom for `campus_ambassador`/`university_admin`/`platform_admin` later (per the Phase-open-decision above).
- RLS: scorers write only their assigned match's events; admins scoped to their university.
- ESPN-style onboarding: capture favorite universities/sports/tournaments/teams into `user_preferences` on first sign-in.
- Build the real stealth-allowlist admin UI deferred from Phase B, now that `platform_admin`/`System_Admin` exists to gate it.

**Exit criteria:** Role-gated writes enforced at the DB level (verified by attempting a write as the wrong role and confirming RLS rejects it), onboarding flow captures preferences, allowlist manageable from an admin screen.

---

## Phase G — Data foundation & local-first scoring resilience (Roadmap Phase 1 residual)
**Goal:** Close out the parts of Roadmap Phase 1 not already implicitly done by the existing schema — specifically the resilience piece, since match-day Wi-Fi drops are called out as a named risk.

- Confirm current schema against the target tables in `Architecture_V2.md` (`countries`, `universities`, `sports`, `competitions`, `teams`, `players`, `matches`, `match_events`, `profiles`, `media_assets`) — gap-fill anything missing.
- Implement local-first scorer caching via IndexedDB in the scorer console, with a sync queue and logged failures, so `ScorerConsole.tsx` survives a stadium connectivity drop without losing events.
- Confirm Academic City University is represented as Founding Partner #001 / `Pilot_Partner` tier in whatever tenant/partner table backs this (`tenants`/`university_profiles` per Roadmap Phase 1).

**Exit criteria:** Scorer console demonstrably keeps working (queues events locally) when network is killed mid-match, then syncs on reconnect without duplicate or lost events.

---

## Phase H — Search & personalized feeds (Roadmap Phase 4 / Architecture Phase 4)
**Goal:** The ESPN-style discovery layer described in `Architecture_V2.md` — Live Now, Upcoming For You, Latest Results, Media From Your Schools, Tournaments You Follow, Suggested Competitions.

- Entity search across universities/sports/competitions/teams/players/matches.
- Feed sections driven by `user_preferences` from Phase F's onboarding.

**Exit criteria:** Signed-in user with saved preferences sees a personalized home feed; search returns cross-entity results.

---

## Phase I — Launch readiness
**Goal:** Work through `LEAGUEOS_DOCS/13_LAUNCH_CHECKLIST.md`'s go/no-go criteria for real, now that the code foundation from A–H exists.

- Go criteria from the checklist: core pages + scorer flow work end-to-end, data is clean, one real match demoable live, first content ready, a small trusted circle briefed.
- No-go blockers to explicitly re-check before declaring ready: scorer reliability, public pages showing correct data, no admin data leakage to public routes (stealth mode + RLS from Phases B/F should cover this — verify, don't assume), team/player data cleanliness.
- Fill in the `TBD` placeholders blocking org readiness (`03_TRUSTED_COLLABORATORS.md`, `04_PARTNERSHIP_TRACKER.md`, `08_CAMPUS_AMBASSADOR_TRACKER.md`, `09_PRE_LAUNCH_CONTENT_BANK.md`) — this is Founder/ops work, not code, flagged here only so it's not forgotten as a blocker.

**Exit criteria:** Every unchecked box in `13_LAUNCH_CHECKLIST.md` that's code-dependent is checked; remaining unchecked boxes are explicitly ops/people work, not silently missing engineering.

---

## Not in scope for these phases (explicitly deferred per Roadmap guardrails)

- Consumer payments / self-serve checkout (Stripe/Paystack) — Roadmap explicitly forbids in Phase 1.
- VisionOS (computer vision, shot tracking, heat maps) — long-term only, not a current priority per the docs.
- Sponsorship Engine, Vanguard Studios broadcast services, Vanguard Intelligence scouting platform — future revenue modules, explicitly called out as not to distract from the phases above.
- The full OS→Vanguard-suite module rename (OrganizationOS→Vanguard Core, etc.) — locked until the Founder gives the literal command "forget those names."

---

## How to run this

Tell me which phase (or specific task within a phase) to start, using the letter, e.g. "start phase B" or "do phase A then stop." I'll work through the listed tasks and check back at the exit criteria before moving on, rather than cascading through multiple phases unprompted.
