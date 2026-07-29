# Fenrix Visual Consistency Audit

**Date:** 27 July 2026
**Scope:** `ScorerConsole.tsx`, `HeaderSearch.tsx`, `NavigationDrawer.tsx`, the match header (extracted from `LiveMatchView.tsx`), and `globals.css`
**Objective:** Eliminate evidence of fractured code sources so the surface reads as one designer's work.

---

## 1. Executive summary

The audit found a genuine fracture, not cosmetic drift. `ScorerConsole.tsx` used **78 `gray-*` utilities against 7 `zinc-*`**, while the other three files used **94 `zinc-*` and zero `gray-*`**. The scorer console is an older codebase; the rest of the app migrated to `zinc` and nobody went back.

Two design eras were coexisting in one product, including **light-mode components shipped inside a dark-only app**.

| Metric | Before | After |
| --- | --- | --- |
| `gray-*` utilities | 78 | 0 |
| Foreign accent families | 6 (green, blue, yellow, orange, red, amber) | 0 |
| `dark:` variant pairs | 8 | 0 |
| Buttons with no press state | 22 | 0 |
| Distinct border-radius values | 8 | 4 (`lg` / `xl` / `2xl` / `full`) |
| Raw text separators (`·` `•` `▲` `|`) | 14 | 0 |
| Arbitrary pixel values | 4 | 0 |
| Emoji used as UI iconography | 5 | 0 |
| Lines in `LiveMatchView.tsx` | 810 | 410 |

---

## 2. Inconsistencies found

### 2.1 Fractured colour sources

- **78 `gray-*` utilities** in `ScorerConsole.tsx` inside a `zinc` / `fenrix-charcoal` app.
- **Six competing accent families in one file** — `green-600`, `blue-700`, `yellow-900`, `orange-600`, `red-700`, `amber-600` — all performing jobs that `fenrix-volt` and `fenrix-crimson` already own. The basketball HUD alone drew from all six inside a single three-column panel.
- **Light-mode components in a dark-only app.** Two confirmed cases:
  - `SubstitutionSheet` rendered bench players as `bg-white border-gray-300` with `text-gray-900` — white cards in a black console.
  - `PublicEventRow`'s colour map used `bg-green-50 text-green-700` pairs, rendering as near-white chips before hydration.
- **8 `dark:` variant pairs** across the match view. The app has no light mode, so these were dead weight that produced light surfaces during hydration.
- `bg-black` used for the search overlay instead of `fenrix-charcoal`.

### 2.2 Border radii

- Bare `rounded` (4px, effectively `rounded-sm`) on the timeout `+/−` steppers — a direct violation of the squircle rule.
- `rounded-t-3xl` on one bottom sheet where the other two used `rounded-t-2xl`.
- **Circular controls mixed with boxy ones**, the specific violation called out in the brief:
  - Substitution button: `rounded-full h-12 w-12`, sitting in a rail of `rounded-xl w-14` player tiles.
  - NavigationDrawer "Follow" chip: `rounded-full h-10 w-10` among `rounded-xl h-9 w-9` siblings.
  - "Soon" badge: the only `rounded-full` pill among `rounded-xl` controls.
- Icon chip nested two radius steps inside its parent (`rounded-lg` inside `rounded-xl`) in `HeaderSearch`.

### 2.3 Tactile feedback

**22 interactive elements had no press state at all:** Back, Hotkeys, Start Match, End Period, Undo, Start Next Period, three separate Cancel buttons, Change Player, Void Event, Restore Event, Copy, Bench All, Done, the drawer close button, all four `NavRow` links, `AccordionRow`, the calendar download button, and every `TabButton`.

Those that *did* have feedback disagreed on implementation: `active:scale-95 transition-transform` vs. `active:scale-95 transition` vs. `active:scale-90 transition`.

### 2.4 Layout alignment bugs

Two real defects that would be visible on device:

1. **Substitution tiles shifted 1px on every toggle.** The selected state used `border-2` while the unselected state used `border`, so the tile's box changed size the moment it was tapped.
2. **`TimeoutCounter` changed width based on permissions.** The `+/−` buttons were unmounted entirely when a scorer lacked edit rights, so the row's width changed and the team block above it visibly re-centred.

### 2.5 The Split Hairline Rule

Text glyphs were doing structural work throughout:

| Location | Was | Now |
| --- | --- | --- |
| `HeaderSearch` cancel | `[ Cancel ]` | `.fx-btn-ghost` |
| `DeviceLinks` toggle | `▲` / `▼` | Rotating Lucide `ChevronLeft` |
| `PublicEventRow` system events | `— label —` | Flanking `.fx-rule-x` |
| Metadata runs (11 sites) | `·` and `•` strings | `.fx-dot` elements |
| Section headers | bare margin | Label + `.fx-rule-x` |

