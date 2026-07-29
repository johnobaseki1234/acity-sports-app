# LeagueOS Current Project Status

> Date: 2026-07-03
> Workspace: `C:\Users\User\Documents\acity-sports-app`
> Status: Documentation and pre-launch organization phase

This file gives Claude/Codex the latest working context.

---

## 1. Current Direction

The project is moving from Acity Sports Center toward LeagueOS.

LeagueOS is the operating system for university sports, starting with Academic City/Acity sports.

Current priority is not PWA/next-pwa/football scorer redesign. Those are treated as fixed or no longer the immediate bottleneck.

Current priority:

- trusted collaborator list
- pre-launch journey documentation
- MediaOS templates
- partnership tracking
- campus ambassador planning
- match centre design direction
- operational docs for scorers
- launch readiness

---

## 2. Main Documentation Pack

Use this folder first:

```text
LEAGUEOS_DOCS/
```

Read order:

1. `README.md`
2. `00_LEAGUEOS_BIBLE.md`
3. `12_CURRENT_PROJECT_STATUS.md`
4. relevant task doc

Older nested docs also exist under:

```text
docs/
```

But `LEAGUEOS_DOCS/` is the flat pack intended for quick AI reading.

---

## 3. Known Project Stack

- Next.js 15 App Router
- React 19
- TypeScript
- Tailwind CSS
- Supabase
- Supabase Realtime
- Supabase Storage
- Framer Motion
- lucide-react
- next-themes

---

## 4. Important Existing App Areas

- homepage/dashboard
- sport pages
- admin pages
- team profiles
- player profiles
- global search
- scorer console
- public live match view
- standings
- fixtures
- realtime notifications
- WhatsApp share
- dark mode
- PWA files

Important files:

- `src/components/scorer/ScorerConsole.tsx`
- `src/components/matches/LiveMatchView.tsx`
- `src/components/matches/MatchCard.tsx`
- `src/app/match/[id]/page.tsx`
- `src/app/scorer/[id]/page.tsx`
- `src/app/admin/*`
- `src/app/team/[slug]/page.tsx`
- `src/app/player/[id]/page.tsx`
- `src/app/search/page.tsx`
- `src/lib/stats/*`
- `src/lib/ratings/*`
- `src/lib/utils/*`
- `src/lib/supabase/*`

---

## 5. Documentation Created So Far

In `LEAGUEOS_DOCS/`:

- LeagueOS Bible
- Figma/design system plan
- design tokens
- trusted collaborator tracker
- partnership tracker
- pre-launch journey plan
- launch notes log
- MediaOS template brief
- campus ambassador tracker
- pre-launch content bank
- match centre redesign brief
- scorer operations guide
- current project status
- launch checklist

---

## 6. Decisions To Respect

- PWA/next-pwa/football scorer are not the current priority.
- LeagueOS should be documented as a larger institution, not just an app.
- The product should create shareable media.
- Trusted collaborators matter before a large public team.
- Start documenting the journey before launch.
- Keep documentation practical and usable, not only inspirational.
- Do not break current working app behavior when implementation resumes.

---

## 7. Next Best Documentation Tasks

After this status file:

1. Fill real names into collaborator and ambassador trackers.
2. Fill real contacts into partnership tracker.
3. Capture screenshots and update launch notes.
4. Build actual Figma pages from the design-system brief.
5. Draft first public posts from the content bank.
6. Create a short pilot proposal for Acity/sports office.
7. Create first media graphics in Figma.

---

## 8. Warning For Future Agents

Do not restart the project strategy from the older `ARCHITECTURE.md` alone.

That file is useful for technical foundations, but the latest strategic direction is in `LEAGUEOS_DOCS/`.

Before proposing new work, read:

- `LEAGUEOS_DOCS/00_LEAGUEOS_BIBLE.md`
- `LEAGUEOS_DOCS/12_CURRENT_PROJECT_STATUS.md`
- task-specific docs in `LEAGUEOS_DOCS/`
