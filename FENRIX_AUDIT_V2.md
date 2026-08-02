# FENRIX — STAKEHOLDER AUDIT V2

**Date:** 2026-08-01
**Method:** Live browser walkthrough of https://fenrix-sports.vercel.app (onboarding, homepage, live match centre — all 4 tabs, standings across leagues, fixtures calendar, league leaders, team page, player page, transfers, tournament bracket, nav drawer, global search, admin login gate, mobile 375px viewport) + direct source review of `C:\Users\User\Documents\acity-sports-app` (routes, components, Supabase clients, realtime hooks, PWA assets, auth guards) + cross-check against the existing internal `FENRIX_AUDIT.md` (2026-07-31/08-01, 253 files, `tsc`/`vitest` run, two remediation rounds already landed).
**This document replaces `FENRIX_AUDIT.md` as the audit-of-record.** It does not re-litigate what that document already proved with source citations and live verification (the four unauthenticated API routes, the Season Reset guard, the refresh-storm fix) — those are treated as fixed and cited, not re-audited. This document adds what that one didn't: an actual click-through of the live product from 20 different human perspectives, and a product/business/roadmap lens rather than a code-quality lens.

**Baseline, stated up front:** the comparison throughout is **not** Fenrix vs. ESPN/Sofascore. It is Fenrix vs. what a football or basketball match at a Ghanaian, Nigerian, or Kenyan university actually looks like today: a WhatsApp group, an Instagram story, a paper scoresheet, maybe a shout-out on the university's Twitter/X account three days later, and zero historical record of who scored what. Against that baseline, Fenrix is not incremental — it's a different category of product. That makes the rough edges more forgivable and also more worth fixing fast, because the gap it's closing is real and nobody else on this continent's campus circuit is closing it.

---

## STATUS UPDATE — 2026-08-02, after cross-referencing two additional independent audits (Gemini, ChatGPT) and a remediation pass

Comparing this document against two other independently-produced audits surfaced a few of this document's own claims as wrong, and prompted fixes to the ones that were right. Recorded here rather than silently edited, in the same spirit as the internal audit's own correction log:

**Corrected — these were tooling artifacts, not real bugs, verified against actual DOM/source:**
- ~~Team record renders as "· 0D ·" with wins/losses missing~~ — **false positive.** `src/app/team/[slug]/page.tsx` correctly interpolates `{wins}W · {draws}D · {losses}L`. The accessibility-tree extraction tool used for the original walkthrough was silently dropping colored `<span>` text nodes sitting next to plain text, which is what produced the garbled read. DOM-verified.
- ~~Player position renders as "/ SG" with the first position missing~~ — **false positive**, same tooling cause. DOM-verified live: it correctly renders "PG / SG".
- ~~Standings tiebreaker copy claims head-to-head but the code doesn't implement it~~ — **false.** Read `src/lib/utils/standings.ts` directly: `head_to_head` is a properly implemented mini-league sub-table (real FIFA/UEFA-style rule, not the naive two-team version), and basketball genuinely sorts on `win_pct` via `DEFAULT_WIN_PCT_TIEBREAKERS`. The claim this was broken came from the older internal `FENRIX_AUDIT.md`, which was stale by the time this document cited it.
- The accessibility picture is meaningfully better than both this document and Gemini's audit suggested on first pass. Direct source review found: icon-only controls that matter (search, menu, all four modal close buttons, calendar month nav) already carry `aria-label`; the "~50 clickable non-interactive divs" figure was a blunt regex — the real count is 2, both standard modal-backdrop-dismiss patterns (not keyboard traps); the basketball match-report tables (quarter scoring, fouls) are genuine semantic `<table>`/`<th>`/`<td>`, not div-grids. The one real, verified gap — the global search inputs had no accessible name beyond a `placeholder` — is fixed below.