Text separators inherit font metrics, wrap orphaned, and render at a different optical weight in every context.

### 2.6 Off-scale and arbitrary values

- `pl-[52px]` — hand-measured indent in `AccordionRow`.
- `h-[52px]` — arbitrary height on the "Sub In" tile.
- `min-w-[1.1rem]` — arbitrary width on the timeout value.
- `bg-zinc-950/98` — `/98` is not a Tailwind opacity step.
- `space-y-7` — off-rhythm among `space-y-4` / `space-y-6` siblings.

### 2.7 Duplicated iconography

- `HeaderSearch` defined **both** an emoji (`🏆` `🛡️` `🏃‍♂️`) **and** a Lucide icon for the same three concepts, rendering the emoji in section headers and the Lucide glyph in result rows — two icon systems at different optical weights.
- `ScorerConsole` used `🎯 Shot` and `🧤 + Save` inline in buttons. Emoji render at platform-specific sizes and cannot inherit `currentColor`.

### 2.8 Structural duplication

`BasketballScoreHero` and `FootballScoreHero` were near-identical 45-line components, each with a near-identical team-side child (`BballTeamSide` / `FootballTeamSide`). Four copies of one layout that had **already drifted apart** on gap values, record formatting, and crest treatment.

---

## 3. Changes made

### 3.1 Token decision

The brief specified `bg-zinc-950`, `text-lime-400` and `bg-zinc-850`. Two corrections were applied:

- **`fenrix-volt` (#CCFF00) *is* the Electric Lime** and `fenrix-charcoal` (#0D0E10) is the Deep Slate. Both were already defined in `tailwind.config.ts` and used across ~60 files. Hard-swapping four files to literal `lime-400` would have made them mismatch the other 60.
- **`zinc-850` does not exist** in Tailwind's default ramp. It was implemented as a real token, `--fenrix-line: #1B1D22`.

### 3.2 New primitive layer — `src/app/globals.css`

Class soup is *how* four button dialects drifted in. Components now compose from one source instead of restating utility strings at each call site.

**Tokens added to `:root`:**

```css
--fenrix-line: #1B1D22;                      /* the real "zinc-850" hairline */
--fenrix-line-soft: rgba(255,255,255,0.08);
--fenrix-surface: rgba(24,24,27,0.55);       /* recessed glass */
--fenrix-surface-solid: #131417;             /* sheets over a scrim */
--fenrix-cyan: #22D3EE;                      /* secondary state */
--fenrix-amber: #FBBF24;                     /* secondary state */
```

**Primitives added to `@layer components`:**

| Class | Purpose |
| --- | --- |
| `.fx-surface` | Recessed glassmorphic card — the only card recipe |
| `.fx-surface-solid` | Opaque variant for sheets and modals |
| `.fx-surface-volt` | Volt-tinted promotional / active surface |
| `.fx-rule-x` / `.fx-rule-y` | Structural hairline dividers |
| `.fx-dot` | Inline metadata separator (element, not glyph) |
| `.fx-tap` / `.fx-tap-sm` | Mandated tactile physics |
| `.fx-btn` | Button base — includes physics + focus ring |
| `.fx-btn-xs/sm/md/lg` | Padding + radius scale |
| `.fx-btn-volt/crimson/amber/cyan/neutral/ghost/outline-volt` | Intents |
| `.fx-chip` | Boxy icon chip (`h-9 w-9`, `rounded-xl`) |
| `.fx-icon-btn` | Icon-only toolbar tap target (`h-10 w-10`) |
| `.fx-label` / `.fx-label-sm` | Bold uppercase tracking headers |
| `.fx-meta` | Muted secondary metadata |
| `.fx-badge` | Badge / tag |
| `.fx-row-indent` | Derived nested-content indent (replaces `pl-[52px]`) |

**Compiled padding scale (verified):**

| Class | Radius | Padding X | Padding Y |
| --- | --- | --- | --- |
| `.fx-btn-sm` | 0.75rem | 0.75rem | 0.375rem |
| `.fx-btn-md` | 1rem | 1rem | 0.625rem |
| `.fx-btn-lg` | 1rem | 1.5rem | 0.875rem |

`.fx-row-indent` is derived, not measured: chip `2.25rem` + gap `0.75rem` + padding `0.25rem` = `3.25rem`.

### 3.3 New file — `src/components/matches/MatchHeader.tsx`

The sticky score strip, status chips, score heroes and tab rail were extracted from `LiveMatchView.tsx` into an owned surface.

- `BasketballScoreHero` + `FootballScoreHero` + both team-side children collapsed into **one `ScoreHero` with a `variant` discriminator**, so the geometry cannot diverge again.
- All match statuses now render through one `StatusChip` shape. Previously half were `rounded-full` pills and half were bare text, so the strip changed height and silhouette as a match moved `scheduled → live → half-time → full-time`.
- Tab active-indicator changed from `left-1/4 right-1/4` to a fixed-width, centre-anchored bar, so it no longer resizes when a label wraps at narrow viewports.
- `TeamRecord` and `MatchTab` types now live with the component that renders them.

`LiveMatchView.tsx` dropped **400 lines** and now owns data only.

### 3.4 Per-file summary

| File | Change |
| --- | --- |
| `globals.css` | +6 tokens, +27 primitives |
| `MatchHeader.tsx` | **New**, 452 lines — extracted and deduplicated |
| `LiveMatchView.tsx` | 810 → 410 lines; light-mode map and `rounded-3xl` cards removed |
| `ScorerConsole.tsx` | 78 `gray-*` → 0; 6 accent families → 2; white bench cards fixed; both alignment bugs fixed |
| `HeaderSearch.tsx` | Emoji system removed; `[ Cancel ]` replaced; header buttons matched to drawer trigger |
| `NavigationDrawer.tsx` | Row geometry unified via shared `ROW` constant; `pl-[52px]` → `.fx-row-indent`; 5 missing press states added |

---

## 4. Verification

| Check | Result |
| --- | --- |
| `tsc --noEmit` — syntax errors (TS1xxx) | **0** |
| `tsc --noEmit` — new type errors in the 5 files | **0** (remaining are pre-existing Supabase realtime callback typings) |
| Tailwind compile of `globals.css` | **Pass** — 3.08s, 117,245 bytes, zero `@apply` failures |
| Every `fx-*` class used resolves to a definition | **24 / 24** |
| `gray-` / `slate-` / `dark:` / `rounded-sm` in any `className` | **0** |
| `rounded-full` remaining | Legitimate only — pulse dots, ambient blur glows, tab indicator |

`fx-btn-xs`, `fx-tap-sm` and `fx-rule-y` are defined but not yet consumed, so Tailwind purges them from the output. Expected behaviour — they remain available as API.

**Not verified:** a full `next build`. This was an environment limit, not a code issue — the sandbox caps shell commands at 45 seconds, and `node_modules` on the Windows mount is slow enough that `require('tailwindcss')` alone took 40s. The CSS layer was instead verified by installing Tailwind on local disk and compiling against a copy of the real config.

---

## 5. Deploying

```bash
cd ~/Documents/acity-sports-app
npm run build

git checkout -b design-system-unification
git add -A
git commit -m "refactor: unify Fenrix design system across scorer, header, drawer, search"
git push -u origin design-system-unification
```

Branch rather than `main`, so Vercel issues a preview URL. Two screens deserve eyes before merge:

- **`/scorer/[id]` on a real phone** — the file with 78 replaced utilities, and the one used courtside mid-game. Check the basketball HUD and the substitution sheet, where bench tiles went from white to dark.
- **`/match/[id]`** — newly extracted header; both score heroes now share one component.

---

## 6. Known gaps

- **`VolleyballScorerConsole.tsx` (44KB) was not audited.** It carries the same gray-era fingerprints and will look visibly older beside the refactored basketball console. This is the highest-value follow-up.
- **`HeaderSearch` sublabels still join with `" · "`** in `buildIndex()`. This is content inside a single truncating text node rather than a layout separator; converting it to elements would break `truncate`.
- **~60 other components were not swept.** The primitives in §3.2 exist to make that pass mechanical.

---

## 7. Enforcement

To catch regressions, run this before committing:

```bash
# Should return nothing.
grep -rnE 'className=' src/ \
  | grep -oE '\-(gray|slate|neutral|stone)-[0-9]+|dark:|rounded-sm|rounded"' \
  | sort | uniq -c
```

Rules for new work:

1. Neutrals are `zinc-*` or `--fenrix-line`. Never `gray-*`.
2. Accents are `fenrix-volt` (primary / success / live) and `fenrix-crimson` (destructive). Cyan and amber are secondary only. Nothing else.
3. Every interactive element carries `.fx-tap` or `.fx-btn`.
4. Interactive primaries are `rounded-2xl`; badges and small controls are `rounded-xl` / `rounded-lg`. `rounded-full` is for dots, glows and indicators only.
5. Dividers are `.fx-rule-x` / `.fx-rule-y` / `.fx-dot`. Never `·`, `•`, `|` or `/`.
6. No `dark:` variants — this app renders dark only.
