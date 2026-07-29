# LeagueOS Bible

> Version 0.1
> Date: 2026-07-02
> Status: Living foundation document

LeagueOS is the operating system for university sports.

It began as the Acity Sports Center app: a live sports platform for Academic City University leagues, with match scoring, fixtures, standings, team profiles, player profiles, search, live match views, and admin tools.

The long-term vision is bigger: LeagueOS should become the infrastructure, media engine, community system, and data layer that makes university sport feel professional, visible, and worth remembering.

This document is the source of truth for what LeagueOS is becoming.

---

## 1. Core Thesis

LeagueOS is not just software for recording scores.

LeagueOS exists to give university athletes, teams, leagues, schools, fans, media teams, and sponsors a professional sports experience.

The product should create recognition.

When a student scores, wins, assists, defends, captains, commentates, photographs, or organizes, LeagueOS should turn that effort into something visible:

- a live score update
- a professional match page
- a player card
- a stat line
- a match report
- a ranking
- a highlight
- a shareable graphic
- a career page
- a story people can point to later

The most important idea:

> The product should create the marketing.

If LeagueOS captures moments well enough, athletes will share them, schools will repost them, fans will follow them, sponsors will notice them, and other universities will want the same system.

---

## 2. Product Identity

### Current Name

Acity Sports Center

### Strategic Name

LeagueOS

### Positioning

LeagueOS is the ESPN + Hudl + Transfermarkt + Canva + Notion + FIFA Connect for university sports.

Not by copying those products directly, but by learning from what each one does well:

- ESPN: broadcast presentation, storytelling, live match energy
- Hudl: athlete development, video, performance analysis
- Transfermarkt: rich player histories and career records
- Canva: easy branded content creation
- Notion: organized operations and documentation
- FIFA Connect: structured sports identity, registration, and competition records

### Target Feeling

LeagueOS should make campus sport feel official.

It should feel:

- credible
- fast
- cinematic
- organized
- alive
- shareable
- built for real matchdays

The app should not feel like a school project. It should feel like the first version of a real sports company.

---

## 3. Who LeagueOS Serves

LeagueOS has four primary audiences.

### 3.1 Universities and Leagues

They buy, approve, or officially adopt the product.

They care about:

- match organization
- scheduling
- registrations
- standings
- records
- professional presentation
- reduced manual work
- credible reporting
- media visibility

### 3.2 Athletes

They may not pay, but they drive the emotional value and the organic marketing.

They care about:

- player profiles
- stats
- rankings
- awards
- photos
- highlights
- player cards
- career pages
- recognition from friends, family, coaches, and schools

### 3.3 Fans and Students

They make the platform feel alive.

They care about:

- live scores
- fixtures
- standings
- rivalries
- player stories
- team pages
- notifications
- shareable moments

### 3.4 Sponsors and Partners

They matter later, once LeagueOS has attention.

They care about:

- exposure
- audience size
- engagement
- brand placement
- analytics
- school and student access

---

## 4. Product Pillars

### 4.1 Competition Management

This is the operational core.

It includes:

- sports
- seasons
- teams
- players
- fixtures
- results
- standings
- registrations
- officials
- venues
- admin controls

The current app already has strong foundations here.

### 4.2 Live Match Operations

This is the matchday engine.

It includes:

- scorer consoles
- match timers
- goals and scoring events
- substitutions
- disciplinary events
- basketball periods
- volleyball sets
- undo/correction flows
- realtime synchronization
- offline-first scoring in the future

The scorer interface must be fast before it is beautiful.

### 4.3 Broadcast Experience

This is where LeagueOS separates itself from normal school sports apps.

It includes:

- cinematic match pages
- animated scoreboards
- live event feeds
- broadcast overlays
- player spotlight cards
- match momentum
- live stat bars
- formations
- commentary feeds
- fullscreen big-moment animations

The match page should feel like a live TV broadcast that happens to be interactive.

### 4.4 Athlete Intelligence

This is the long-term athlete record system.

It includes:

- player profiles
- career pages
- season stats
- match stats
- awards
- ratings
- heat maps
- performance trends
- player comparisons
- history across seasons and schools

The dream is that a player can graduate and still have a meaningful sports record to look back on.

### 4.5 Media and Storytelling

This turns raw sports data into public-facing content.

It includes:

- match reports
- player cards
- team graphics
- league table graphics
- top scorer graphics
- TikTok scripts
- podcast notes
- YouTube descriptions
- press releases
- interview questions
- studio mode for presenters

Media is not an optional extra. It is one of LeagueOS' strongest growth loops.

### 4.6 Artificial Intelligence

