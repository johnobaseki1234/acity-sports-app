# LeagueOS Figma Design System

> Version 0.1
> Date: 2026-07-02
> Status: First design foundation
> Companion doc: `docs/LEAGUEOS_BIBLE.md`

This document defines the first Figma-ready design system and prototype plan for LeagueOS.

The goal is not decoration. The goal is to create a visual and interaction system that can support real university sports operations, live match drama, and shareable athlete media.

---

## 1. Figma File Structure

Create one Figma file named:

```text
LeagueOS Design System and Prototype
```

Recommended pages:

1. Cover
2. Foundations
3. Components
4. MatchOS
5. BroadcastOS
6. AthleteOS
7. MediaOS
8. Admin and Operations
9. Mobile Prototype
10. Desktop Prototype
11. Archive

### 1.1 Cover Page

Include:

- product name: LeagueOS
- subtitle: Operating system for university sports
- version: 0.1
- date
- status label: Foundation prototype
- four product pillars: MatchOS, BroadcastOS, AthleteOS, MediaOS

The cover should feel official, like the front page of a serious sports product system.

---

## 2. Design Principles

### 2.1 Official Before Flashy

Every screen should first feel credible and usable.

Broadcast effects are allowed only when the underlying information is clear.

### 2.2 Fast On Matchday

Scorer, admin, and operations screens must prioritize speed:

- large targets
- clear hierarchy
- readable status
- low visual noise
- obvious recovery actions

### 2.3 Cinematic For Fans

Public match screens should feel like live sports coverage:

- bold score hierarchy
- team identity
- motion moments
- event drama
- live state clarity

### 2.4 Shareable By Default

Media surfaces should be designed for screenshots, social posts, and reposting.

Every major athlete or match moment should be convertible into a graphic.

### 2.5 Multi-Sport Native

Football, basketball, and volleyball must all feel first-class.

The design system should not assume that every sport has halves, goals, or one type of score.

---

## 3. Visual Modes

LeagueOS has three visual modes.

### 3.1 Operational Mode

Used for:

- scorer console
- admin pages
- match setup
- player management
- fixture management

Visual traits:

- quiet
- dense
- high contrast
- low motion
- clear action states
- compact controls

Primary surfaces:

- white or near-white in light mode
- zinc/charcoal surfaces in dark mode
- strong borders
- minimal shadows

### 3.2 Broadcast Mode

Used for:

- live match centre
- match hero
- score overlays
- player spotlight
- live ticker
- full-time result presentation

Visual traits:

- cinematic
- dark-first
- team-color accents
- layered surfaces
- high-contrast score numbers
- controlled motion

Primary surfaces:

- graphite
- pitch green
- broadcast black
- white typography
- red live accents
- gold achievement accents

### 3.3 Media Mode

Used for:

- player cards
- match result graphics
- top scorer graphics
- league tables
- awards
- social carousels

Visual traits:

- poster-like
- clean
- phone-readable
- branded
- template-driven
- export-friendly

Primary surfaces:

- team color panels
- white text over dark image overlays
- gold ranking accents
- clear sponsor slots

---

## 4. Foundation Tokens

These tokens should be created in Figma as local variables.

### 4.1 Color Primitives

Current app colors:

| Token | Hex | Use |
|---|---:|---|
| `brand.blue` | `#1E3A5F` | institutional trust, navigation, admin emphasis |
| `brand.red` | `#C0392B` | live states, primary actions, urgent moments |
| `brand.gold` | `#F39C12` | awards, highlights, premium recognition |

Expanded LeagueOS palette:

| Token | Hex | Use |
|---|---:|---|
| `ink.950` | `#09090B` | broadcast background |
| `ink.900` | `#18181B` | dark surfaces |
| `ink.800` | `#27272A` | elevated dark surfaces |
| `ink.700` | `#3F3F46` | borders, secondary dark UI |
| `paper.50` | `#FAFAFA` | app background |
| `paper.100` | `#F4F4F5` | subtle section background |
| `paper.200` | `#E4E4E7` | borders |
| `live.red` | `#EF4444` | live dot, goals, alerts |
| `pitch.green` | `#15803D` | field/court context |
| `court.blue` | `#2563EB` | basketball/court accent |
| `set.purple` | `#7C3AED` | volleyball set accent |
| `success.green` | `#16A34A` | confirmation |
| `warning.amber` | `#F59E0B` | caution |
| `danger.red` | `#DC2626` | destructive actions |