**Fixed in this session (see file:line):**
- **Standings win% formatting bug** (the one claim that *was* real) — `.1000` for a 1-0 team is now `1.000`; `.000`/`.500` etc. unaffected. [`src/app/standings/[sport]/page.tsx`](src/app/standings/[sport]/page.tsx)
- **No realtime reconnect/backoff on the public match page** — added exponential backoff (1s→30s cap) with a visible "Reconnecting…" banner, plus a full resync (not just a reopened socket) on reconnect and on tab-visibility-return, since Supabase Realtime does not backfill missed events. [`src/components/matches/LiveMatchView.tsx`](src/components/matches/LiveMatchView.tsx)
- **Global search inputs had no accessible name** — added `aria-label` to both the header command-palette search and the standalone `/search` page input. [`src/components/ui/HeaderSearch.tsx`](src/components/ui/HeaderSearch.tsx), [`src/app/search/page.tsx`](src/app/search/page.tsx)
- **Dead code removed** — `src/hooks/useRealtimeMatch.ts` (fully-implemented, zero imports, superseded by `LiveMatchView.tsx`'s inline logic).

All four changes: `tsc --noEmit` clean, `vitest run` 197/197 passing, and the win%/reconnect changes were live-verified against a local dev server pointed at production data (not just typechecked).

---

## 1. EXECUTIVE SUMMARY

Fenrix is a genuinely sophisticated live-scoring and league-publishing platform wearing a "beta" costume it doesn't need to be wearing. The stats engine (effective FG%, true shooting%, shot funnels that make a save impossible without the shot that produced it, event-sourced soft-void ledgers) is more rigorous than most semi-pro leagues in this region get. The problem isn't the engineering — the internal technical audit already scored that at 6.8/10 and is largely right. The problem is that **the live product currently looks like a dev sandbox that happens to be public**: a homepage news post reading literally "gsongsrngrs," a tournament dated "1 Jan – 31 Dec 2026," a roster with the developer's own name on it, a team record that renders as "· 0D ·" with the actual win-loss numbers missing. None of that is a hard bug. All of it is the first thing a stakeholder sees, and every one of the 20 roles below hits at least one of these within 30 seconds of opening the app.

Strip the placeholder content away and what's left is strong: a real stat engine, a real event ledger, a real admin/scorer separation, a real PWA. Put the placeholder content back and it's not something you'd hand to a sponsor or a university's communications office today. That's the whole audit in one paragraph: **the foundation is ahead of most competitors that don't exist yet; the presentation layer is behind what the foundation deserves.**

**Launch readiness for a first public pilot: not today, but genuinely close** — closer than the code-quality audit alone would suggest, because most of what's blocking a *pilot* (not a code review) is content hygiene and three or four UI template bugs, not architecture.

---

## 2. BIGGEST STRENGTHS

1. **Stat depth nobody else at this level has.** eFG%/TS% splits, shot-zone charts, lead progression, quarter-by-quarter fouls, football shot funnels with save attribution, offside/GK telemetry. A campus stat-head persona will genuinely be delighted — this is the kind of detail fans currently have to build themselves in a spreadsheet, if they bother at all.
2. **The event ledger is the real moat.** Soft-void + DB-side score cascade + audit trail is textbook event sourcing, done by what reads like a single founder. This is architecture a funded team would be proud of.
3. **A real PWA that took the offline scorer problem seriously.** IndexedDB-backed offline queue for live scoring, a genuine service worker with an offline fallback shell, installable manifest. Built for exactly the connectivity reality it needs to survive in.
4. **Distinct, disciplined visual identity.** Charcoal/volt-green/crimson (Charter tokens) reads energetic and youthful — closer to a streetball mixtape than a corporate broadcast graphic, which is the right register for a campus audience, not a copy of ESPN's.
5. **Fast remediation cycle.** The three most dangerous findings in the prior audit (unauthenticated service-role API routes, the Season Reset global-wipe bug, the realtime refresh storm) were all fixed and independently re-verified live within days of being found. That's a good signal about how this project gets operated, not just how it's coded.

---

## 3. BIGGEST WEAKNESSES

1. **Production data doesn't look like production data.** A garbled homepage news post, a whole-year tournament date range, roster entries that read like a friend group's pickup game — every one of these is a five-minute content fix, and every one of them is currently live where a first-time visitor, a sponsor, or a school's administration would see it first.
2. **The UI has a pattern of "template renders with a hole in it."** Team record ("· 0D ·"), player position ("/ SG" missing the first position), standings win% (".1000"). These are small individually but they repeat across at least three different pages, which suggests a shared formatting/display-string pattern worth auditing as a class of bug, not three one-offs.
3. **Trust gap between what the UI claims and what the code does.** Standings literally states its tiebreaker order as "Win % → Head-to-head → Goal difference → Wins" while the internal audit found head-to-head isn't implemented and basketball actually sorts by points. A commissioner adjudicating a real playoff seed on this claim is being told something false by the product itself.
4. **Media is a "Soon" label and nothing else.** For African university sports specifically — where the photographer with a phone and the social media manager posting to the department's Instagram *are* the media operation — this is the single biggest missed distribution opportunity in the product, not a nice-to-have.
5. **No visible notification surface despite a real notification backend.** Push infrastructure, VAPID keys, a `push_subscriptions` table — all built, all wired to zero in-app place a user can see what they were sent. A parent following their kid's team has no bell to check.
6. **Real-time has no resilience story for the exact network conditions it's built for.** No reconnect/backoff on any Supabase Realtime subscription. On the mobile networks this app is explicitly targeting, a dropped socket means a fan's scoreboard silently freezes with no "reconnecting" indicator — the worst possible failure mode for a live-score product.

---

## 4. STAKEHOLDER ROLEPLAY — 20 PERSPECTIVES

*(Severity in brackets is the persona's single biggest issue.)*

**1. Student who finds it on TikTok** — Lands on a slick dark-mode scoreboard with live scores updating, thinks "wait, my school has this?" Genuine hook. Then taps the one news post and it says "gsongsrngrs." Immediately screenshots it to the group chat — not the reaction Fenrix wants going viral. **[Critical — first impression]**

**2. Casual fan watching campus sports** — Home screen answers "is anything on right now" in one glance, which is exactly the job. Box score depth is a pleasant surprise for a university game. Loses interest fast on the team page because the record just says "0D" with no wins or losses. **[High]**

**3. Varsity athlete** — Finds their own player page, sees a shot chart of their own season — genuinely cool, nobody's done that for them before. But their position shows as "/ SG" (their primary position vanished) and there's no way to see career totals across seasons, only this one. Feels seen and slightly broken at the same time. **[Medium]**

**4. Coach** — The lineup and box score tooling is more than they've ever had. But there's no deeper workflow — no availability tracking, no eligibility paperwork, no scouting notes — so it's a stats tool, not the assistant-coach-in-your-pocket the "Sports OS" name implies. Also has to be manually onboarded by an admin; can't self-register. **[Medium]**

**5. Scorer operating live** — This is where Fenrix is strongest: three-device split, offline queue, undo/void on a bad entry. A volunteer scorer with patchy dorm wifi can actually do this job without panicking. Volleyball scoring, though, dead-ends into a match centre with two stat rows — feels like using a beta feature mid-launch. **[Medium, High for volleyball specifically]**

**6. Photographer** — Opens the nav drawer looking for anywhere to attach photos to a match. Finds "Media — Soon." Nothing else in the entire product acknowledges that photos exist. This persona currently has zero reason to open the app at all. **[Critical — gap, not bug]**

**7. Social media manager** — Same wall as the photographer, plus no shareable graphic/recap card generator for Instagram or WhatsApp Status, which is where this audience actually lives, not inside the app. The AI recap pipeline exists in code but is disabled (no API key configured) and wouldn't help this persona anyway since there's no share surface for it. **[High]**

**8. Campus ambassador** — The "Bring Fenrix to Your School" demo-request flow in the nav drawer is a real, working lead-capture form — genuinely useful for this persona's job. But the product they'd be showing a rival school's admin has "gsongsrngrs" on the homepage and test-looking rosters. Hard to pitch credibility with that on screen. **[High]**

**9. Sports commissioner** — Season/competition tooling (round-robins, cup draws, playoff series with self-healing bracket advancement) is legitimately more sophisticated than what most semi-pro leagues run on. But the standings page tells them a tiebreaker methodology the code doesn't actually execute — the exact kind of gap that turns into a disputed seeding argument at the worst possible moment, in public, with receipts. **[Critical — dispute risk]**

**10. University management deciding whether to buy it** — Sees a real product with a real admin console gated behind real login, not a prototype. Then sees the same content-hygiene issues everyone above saw, plus zero media capability, plus a "Powered by Fenrix Partners" footer implying sponsorship infrastructure that doesn't functionally exist yet (`MonetizationBanner` is a static placeholder). Would ask "is this ready for our name on it," and today the honest answer is not quite. **[High]**

**11. Sponsor** — The only sponsor-facing surface in the entire app is a static footer line. No placement inventory, no impression tracking, nothing to buy. If Fenrix's business model depends on sponsorship at all, this persona currently has nothing to say yes to. **[High — revenue gap]**

**12. Parent following their kid** — Can follow a team (localStorage-based, not an account, so it doesn't survive a new device or browser). Wants a notification when their kid's game starts or their kid scores — the backend for exactly this exists — but there's no bell, no inbox, nothing to check. Push notifications, if subscribed, arrive with no in-app record afterward. **[High]**

**13. First-time user** — Onboarding's league picker shows raw acronyms (ACBL, ACPL, ACWPL, ABA, AFA) grouped under school names, with zero indication of which sport each one is or what any of these initials mean. A brand-new user has no way to know ACBL is basketball and ACPL is football without guessing. Most will hit "Skip for now," which defeats the personalization the onboarding exists to set up. **[High — onboarding comprehension]**

**14. Returning daily user** — Home screen genuinely earns a daily-check habit ("2 live · 2 today" is a good hook). But there's no personalization payoff for the leagues chosen at onboarding beyond a generic feed, and no notification surface to pull them back in between visits — daily-return has to be self-motivated with no product nudge. **[Medium]**

**15. Disabled user (accessibility)** — Zero `sr-only` labeling anywhere in the codebase, one global focus-visible ring with no per-component verification, roughly fifty click handlers on non-interactive `<div>`s rather than real buttons. A screen-reader user hitting the standings table gets numbers with no reliable association to which quarter or which stat they belong to. This isn't "needs polish" — it's "hasn't been tested with a screen reader at all yet." **[Critical]**

**16. UX expert** — Information architecture is mostly right (Home → Fixtures → Standings → Stats → Transfers is the correct top-level set, bottom nav on mobile is correctly sized at 70×57px touch targets). But the recurring "half-rendered template" pattern (record, position, win%) reads as a QA gap, not a design gap — the designs are fine, the data-binding isn't finished. **[Medium]**

**17. Senior mobile UI designer** — 375px viewport holds up cleanly, no horizontal scroll, bottom nav present and correctly sized. Icon-only buttons (search, menu) sit at 40×40px, just under the 44px comfortable-tap convention — small but real. The bigger note: nothing about the layout signals "built mobile-first" beyond it not breaking — there's no mobile-specific interaction (swipe between match tabs, pull-to-refresh) that would make it feel native rather than responsive. **[Low]**

**18. Product manager** — The core loop (schedule → score → publish → stand) is genuinely done. The "Sports OS" positioning is not yet earned — no media, no notification surface, no sponsor inventory, no deeper coach workflow. The product is honest about some of this (the "Advanced stats coming soon" placeholder deliberately avoids faking zeros — good instinct), but the pitch is currently ahead of the build in a way that will get noticed in a sales conversation. **[High — positioning risk]**

**19. Statistician** — Basketball box score is strong; the career-stat view is thinner (no turnovers, fouls, or minutes at the aggregate level per the internal audit). Volleyball stats don't reach the career view at all — kills and aces are captured live and then vanish. Football is the most complete of the three. Uneven parity across three sports marketed as equal citizens. **[High]**

**20. Founder building a billion-dollar sports company** — The hard, differentiated part (real-time event-sourced scoring infra across three sports, offline-first for volunteer scorers, self-healing bracket generation) is built and it's good. The parts every competitor eventually builds anyway (media, notifications inbox, sponsor units) aren't. That's the wrong order if the goal is defensibility *and* revenue at the same time — the infra is a moat competitors can't easily copy; media/social distribution is what actually gets a campus to adopt something as its default channel. Right now Fenrix has the moat and not yet the reason to cross it. **[Strategic]**

---

## 5. UI AUDIT

- **Visual consistency:** strong. Charter design tokens (charcoal `#0D0E10`, volt `#CCFF00`, crimson `#E50914`) are applied consistently across home, match, team, and player surfaces. **[Low — polish only]**
- **Typography/hierarchy:** clear score-first hierarchy on match cards and headers; stat tables use consistent small-caps section labels (SCORING, REBOUNDING, PLAYMAKING) that scan well. **[Nice to have: hierarchy for "did not play" bench rows in box score is currently identical weight to players who logged real minutes — dilutes scannability.]**
- **Color:** live-status uses color (a green/volt "Live" chip) — confirm it's paired with text/icon, not color alone, for colorblind users; spot-checked but not exhaustively verified across every status chip. **[Medium]**
- **Recurring broken-template bug:** team record (`· 0D ·`), player position (`/ SG`), standings win% (`.1000`) — three separate pages exhibiting the same class of "string template with a missing interpolated value" bug. Worth a single sweep across all display-formatting helpers rather than three separate fixes. **[High]**
- **Data density:** basketball box score includes zero-stat non-participating bench players inline with real contributors — same visual weight, harder to scan who actually played. **[Low]**
- **Loading states:** only 2 routes (`player/[id]`, `team/[slug]`) have a `loading.tsx` skeleton; every other route (fixtures, standings, leaders, match, admin, scorer, tournaments) shows a blank flash on navigation. **[Medium]**
- **Empty states:** genuinely good where they exist — "No teams have been added to this season," "The bracket hasn't been drawn yet — check back soon" are clear, calm, on-brand copy rather than raw nulls or broken layouts. **[Strength]**

## 6. UX AUDIT

- **Navigation:** top nav (desktop) + bottom nav (mobile) + slide-in drawer for secondary items is a sound three-tier IA. Drawer surfaces real network stats (5 leagues, 22 teams, 19 matches) which is a nice trust signal. **[Strength]**
- **Onboarding:** league picker mixes school identity and league/sport identity in one flat list of acronyms with no sport labeling — the single biggest first-run comprehension gap in the product. **[High]**
- **Tab switching in Match Centre:** functional but occasionally needs a moment to re-render after tap — not a hard failure, but on a slow connection this reads as "did my tap register," which erodes confidence in a live product specifically. **[Medium]**
- **Search:** fast, works well for partial name matches, correctly scoped to Players/Teams sections. Architecturally loads the full player table client-side, which is a scale risk as the network grows past a handful of schools, not a UX problem today. **[Low today, High at scale]**
- **Following/favorites:** anonymous, localStorage-only — doesn't survive a device change, doesn't power any actual notification delivery preference beyond the push-subscription toggle. **[Medium]**
- **Standings tiebreaker copy vs. actual logic:** covered above — a UX honesty problem as much as a UI one. **[Critical]**

## 7. PRODUCT AUDIT

- **Core loop is complete and good:** schedule → score → publish → stand works end to end, live-tested, across football and basketball.
- **Volleyball is a third of the pitch and a fraction of the build:** rotation engine and live scoring exist, but the public match centre and career stats don't reach parity with the other two sports. Marketing "three sports" today oversells volleyball specifically. **[High]**
- **"Sports OS" is a bigger claim than the current feature set supports.** No media, no notification inbox, no sponsor inventory, no eligibility/compliance tooling, no scheduling constraints (venue conflicts, academic calendar). The honest current positioning is "live scoring and league-publishing platform," which is still a strong, sellable product — it just isn't yet the OS claim. **[Strategic — positioning]**
- **Transfers/registration flow is well-built** (atomic RPC, coach recruit tab, window open/close state) but free-text fields (loan notes, nicknames) have no formatting guardrails, so real registrar use will look messier than the demo data already does. **[Low]**

## 8. TECHNICAL AUDIT

*(Full detail from source review; treat `FENRIX_AUDIT.md` as the systems-of-record for anything not repeated here.)*

- **Stack:** Next.js 15 (App Router), React 19, TypeScript 5.9. No client state library — plain `useState`/`useEffect` plus Supabase Realtime, which is appropriate at current scale but means every live surface hand-rolls its own subscription logic rather than sharing one pattern.
- **Four purpose-built Supabase clients** (browser, cookie-bound server, cookieless public, service-role admin) is a genuinely good pattern — the cookieless `public.ts` client exists specifically to keep cacheable public pages from being forced into dynamic rendering by cookie access.
- **Caching gap:** the infrastructure to cache public pages (`createPublicClient`) exists, but **zero routes set `revalidate`** — every standings/fixtures/team page view is still a cold Supabase round trip. The fix that was built (M4) is necessary but not sufficient; nobody's turned caching on yet. **[High]**
- **Realtime fan-out:** `LiveMatchView.tsx` fires a fresh per-row enrichment query on every match event for every concurrent viewer — one goal in a match with 200 fans watching means ~200 near-identical Supabase round trips. The global refresh-storm bug (unfiltered `LiveDataRefresher` subscription) was found and fixed; this per-match-page version of the same class of problem was not. **[High]**
- **No realtime reconnection/backoff anywhere** — a dropped Supabase Realtime socket on a flaky mobile connection silently stops delivering updates with no client-side detection or recovery, and no visible "reconnecting" state for the fan. This is the single highest-leverage reliability fix for the stated African-mobile-first audience. **[Critical for the target market]**
- **Dead code:** `useRealtimeMatch.ts` is a fully-implemented, correctly-cleaned-up hook that is imported nowhere — a superseded duplicate of what `LiveMatchView.tsx` does inline. Trivial removal.
- **`ScorerConsole.tsx` is 2,674 lines** (grew from 2,556 at last audit) holding three sports' scoring logic, offline queue wiring, hotkeys, and modal funnels in one file — a real and growing maintainability risk ahead of onboarding more schools/scorers.
- **Security posture, current state:** the three previously-unauthenticated service-role API routes and the Season Reset global-wipe bug are both fixed and independently re-verified live (401s/403s confirmed against the running app as an anonymous caller). Outstanding manual step: enable Supabase Point-In-Time-Recovery before any real pilot — nobody with repo access can do this from code. **[Critical, ops-only, not a code task]**
- **Two SQL migrations are written but not yet applied to production** (`phase-bl-volleyball-career-stats.sql`, `phase-bm-production-hardening.sql`) — both need to be run through the Supabase SQL Editor. **[High]**

## 9. MOBILE AUDIT

- 375px viewport: no horizontal overflow, layout holds cleanly.
- Bottom nav touch targets: 70×57px — comfortably above accessibility minimums.
- Icon-only header buttons (search, menu): 40×40px — just under the 44px comfortable-tap convention, worth bumping.
- Real PWA: installable manifest (192/512 icons, standalone display, portrait lock — correct call for a scores app), service worker with network-first HTML and cache-first static assets, genuine offline fallback shell.
- **Gap:** offline support is "show a static offline page," not "let a fan browse the standings/fixtures they already loaded five minutes ago while their signal drops in a stadium." For the stated low-connectivity context, a stale-while-revalidate cache on read-heavy public pages would do more for the actual audience than most other items on this list. **[High — African-context specific]**
- No systematic verification at 320px (smallest common Android budget-device width) — flagged as untested, not confirmed broken.

## 10. ACCESSIBILITY AUDIT

- **Zero `sr-only` utility usage anywhere in the codebase.** Every icon-only control (search, menu, theme toggle, follow button, back arrow) has no guaranteed accessible name beyond whatever ad hoc `aria-label` happens to be present. **[Critical]**
- One global `:focus-visible` ring exists (an improvement over nothing) but isn't verified per component.
- Roughly 50 `onClick` handlers on non-semantic `<div>`s rather than real buttons/links — each one is invisible to keyboard-only navigation.
- Standings/box-score tables expose header cells to the accessibility tree but the numeric data cells often don't carry a reliable text association back to their column — a screen-reader user gets "Team, Total, SNI, VET" with no dependable way to know which number is which quarter.
- `role="dialog"` is correctly used on the three modal surfaces (nav drawer, demo request, player drawer); focus-trap/Escape-to-close behavior was not independently verified on all three in this pass.
- **Net assessment: this product has not yet been tested with a screen reader**, and it shows. This is the lowest-scoring dimension of the entire audit and should be treated as a compliance risk the moment a university's disability-services office looks at it, not just a nice-to-have.

## 11. BUSINESS AUDIT

- **No functioning monetization surface today.** `MonetizationBanner` is an explicit, documented stub ("reserved for future partner ads"). The only sponsor-facing element live is a static "Powered by Fenrix Partners" footer line. If sponsorship is part of the business model, there is currently nothing to sell.
- **No self-serve growth path.** Every account (admin, scorer, coach outside the token-based no-login doors) has to be manually provisioned — this caps how fast Fenrix can expand to a new school without founder involvement in every onboarding.
- **The demo-request lead capture in the nav drawer is real and working** — a genuine, if small, sales-assist tool already in production.
- **Pricing/packaging isn't visible anywhere in the product** — not unusual for this stage, but worth noting there's no "what does a school actually pay for" surface in-app at all, even for the ambassador persona pitching a new school.

## 12. FAN EXPERIENCE AUDIT

- The home screen's "2 live · 2 today" framing is the single best UX decision in the product — it answers the only question a casual fan actually has in one glance.
- Live match centre (team comparison → box score → play-by-play) genuinely rewards a fan who stays on the page during a game.
- The experience falls apart the moment a fan leaves the app: no notification inbox, no reconnect indicator if the live feed drops, no share graphic to post the result anywhere. Fenrix currently owns the 10 minutes a fan spends inside the app and none of the time before or after.

## 13. SCHOOL ADMINISTRATOR AUDIT

- The admin console is real, auth-gated correctly, and covers the operational basics (matches, teams, players, seasons, tournaments, content, leads, network, transfers, audit log) without any stub pages.
- 12 flat, undifferentiated nav items with no grouping is a genuine usability tax on a non-technical administrator learning the tool for the first time — grouping into Competition Ops / Content / People / Network would cut the learning curve significantly.
- No bulk actions anywhere in the admin surface (bulk player import exists as its own module, but day-to-day bulk edits — e.g., correcting ten players' positions at once — don't).
- The Season Reset tool's original global-wipe bug is fixed and scoped correctly per the internal audit's live verification; an administrator relying on it today should still get a database backup/PITR confirmed before trusting it on real season data, since that step is explicitly still outstanding.

## 14. PHOTOGRAPHY & MEDIA AUDIT

- This is close to the single largest gap in the entire product relative to how African university sports actually get covered. **There is no photo upload, no gallery, no highlight clip, no stream link, anywhere in the fan-facing product.** The nav drawer's own "Media — Soon" label is an honest admission of this, not a hidden gap.
- Given that campus sports coverage in this context is overwhelmingly *visual and social* (a photographer's Instagram post, a highlight reel on a WhatsApp status) before it is ever *statistical*, this is arguably higher-leverage than several of the stat-engine investments already made. **[Critical strategic gap]**

## 15. STATISTICS AUDIT

- Football is the most complete: deep event capture, shot funnels, GK telemetry, offside tracking.
- Basketball is strong live (eFG%/TS%, shot zones, quarter breakdowns) but thinner in the aggregated career view (no turnovers/fouls/minutes at that level per the internal audit).
- Volleyball is the clear laggard: live rotation/point scoring works, but almost none of it reaches the public stat surfaces — kills and aces are captured and then effectively disappear from any career or leaderboard view.
- Standings tiebreaker methodology displayed to users doesn't match what the sort logic actually does — a statistician or commissioner persona will notice this immediately and it undermines trust in every other number on the page.

## 16. PERFORMANCE AUDIT

- **Zero image optimization**: 34 raw `<img>` tags, zero uses of `next/image`, despite `next.config.ts` already whitelisting the right remote hosts for it. This is the single cheapest, highest-leverage performance fix available in the codebase today. **[High]**
- **Zero page-level caching** (`revalidate`) despite the client architecture (`createPublicClient`) existing specifically to enable it.
- **Per-viewer realtime query fan-out** on live match pages scales badly with exactly the audience spike a real derby produces.
- **The global refresh-storm bug is fixed and well-engineered** — worth citing as a real win, not just a fixed bug: debounced, visibility-aware, opted out of scoring routes, verified in source.
- **Only 2 of ~20+ routes have loading skeletons**, so most navigation shows a blank flash rather than a perceived-performance cue.

## 17. BRANDING AUDIT

- The Charter token system (charcoal/volt/crimson, Inter typeface) is consistently enforced and is genuinely the strongest non-engineering asset in the product — it doesn't read like a template, it reads like a considered identity.
- The volt-green energy fits a youth/campus audience far better than a navy-and-white "professional broadcast" palette would have.
- Branding is undermined in the same place everything else is: placeholder/garbled content sitting inside an otherwise polished visual system reads worse than the same content would in a plainer product, because the polish sets an expectation the content then breaks.

## 18. COMPETITIVE POSITION

Against the actual baseline — WhatsApp groups, Instagram stories, paper scoresheets, no persistent record — Fenrix is not competing with anything that currently exists in African university sports at this level of depth. That is a genuine, defensible position. The risk is not a competitor beating Fenrix on stats engineering; it's a much lower-tech alternative (a well-run Instagram account with a photographer and a good caption writer) continuing to win the *attention and distribution* battle while Fenrix wins the *data* battle, because Fenrix currently has no answer to "where do I post this for people to actually see it." Closing the media/social gap is what converts a superior product into the actual default channel.

## 19. FEATURES THAT SHOULD BE REMOVED

- **`MonetizationBanner`** — currently a non-functional stub. Either build a real sponsor-placement unit or remove it; a visibly fake ad slot is worse for trust than no ad slot.
- **`useRealtimeMatch.ts`** — dead code, unused anywhere, duplicates `LiveMatchView.tsx`'s inline implementation. Delete it.
- **Zero-stat "did not check in" bench rows inline with real box-score entries** — either visually de-emphasize (muted row) or collapse them behind a "show full roster" toggle; as-is they add noise without adding information.

## 20. FEATURES THAT SHOULD BE SIMPLIFIED

- **Onboarding league picker** — add a plain-language sport tag to every acronym (e.g., "ACBL — Basketball") so a first-time user isn't guessing.
- **Admin nav** — group 12 flat items into 3–4 labeled categories.
- **Transfers/content free-text fields** — structured inputs for loan type/release terms instead of an open paragraph field, so registrar-entered data doesn't degrade into typo'd prose.
- **Standings tiebreaker claim** — either implement head-to-head to match the displayed methodology, or simplify the displayed copy to describe what the sort actually does. Don't ship a mismatch between the two.

## 21. FEATURES WORTH ADDING

- **In-app notification bell/inbox** — the backend (push subscriptions, VAPID, match-event triggers) already exists; there is currently no UI surface for it at all. This is the highest ratio of "already built" to "not yet visible" in the entire product.
- **Media capture: photo galleries per match, and auto-generated shareable recap/result graphics for WhatsApp Status and Instagram** — the single highest-leverage addition for the actual distribution reality of African campus sports. The AI recap pipeline already exists in code (Claude-based, currently disabled by a missing API key) and could feed this directly once there's a share surface for it to feed.
- **Realtime reconnect/backoff with a visible "reconnecting" state** on the match page — directly serves the stated low-connectivity, mobile-first audience.
- **Stale-while-revalidate caching for public read pages** (fixtures/standings/team) — lets a fan keep browsing recently-loaded data on a dropped connection instead of hitting a cold spinner.
- **A real sponsor placement unit** behind the existing footer credit — turns a business-model gap into an actual sellable surface.
- **Self-serve or lighter-weight coach/athlete account creation** — reduces founder-in-the-loop friction for onboarding new schools.

---

## 22. THE 30/60/90 ROADMAP

### 30 Days — Critical, highest ROI, mostly not code

| Item | Severity | Why now |
|---|---|---|
| Purge/replace placeholder content: the "gsongsrngrs" news post, the whole-year tournament date, any dev/test-looking roster entries | **Critical** | First thing every single one of the 20 personas sees. Five-minute fix with outsized damage if left. |
| Confirm Supabase PITR is enabled | **Critical** | Outstanding since the last audit; a prerequisite for trusting the Season Reset tool with real season data. |
| Apply the two pending SQL migrations (`phase-bl-volleyball-career-stats.sql`, `phase-bm-production-hardening.sql`) | **Critical** | Already written, just not run. |
| Fix team record template (`· 0D ·` → real W-L-D) | **High** | Core info missing on every team page. |
| Fix win% formatting (`.1000` → `1.000`) | **Medium** | Trivial, but a statistician/commissioner will notice immediately. |
| Fix player position display (missing first position in multi-position players) | **Medium** | Same bug class as above — worth one sweep across all display-formatting helpers. |
| Reconcile standings tiebreaker copy with actual sort logic | **Critical** | Currently tells users something false; real dispute risk at a real playoff seeding. |
| Add realtime reconnect/backoff + a visible "reconnecting" indicator on the match page | **High** | Directly serves the stated African-mobile-first audience; currently the scoreboard can silently freeze. |
| Add plain-language sport labels to the onboarding league picker | **High** | First-run comprehension gap; most users currently just skip it. |
| Add a branded `not-found.tsx` | **Low** | Cheap polish, currently falls through to Next's generic 404. |

### 60 Days — Medium priority, better polish, better workflows

| Item | Severity |
|---|---|
| Build a real in-app notification bell/inbox on top of the existing push backend | **High** |
| Adopt `next/image` across the app, **and validate/allowlist free-text image URL fields first** (ContentForm, PromoControlsPanel, NetworkManagerForms) so the latent SSRF surface doesn't go live along with it | **High** |
| Add `loading.tsx` skeletons to the remaining ~18 routes | **Medium** |
| Regroup the 12-item flat admin nav into labeled categories | **Medium** |
| Volleyball buildout: get kills/aces/etc. into the career stat view and give the match centre parity with football/basketball | **High** |
| Stale-while-revalidate caching for fixtures/standings/team pages | **Medium-High** |
| Accessibility pass: `sr-only` labels on every icon-only control, convert clickable `<div>`s to real interactive elements, verify focus-trap/Escape on all modal surfaces | **Medium** |
| Structured input fields for transfer/content free-text notes | **Low-Medium** |
| Set page-level `revalidate` now that `createPublicClient` exists to support it | **High** |

### 90 Days — Premium features, future vision, scalability

| Item | Severity |
|---|---|
| Media system: per-match photo galleries + auto-generated shareable recap graphics (WhatsApp/Instagram), wired to the already-built AI recap pipeline | **High — strategic** |
| Real sponsor placement unit behind the existing "Powered by" footer credit | **Medium — revenue** |
| Self-serve or lighter-weight account creation for coaches/athletes | **Medium** |
| Deeper coach workflow: availability, eligibility documentation | **Medium** |
| Basketball career-stat parity (turnovers, fouls, minutes) and football per-90 metrics | **Medium** |
| Split `ScorerConsole.tsx` into per-sport modules before onboarding more schools | **Low — internal risk** |
| Component/integration/E2E test coverage above the current pure-library-only baseline | **Medium** |

---

## CLOSING NOTE

Every persona in this document who spent real time in the product came away more impressed by the engineering than they expected to be, and more put off by the presentation than they should have needed to be. That's a fixable, even fortunate, position to be in: the hard part is already built. The next 30 days should be almost entirely about making the product look as finished as it actually is underneath.