AI should assist the people running the league, not replace them.

It can generate:

- match summaries
- commentary recaps
- social captions
- player insights
- team trends
- sponsor reports
- interview questions
- scouting notes
- broadcast talking points

AI output must always be reviewable and editable before public use.

### 4.7 Growth and Community

LeagueOS is also an organization.

It needs systems for:

- university partnerships
- campus ambassadors
- media teams
- sponsors
- volunteers
- community events
- awards
- expansion playbooks
- documentation
- internal operations

Communities outlast products. LeagueOS should build both.

---

## 5. The LeagueOS Ecosystem

LeagueOS can eventually be organized into multiple "OS" modules.

### Core Product Modules

- CompetitionOS: fixtures, registrations, standings, seasons, officials
- MatchOS: scoring, timers, events, realtime sync, corrections
- BroadcastOS: scoreboards, overlays, match centre, live presentation
- AthleteOS: profiles, stats, ratings, awards, career history
- MediaOS: graphics, reports, scripts, press kits, studio workflows
- AnalyticsOS: dashboards, trends, performance data, sponsor reporting
- AIOS: summaries, insights, predictions, captions, coach notes

### Organization Modules

- GrowthOS: marketing, content systems, expansion, campaigns
- PartnershipOS: CRM for universities, leagues, sponsors, contacts
- OrganizationOS: team roles, onboarding, tasks, meeting notes, decisions
- CommunityOS: ambassadors, volunteers, alumni, fans, developers, media teams
- Campus AmbassadorOS: campus leads, reporters, photographers, statisticians

These modules do not all need to be software on day one. Some can begin as documents, spreadsheets, Notion pages, or simple admin pages.

---

## 6. Current Repo Reality

This Bible must stay grounded in the actual codebase.

Current project folder:

```text
C:\Users\User\Documents\acity-sports-app
```

Current stack:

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
- PWA files in `public`

Important existing areas:

- `src/app/page.tsx`: homepage/dashboard
- `src/app/match/[id]/page.tsx`: public match view
- `src/app/scorer/[id]/page.tsx`: scorer route
- `src/components/scorer/ScorerConsole.tsx`: scoring interface
- `src/components/matches/LiveMatchView.tsx`: live public match UI
- `src/components/matches/MatchCard.tsx`: reusable match card
- `src/app/admin/*`: admin tools
- `src/app/team/[slug]/page.tsx`: team profiles
- `src/app/player/[id]/page.tsx`: player profiles
- `src/app/search/page.tsx`: global search
- `src/lib/stats/*`: sport stat helpers
- `src/lib/ratings/*`: sport rating helpers
- `src/lib/utils/*`: match, standings, period score helpers
- `src/lib/supabase/*`: Supabase clients and types
- `public/manifest.json`: PWA manifest
- `public/offline.html`: offline page
- `public/sw.js`: current custom service worker
- `src/components/pwa/ServiceWorkerRegister.tsx`: service worker registration

Existing docs:

- `ARCHITECTURE.md`
- `SESSION-BRIEF.md`
- `claude.brief.md`
- `CODEX-SESSION-BRIEF.md`
- `DEPLOY.md`

The Bible does not replace those docs yet. It sits above them and explains the long-term direction.

---

## 7. Development Principles

### 7.1 Build With the Real Matchday in Mind

Match officials may be outside, rushed, under pressure, on mobile data, and holding a phone in one hand.

Scorer tools must prioritize:

- speed
- clarity
- large tap targets
- undo and correction
- low cognitive load
- offline tolerance
- resilience to bad network conditions

### 7.2 Separate Logic From Presentation

Sports logic should not be trapped inside UI components.

Preferred direction:

- UI components render and collect input.
- sport config defines valid events and scoring behavior.
- service/API logic validates and writes events.
- stats helpers compute derived data.
- realtime hooks synchronize UI.

### 7.3 Design for Multi-Sport From the Start

Football, basketball, and volleyball already exist.

Future sports may include:

- tennis
- badminton
- table tennis
- athletics

Avoid hardcoding football assumptions into shared match systems.

### 7.4 Preserve the Existing Working App

LeagueOS is already functional.

Do not rebuild everything for aesthetics. Improve in layers:

1. stabilize
2. modularize
3. upgrade UX
4. add broadcast features
5. add AI/media systems

### 7.5 Documentation Before Major Expansion

Before large new features, create or update:

- requirements
- data model notes
- UX flow
- failure cases
- test plan
- rollout plan

The Bible should guide Claude, Codex, and future contributors.

### 7.6 Every Feature Should Create a Record

If something happens in a league, LeagueOS should know how to preserve it.

Examples:

- match result
- goal
- assist
- card
- set score
- player award
- team ranking
- article/report
- photo/video reference
- sponsor campaign
- official decision

Records create history. History creates value.

---

## 8. Design Language

LeagueOS should combine three visual modes.

### 8.1 Operational Mode

Used by admins and scorers.

Traits:

- dense
- clear
- calm
- reliable
- fast
- low decoration
- strong contrast
- obvious actions

Examples:

- scorer console
- admin dashboard
- match editing
- fixture creation

### 8.2 Broadcast Mode

Used for match pages, live screens, media panels, and public experiences.

Traits:

- cinematic
- animated
- high contrast
- team colors
- layered overlays
- stat bars
- score bugs
- live labels
- big moment transitions

Examples:

- ESPN-style match centre
- Champions League-style overlay
- player spotlight
- goal animation
- live ticker

### 8.3 Media Mode

Used for generated graphics and content packages.

Traits:

- shareable
- branded
- clean
- readable on phones
- image/video friendly
- reusable templates

Examples:

- player cards
- match result graphics
- top scorers
- league tables
- player of the match

---

## 9. Match Page Vision

The match page should become the core public product.

Long-term match page sections:

- live hero scoreboard
- team identity and colors
- current period/timer
- score animations
- event timeline
- commentary feed
- live stat bar
- momentum graph
- player spotlight
- formation/lineup view
- match facts
- player ratings
- media package after full time

Important interaction:

When a major event happens, the page should react.

Goal example:

1. event is inserted
2. realtime update arrives
3. scoreboard flips
4. team color flashes
5. goal overlay appears
6. scorer and assist appear
7. timeline receives the event
8. player stats update
9. shareable graphic becomes available later

---

## 10. Scorer Console Vision

The scorer console is mission-critical.

It should eventually support:

- event categories
- two-team quick input
- player picker
- assist picker
- undo last event
- edit recent event
- clock controls
- period/set controls
- offline queue
- sync status
- match status transitions
- official notes

Football event groups:

- Goals: goal, own goal, penalty goal, penalty miss
- Discipline: yellow card, red card
- Match Events: kickoff, halftime, full time, substitution, injury
- Flow: event -> player -> optional assist -> confirm

Basketball event groups:

- Scoring: 2PT, 3PT, free throw made/missed
- Possession: rebound, assist, steal, turnover
- Discipline: foul, technical
- Game Flow: timeout, quarter start/end

Volleyball event groups:

- Scoring: point, ace, kill, block
- Errors: service error, net fault, attack error
- Flow: rotation, timeout, challenge, set start, set end, match end

---

## 11. Offline-First Direction

Offline scoring is a major future differentiator.

Target behavior:

- scorer can log events with weak/no internet
- events are stored locally
- sync queue shows pending events
- events upload when connection returns
- conflicts are detected
- admins can resolve conflicts
- public match page recovers gracefully

Potential local storage options:

- IndexedDB
- local queue with durable event IDs
- sync metadata per match

Rules:

- never silently lose scorer input
- show sync status clearly
- make retries automatic
- make conflicts visible to admins

---

## 12. MediaOS

MediaOS turns match data into content.

After a match, LeagueOS should eventually generate a media package:

- match report
- Instagram carousel
- TikTok script
- X/Twitter caption
- LinkedIn post
- YouTube description
- podcast outline
- press release
- player cards
- team graphics
- league table graphic
- top scorer graphic
- talking points for presenters

Studio mode should give presenters one screen with:

- match summary
- key stats
- top players
- table changes
- quotes/questions
- upcoming fixtures
- generated graphics

---

## 13. GrowthOS

GrowthOS is the system for making LeagueOS spread.

Core flywheel:

```text
Student performs
-> Official records event
-> LeagueOS creates content
-> Student shares it
-> Friends engage
-> School reposts
-> Other schools notice
-> More leagues join
-> More matches happen
-> More content is created
-> Repeat
```

Channels:

- TikTok: build-in-public, behind the scenes, quick sports moments
- Instagram: player cards, graphics, standings, awards
- YouTube: stories, recaps, documentaries, build journey
- LinkedIn: university partnerships, case studies, product milestones
- WhatsApp: direct sharing in campus communities

Content principle:

Do not only post software updates. Post stories.

Examples:

- "How we replaced paper score sheets"
- "Building the ESPN of university sports"
- "Player of the week at Academic City"
- "How AI summarized a campus football match"
- "Behind the scenes of LeagueOS Matchday"

---

## 14. PartnershipOS

PartnershipOS manages schools, leagues, and sponsors.

A university/league record should eventually track:

- name
- status: prospect, active, paused, customer, partner
- sports supported
- primary contact
- sports director contact
- media contact
- IT contact
- champion/internal advocate
- meeting history
- proposal status
- deployment status
- feedback
- feature requests
- support tickets
- renewal date
- contract notes

This can start as a spreadsheet or Notion database before becoming software.

---

## 15. OrganizationOS

LeagueOS needs people before it needs every advanced feature.

Early roles to identify:

- photographer
- videographer
- commentator
- presenter
- social media manager
- graphic designer
- sports writer
- referee/match official
- statistician
- campus lead
- developer
- product/documentation helper

Track:

- role
- name
- skill
- trust level
- availability
- current status
- next action

The first team should not be only programmers. Media and operations create momentum.

---

## 16. Roadmap

### Foundation Already Present

- Next.js/Supabase app
- sports, seasons, teams, players, matches, events
- admin CRUD
- football/basketball/volleyball support
- scorer console
- live match view
- standings
- fixtures
- team profiles
- player profiles
- search
- following
- in-app realtime notifications
- WhatsApp sharing
- dark mode
- PWA files started

### Immediate Stabilization

- build the trusted collaborator list
- begin documenting the journey before launch
- create a launch content calendar
- create first MediaOS template list
- start partnership and campus ambassador trackers
- harden admin/scorer auth before production
- run required Supabase SQL setup files
- confirm football and volleyball league setup
- fix missing basketball player positions/jersey numbers
- build and smoke-test before deploy

### Phase 2: Professional Match Operations

- keep scorer console stable and matchday-tested
- document scorer workflows for officials
- collect feedback after real scoring sessions
- add correction/edit improvements when real use shows the need
- prepare offline queue architecture

### Phase 3: Broadcast Match Centre

- redesign public match page
- animated scoreboard
- live event timeline
- player spotlight
- stat overlays
- momentum section
- post-match summary

### Phase 4: Media Centre

- generated player cards
- result graphics
- top scorers
- league table graphics
- match report templates
- studio mode

### Phase 5: Multi-School LeagueOS

- tenant/school model
- school branding
- school admins
- cross-school competitions
- deployment checklist
- partner onboarding

### Phase 6: AI and Computer Vision

- AI match reports
- AI social captions
- AI commentary summaries
- AI player insights
- player tracking research
- ball tracking research
- heat maps
- automatic highlights
- tactical analysis

---

## 17. Rules for Coding Agents

Any coding agent working on this repo should follow these rules.

1. Read this Bible, `ARCHITECTURE.md`, and the latest session brief before major changes.
2. Preserve working match scoring behavior.
3. Keep scorer flows fast and mobile-first.
4. Do not hardcode one sport into shared components unless the component is explicitly sport-specific.
5. Prefer small, reviewable changes.
6. Keep UI, sports logic, database writes, and realtime behavior separated.
7. Add or update docs when changing architecture.
8. Run `npm run build` after meaningful code changes.
9. Do not touch `.env.local`.
10. Do not remove existing user data assumptions without a migration plan.

---

## 18. Open Questions

- When should the product name visibly change from Acity Sports Center to LeagueOS?
- Should LeagueOS first focus only on Academic City or prepare multi-school data models now?
- What is the first "broadcast match centre" milestone that is valuable but not too large?
- What media templates should be created first: player card, match result, top scorer, or league table?
- Who are the first trusted friends/team members for media and operations?
- Which leagues/universities should be approached first after Acity?

---

## 19. Immediate Next Actions

1. Build the trusted collaborator list.
2. Begin documenting the LeagueOS journey before launch.
3. Create a launch content calendar.
4. Create a v1 match centre redesign brief.
5. Start a simple people/roles tracker for OrganizationOS.
6. Start a simple university/league tracker for PartnershipOS.
7. Create first MediaOS template list.
8. Keep this Bible updated after every major direction change.

Active docs for these actions:

- `docs/organization/TRUSTED_COLLABORATORS.md`
- `docs/organization/PARTNERSHIP_TRACKER.md`
- `docs/growth/PRE_LAUNCH_JOURNEY.md`
- `docs/growth/LAUNCH_NOTES_LOG.md`
- `docs/growth/MEDIAOS_TEMPLATE_BRIEF.md`

---

## 20. Founder Note

LeagueOS should be built patiently.

The goal is not to look finished quickly. The goal is to become more real every month.

Software is one piece.

The institution around it needs:

- principles
- documentation
- culture
- people
- operations
- media
- partnerships
- trust

The best version of LeagueOS is not just the app people use on matchday.

It is the system that makes university sports feel organized, visible, and worth caring about.