Do not let the product become a one-color red app. Red is for live energy and primary moments, not every surface.

### 4.2 Semantic Colors

| Token | Light | Dark | Use |
|---|---:|---:|---|
| `surface.base` | `paper.50` | `ink.950` | page background |
| `surface.card` | `#FFFFFF` | `ink.900` | cards and panels |
| `surface.raised` | `paper.100` | `ink.800` | elevated controls |
| `text.primary` | `ink.950` | `#FFFFFF` | main text |
| `text.secondary` | `#52525B` | `#A1A1AA` | secondary text |
| `border.subtle` | `paper.200` | `ink.700` | borders |
| `action.primary` | `brand.red` | `live.red` | primary actions |
| `state.live` | `live.red` | `live.red` | live match state |
| `state.award` | `brand.gold` | `brand.gold` | awards and top performers |

### 4.3 Sport Colors

| Sport | Primary | Secondary | Use |
|---|---:|---:|---|
| Football | `#15803D` | `#22C55E` | pitch, goals, formations |
| Basketball | `#EA580C` | `#2563EB` | court, scoring, periods |
| Volleyball | `#7C3AED` | `#06B6D4` | sets, rallies, rotations |

Sport color should identify context, but team colors should dominate match-specific screens.

### 4.4 Typography

Primary font:

```text
Inter
```

Fallback:

```text
system-ui, sans-serif
```

Type scale:

| Token | Size | Line | Weight | Use |
|---|---:|---:|---:|---|
| `display.2xl` | 64 | 72 | 800 | broadcast score numbers |
| `display.xl` | 48 | 56 | 800 | match hero score |
| `display.lg` | 36 | 44 | 800 | page hero headings |
| `heading.lg` | 28 | 36 | 700 | screen titles |
| `heading.md` | 22 | 30 | 700 | panel headings |
| `heading.sm` | 18 | 26 | 700 | card titles |
| `body.lg` | 18 | 28 | 500 | important descriptions |
| `body.md` | 16 | 24 | 400 | default body |
| `body.sm` | 14 | 20 | 400 | metadata |
| `caption` | 12 | 16 | 600 | badges, labels |
| `micro` | 11 | 14 | 700 | broadcast chips |

Rules:

- Score numbers can be huge.
- Admin table text should stay compact.
- Button text must never overflow.
- Avoid negative letter spacing.

### 4.5 Spacing

Use an 8px grid.

| Token | Value |
|---|---:|
| `space.1` | 4 |
| `space.2` | 8 |
| `space.3` | 12 |
| `space.4` | 16 |
| `space.5` | 20 |
| `space.6` | 24 |
| `space.8` | 32 |
| `space.10` | 40 |
| `space.12` | 48 |
| `space.16` | 64 |

### 4.6 Radius

Cards should generally stay at 8px or less unless they are match media graphics or existing app components.

| Token | Value | Use |
|---|---:|---|
| `radius.xs` | 4 | badges, tiny chips |
| `radius.sm` | 6 | controls |
| `radius.md` | 8 | cards, panels |
| `radius.lg` | 12 | modals, media cards |
| `radius.full` | 999 | pills, avatars |

### 4.7 Elevation

Operational UI should use borders more than shadows.

| Token | Use |
|---|---|
| `elevation.none` | admin tables, scorers |
| `elevation.1` | hover cards |
| `elevation.2` | popovers |
| `elevation.broadcast` | overlays and big moments |

---

## 5. Core Components

Build these first in Figma.

### 5.1 Buttons

Variants:

- Primary
- Secondary
- Ghost
- Danger
- Success
- Broadcast
- Icon only

Sizes:

- Small: 32px height
- Medium: 40px height
- Large: 48px height
- Matchday: 56px height

States:

- default
- hover
- pressed
- focused
- disabled
- loading

Use lucide-style icons for actions:

- save
- edit
- undo
- play
- pause
- stop
- timer
- search
- filter
- upload
- share
- download
- fullscreen

### 5.2 Badges

Variants:

- Live
- Scheduled
- Finished
- Halftime
- Set Break
- Official
- Syncing
- Offline
- Draft
- Verified

