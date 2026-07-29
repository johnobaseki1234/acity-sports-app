# LeagueOS Match Centre Redesign Brief

> Version 0.1
> Date: 2026-07-03
> Status: Product/design brief

The match centre is the core public experience of LeagueOS.

It should make one university match feel official, alive, and worth following.

---

## 1. Goal

Redesign the public match page into a broadcast-style match centre that works for fans, athletes, teams, media people, and school stakeholders.

The page should answer:

- Who is playing?
- What is the score?
- Is the match live?
- What just happened?
- Who is performing?
- What does this result mean?
- What can be shared?

---

## 2. Users

### Fan

Wants fast score, timeline, and context.

### Athlete

Wants recognition, stats, and shareable moments.

### Team/Captain

Wants the team represented professionally.

### Media Person

Wants enough information to create a recap or graphic.

### Sports Organizer

Wants official match data to look credible.

---

## 3. Core Sections

### 3.1 Broadcast Hero

Includes:

- sport
- competition
- live/finished/scheduled status
- home and away teams
- large score
- team colors/crests
- timer or period/set
- venue/date

Behavior:

- live matches feel active
- final matches feel complete
- scheduled matches show countdown/context

### 3.2 Event Timeline

Includes:

- chronological events
- event icon
- minute/period/set
- player
- team
- assist/secondary player where relevant

Important states:

- goal/scoring event
- card/foul
- substitution
- timeout
- period/set start/end
- full time

### 3.3 Stats Snapshot

Sport-aware stats.

Football:

- goals
- assists
- cards
- shots if available later

Basketball:

- points
- 2PT/3PT/free throw events
- fouls
- top scorers

Volleyball:

- sets
- current set score
- aces
- kills
- blocks

### 3.4 Player Spotlight

Highlights:

- top performer
- latest scorer
- player of the match
- key stat leader

Should link to player profile.

### 3.5 Match Context

Includes:

- competition
- matchday
- venue
- previous form
- standings impact later
- next fixture later

### 3.6 Media Actions

Includes:

- share match
- share score
- create result graphic later
- open player card later

---

## 4. Mobile Layout

Frame:

```text
390 x 844
```

Order:

1. sticky top status bar
2. broadcast hero
3. tab bar
4. summary/stat cards
5. timeline
6. player spotlight
7. media/share actions

Tabs:

- Summary
- Timeline
- Lineups
- Stats
- Media

Mobile rules:

- score must be visible without scrolling too far
- live status must be obvious
- event timeline must be easy to scan
- share action should be reachable
- no tiny table text

---

## 5. Desktop Layout

Frame:

```text
1440 x 1024
```

Layout:

- top broadcast header
- left timeline
- center match hero/visual area
- right player spotlight + stats
- bottom live ticker

Desktop should support:

- projector/laptop viewing
- livestream operators
- media people writing recaps
- richer stat density

---

## 6. Big Moment States

### Goal / Major Score

Triggered by scoring event.

Effects:

- score changes
- team color flash
- scorer overlay
- assist line if present
- event added to timeline

### Full Time

Triggered by match finished.

Effects:

- final score emphasis
- top performer prompt
- result graphic CTA
- match report CTA later

### Player of the Match

Manual or computed later.

Effects:

- player spotlight changes
- share card CTA appears

---

## 7. Empty and Error States

Scheduled match:

- show fixture details
- show team info
- show countdown if useful
- no fake stats

No events yet:

- show "Match events will appear here once scoring begins."

No lineups:

- show "Lineups not available yet."

Connection problem:

- show stale data warning
- keep last known score visible

---

## 8. Data Dependencies

Current likely sources:

- `matches`
- `teams`
- `players`
- `match_events`
- `seasons`
- stats helpers
- ratings helpers
- realtime match subscriptions

Do not require unavailable advanced stats for v1.

---

## 9. V1 Acceptance Criteria

The redesigned match centre is successful when:

- score and match status are clear in 3 seconds
- timeline is readable on mobile
- football, basketball, and volleyball all make sense
- player spotlight works with available data
- final score is shareable
- live updates do not break layout
- scheduled/live/finished states all look intentional
- public users do not need instructions

---

## 10. Prototype Tasks

1. Design mobile live football match.
2. Design mobile finished basketball match.
3. Design mobile volleyball set state.
4. Design desktop broadcast live match.
5. Design goal overlay state.
6. Design final score/media CTA state.

---

## 11. Code Implementation Notes Later

When implementing:

- preserve current realtime behavior
- avoid breaking current match page route
- introduce components gradually
- keep sport-specific logic outside the display shell where possible
- test with real match data
- verify mobile first

Do not begin code implementation until prototype direction is reviewed.
