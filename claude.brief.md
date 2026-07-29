# ACity Sports App — Claude Session Brief (VANGUARD Rebrand + Stealth Mode + Live Match UI)
**Date:** 2026-07-07
**Status:** ✅ All work below verified in-browser (Claude Preview) and type-checks clean (`npx tsc --noEmit`). Nothing committed to git yet — all changes are in the working tree.

---

## What I Did This Session

### 1. Read the Vanguard rebrand docs
Project's forward-facing brand moved from **LeagueOS** → **VANGUARD** ("The Collegiate Sports Operating Ecosystem") per `LEAGUEOS_DOCS/00_VANGUARD_CHARTER.md`. Canonical docs live in `Vanguard/` (root) and `LEAGUEOS_DOCS/`. Current priority per `12_CURRENT_PROJECT_STATUS.md` is pre-launch org work, not code — but the actual session pivoted to concrete feature work at the user's direction.

### 2. Built Stealth Mode (pre-launch access gate)
- **`stealth-mode-setup.sql`** (run this in Supabase SQL editor — **replace the placeholder `you@example.com` with a real email first** or you'll lock yourself out): creates `app_config` (feature flags, public-read RLS) and `stealth_allowlist` (self-read-only RLS — the list itself is never publicly exposed).
- **`src/middleware.ts`**: gates almost every route (pages *and* API) behind `app_config.stealth_mode_enabled`. If enabled, requires a signed-in Supabase user whose email is in `stealth_allowlist`; else redirects to `/stealth`. **Fails open** if the table doesn't exist yet (safe default before you run the SQL).
- **`src/app/stealth/`**: new full-bleed gate/login page (Supabase password auth), first real usage of the Midnight Vanguard palette.
- Added `/stealth` and later `/login` to the route-exclusion checks in `Header.tsx` / `BottomNav.tsx` / `LiveTicker.tsx` (same pattern as `/admin` and `/scorer`) so those routes render full-bleed without nav/header bleed-through.

### 3. Full Midnight Vanguard visual reskin
Design tokens added to `tailwind.config.ts` (`colors.vanguard.charcoal/volt/crimson`) and `globals.css` CSS vars: **Tactical Charcoal `#0D0E10`**, **Volt Green `#CCFF00`**, **Monaco Crimson `#E50914`**.

Reskinned 44+ files (delegated to a sub-agent with an explicit color-mapping spec, then verified myself): all brand chrome (buttons, active nav states, live indicators, hero, login, admin shell, follow button, focus rings) converted from the old red brand to volt/crimson. **Deliberately left untouched**: `EventTypeConfig.color` semantic sport colors (yellow/red cards, goal=green) in `ScorerConsole.tsx` / `EventLog.tsx` / `LiveMatchView.tsx`, and per-team `primary_color` data defaults — these are sport/data semantics, not brand.

Follow-up precision fixes:
- `/login` chrome bleed-through fixed (added to the Header/BottomNav/LiveTicker exclusion list).
- Scorer console base canvas (`src/app/scorer/layout.tsx` + `ScorerConsole.tsx` root div) forced from `bg-gray-900` to exact `bg-vanguard-charcoal`.
- Homepage hero heading `ACITY SPORTS` → `VANGUARD`; root `<title>`/PWA app title → `VANGUARD` (`src/app/layout.tsx`); dark-mode body background forced from a gradient blend to a **flat** `dark:bg-vanguard-charcoal` (verified via computed style: `rgb(13,14,16)` = exactly `#0D0E10`).
- **Known inconsistency, not yet fixed:** the global `Header` logo lockup still reads "ACITY SPORTS" everywhere except the homepage hero — left alone because it's shared chrome across every page, out of the "homepage only" scope given. Flag to user before touching site-wide.

### 4. Live Match Dashboard + Box Score + Player Drawer
Rebuilt `src/components/matches/LiveMatchView.tsx` into an ESPN/SofaScore-style experience:
- **Sticky charcoal score strip** (`sticky top-16`) with a live running clock (`LiveClock` component, ticks off the newest `half_start`/`quarter_start`/`set_start` event, pauses correctly at breaks/halftime).
- **Segmented tabs** built into the strip: `MATCH FEED` (reverse-chron event ticker, player names are clickable) / `BOX SCORE`.
- **New `src/components/matches/BoxScore.tsx`**: per-team data grid — Player | PTS/GLS | AST | BLK/SAV | FLS — sorted by score → assists → jersey number, volt/crimson stat highlighting.
- **New `src/components/matches/PlayerDrawer.tsx`**: framer-motion bottom sheet (drag-to-dismiss), 4-stat tiles (score/assists/blocks-or-saves/fouls) + a placeholder "14-Zone Shot Distribution" slot for future work.
- **Shared engine**: `src/lib/utils/singleGameStats.ts` — both the Box Score and the Drawer compute from this so numbers always match.
- `src/app/match/[id]/page.tsx` now also fetches both teams' active rosters server-side and passes them down.
- Verified end-to-end live in the browser on a real finished match (VET 16–26 SNI): tab switching, box score sort/highlighting, and drawer opening from **both** the Match Feed and the Box Score entry points, with matching stats.

---

## ⚠️ ACTION REQUIRED

1. **Run `stealth-mode-setup.sql`** in Supabase SQL Editor — but first edit the file to replace `you@example.com` with your real email, or you will lock yourself out of your own app once stealth mode activates.
2. Decide whether to unify the **Header logo branding** ("ACITY SPORTS" → "VANGUARD") site-wide — currently inconsistent with the homepage hero and page title.
3. The 14-Zone Shot Distribution in the Player Drawer is a **visual placeholder only** — no real zone/shot-location data model exists yet.

---

## How to Resume
```powershell
cd C:\Users\User\Documents\acity-sports-app
npm run dev
```
Key new/changed files this session:
- `stealth-mode-setup.sql`, `src/middleware.ts`, `src/app/stealth/`
- `tailwind.config.ts`, `src/app/globals.css` (Vanguard tokens)
- `src/components/matches/LiveMatchView.tsx`, `BoxScore.tsx` (new), `PlayerDrawer.tsx` (new)
- `src/lib/utils/singleGameStats.ts` (new)
- `src/app/match/[id]/page.tsx`, `src/app/layout.tsx`, `src/components/home/Hero.tsx`
- `src/app/scorer/layout.tsx`, `src/components/scorer/ScorerConsole.tsx` (charcoal base only)
- `src/components/layout/Header.tsx`, `BottomNav.tsx`, `src/components/realtime/LiveTicker.tsx` (route exclusions)
- 44 other files reskinned red→volt/crimson (see prior turn's file-by-file list in transcript if needed)

Nothing has been committed — recommend reviewing with `git diff --stat` and committing in logical chunks (stealth mode / reskin / live match UI) rather than one giant commit.