### 5.3 Inputs

Components:

- text input
- search input
- select/menu
- date/time input
- segmented control
- checkbox
- switch
- slider/stepper for numeric settings

### 5.4 Cards

Components:

- Match card
- Live match card
- Team card
- Player card
- Stat card
- Fixture card
- Event card
- Media template card

### 5.5 Tables

Components:

- standings table
- player stats table
- fixture table
- admin data table

Table rules:

- freeze identity columns visually through strong left alignment
- numbers right-aligned
- use compact row height for admin
- use larger row height for public standings

### 5.6 Navigation

Components:

- desktop top nav
- mobile bottom nav
- sport switcher
- admin side nav
- breadcrumb
- tab bar

### 5.7 Match Components

Components:

- score bug
- match clock
- period/set indicator
- team identity row
- event timeline item
- goal overlay
- substitution overlay
- card overlay
- momentum graph shell
- lineup/formation pitch shell
- stat comparison row

### 5.8 Scorer Components

Components:

- event action tile
- team event column
- clock control cluster
- sync status banner
- undo last event bar
- player picker sheet
- assist picker sheet
- confirmation sheet
- recent event row

### 5.9 Media Components

Components:

- player card template
- match result template
- top scorer template
- league table template
- player of the match template
- fixture announcement template
- story square
- story vertical
- feed post square

---

## 6. First Prototype Screens

Design these screens in this order.

### 6.1 Mobile Match Centre

Frame:

```text
390 x 844
```

Purpose:

This is the main fan experience.

Include:

- live badge
- sport and competition
- team names, crests, colors
- large score
- clock/period
- event timeline
- stat comparison
- player spotlight
- tabs for Summary, Timeline, Lineups, Stats
- share button

Prototype interactions:

- tap event to open event details
- tap player spotlight to open player profile
- tap share to open media share sheet

### 6.2 Desktop Broadcast Match Centre

Frame:

```text
1440 x 1024
```

Purpose:

This is the rich matchday view for laptops, projectors, and livestream support.

Include:

- broadcast scoreboard hero
- left timeline
- center match visualization
- right player spotlight and stats
- bottom ticker
- goal overlay state

Prototype interactions:

- goal event triggers overlay frame
- switch tabs between Timeline, Lineups, Stats, Media

### 6.3 Mobile Scorer Console

Frame:

```text
390 x 844
```

Purpose:

This is the official match input screen.

Include:

- match status banner
- home/away score
- timer controls
- event action tiles
- recent event log
- undo last event
- sync status
- offline warning state

Prototype interactions:

- tap Goal
- select player
- select assist or skip
- confirm event
- return to updated console

### 6.4 Admin Match Setup

Frame:

```text
1440 x 1024
```

Purpose:

This shows LeagueOS as a serious operations platform.

Include:

- admin side nav
- match list
- filters
- create match flow
- status badges
- assigned scorer
- venue/date/time

Prototype interactions:

- create match modal
- assign scorer
- publish fixture

### 6.5 Athlete Profile

Frames:

```text
390 x 844
1440 x 1024
```

Purpose:

This sells the athlete recognition promise.

Include:

- player hero
- team identity
- position and jersey
- season stats
- recent matches
- achievements
- shareable player card CTA

### 6.6 Media Centre

Frame:

```text
1440 x 1024
```

Purpose:

This introduces MediaOS.

Include:

- match selector
- generated assets grid
- captions panel
- export actions
- template categories
- review/edit state

---

## 7. Prototype Flow Map

Create this clickable prototype path:

```text
Home Dashboard
-> Live Match Card
-> Mobile Match Centre
-> Goal Event Detail
-> Player Profile
-> Player Card Preview
-> Share Sheet
```

Create this official workflow:

```text
Scorer Console
-> Tap Goal
-> Player Picker
-> Assist Picker
-> Confirm Event
-> Updated Console
-> Public Match Centre Goal Overlay
```

Create this admin workflow:

```text
Admin Dashboard
-> Create Match
-> Assign Teams
-> Assign Scorer
-> Publish Fixture
-> Match Appears On Dashboard
```

Create this media workflow:

```text
Finished Match
-> Media Centre
-> Generate Match Report
-> Choose Player Card
-> Export Square Post
```

---

## 8. Screen-Level Direction

### 8.1 Home Dashboard

Goal:

Show what is live, what is next, and what matters.

Sections:

- live ticker
- sport filter
- live matches
- upcoming fixtures
- recent results
- standings snapshot
- leaders snapshot

Tone:

Public, energetic, fast to scan.

### 8.2 Match Centre

Goal:

Make one match feel important.

Hierarchy:

1. match status
2. score
3. clock/period
4. team identity
5. timeline and stats
6. share/media actions

### 8.3 Scorer Console

Goal:

Record the match quickly and safely.

Hierarchy:

1. score and clock
2. match status
3. event actions
4. recent events
5. undo/correction
6. sync state

### 8.4 Athlete Profile

Goal:

Make the athlete feel seen.

Hierarchy:

1. athlete identity
2. team and role
3. season stats
4. recent performance
5. achievements
6. shareable media

### 8.5 Media Centre

Goal:

Convert match data into publishable content.

Hierarchy:

1. selected match
2. recommended assets
3. editable copy
4. visual templates
5. export/share actions

---

## 9. Motion Language

Name:

```text
League Motion
```

Motion should be meaningful, not decorative.

### 9.1 Motion Types

Live pulse:

- used for live badges and active clocks
- slow and controlled

Score flip:

- used when score changes
- quick vertical or numeric transition

Event reveal:

- used when timeline receives a new event
- slide up with slight fade

Goal flash:

- used for major scoring moments
- team color sweep, then settle

Panel transition:

- used for sheets and pickers
- bottom-up on mobile
- side panel on desktop

### 9.2 Timing

| Motion | Duration |
|---|---:|
| Button press | 100ms |
| Sheet open | 220ms |
| Timeline reveal | 260ms |
| Score flip | 320ms |
| Goal overlay | 900ms to 1400ms |

Respect reduced motion settings.

---

## 10. Figma Component Naming

Use this naming convention:

```text
Mode / Component / Variant / State
```

Examples:

```text
Core / Button / Primary / Default
Core / Button / Primary / Disabled
MatchOS / Event Tile / Goal / Default
BroadcastOS / Score Bug / Football / Live
MediaOS / Player Card / Square / Default
Admin / Table Row / Match / Scheduled
```

Use Figma variants for:

- state
- size
- sport
- theme
- density

---

## 11. Design QA Checklist

Before a screen is considered usable:

- text fits inside every button and card
- live status is visible without relying only on color
- mobile tap targets are at least 44px high
- scorer actions are reachable with one thumb
- important numbers are readable outdoors
- dark mode has enough contrast
- table columns are scannable
- empty states exist
- loading states exist
- error states exist
- offline/sync state exists for scorer flows
- sport context is clear
- team identity is clear
- share/export action is clear where relevant

---

## 12. First Design Tasks

Complete these in Figma first:

1. Create color variables.
2. Create typography styles.
3. Create spacing variables.
4. Create button components.
5. Create badge components.
6. Create match card component.
7. Create scorer event tile component.
8. Create mobile match centre frame.
9. Create mobile scorer console flow.
10. Create player card media template.

This order gives LeagueOS a usable system before the first polished screen.

---

## 13. Implementation Bridge

Once the Figma direction is approved, reflect the stable tokens in code:

- `tailwind.config.ts`
- `src/app/globals.css`
- shared UI components in `src/components/ui`
- match components in `src/components/matches`
- scorer components in `src/components/scorer`

Do not port every visual experiment into code.

Only port:

- stable tokens
- approved component variants
- selected prototype screen patterns
- matchday flows that have been tested

---

## 14. Open Design Questions

- Should LeagueOS branding fully replace Acity Sports Center in the UI now, or only in docs/prototypes first?
- Should the first prototype use real Academic City teams and players, or fictional demo data?
- Should broadcast mode be dark-only?
- What is the first media template to polish: player card, match result, or top scorer?
- Should the scorer console visually match the public app, or should it be more utilitarian?
- Should school branding override LeagueOS branding in future multi-school deployments?

---

## 15. Design North Star

LeagueOS should make a university match feel like it matters.

The system should help one scorer record the match, one fan follow the story, one athlete feel recognized, one media person publish quickly, and one university look more professional.

If a design does not help one of those people, simplify it.
