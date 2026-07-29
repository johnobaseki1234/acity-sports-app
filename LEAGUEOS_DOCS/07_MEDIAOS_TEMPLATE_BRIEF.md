# MediaOS Template Brief

> Version 0.1
> Date: 2026-07-03
> Status: First template definition

MediaOS turns match and player data into content people want to share.

The first templates should be simple, repeatable, and useful before they become visually perfect. The goal is to make every matchday produce media.

---

## 1. MediaOS Principle

The product should create the marketing.

When a match is scored in LeagueOS, the system should eventually help create:

- a result graphic
- a player card
- a top performer graphic
- a league table update
- a match report
- captions for social media

Start with static templates. Automate later.

---

## 2. Template Priorities

Build these first.

| Priority | Template | Why It Matters | First Format |
|---:|---|---|---|
| 1 | Match Result | Every match needs a public artifact | Instagram square |
| 2 | Player Card | Athletes will share themselves | Instagram story + square |
| 3 | Player of the Match | Recognition drives engagement | Instagram square |
| 4 | Top Scorers/Leaders | Creates rankings and competition | Instagram square/carousel |
| 5 | Fixture Announcement | Helps teams and fans show up | Story + square |
| 6 | League Table Update | Makes standings visible | Carousel |
| 7 | Match Report | Gives the match a written record | Web/article + caption |

---

## 3. Shared Template Rules

Every template should include:

- LeagueOS or Acity Sports identity
- sport
- competition/season
- team names
- date or matchday
- clear primary information
- optional sponsor slot
- share-safe layout

Avoid:

- tiny text
- too many stats
- unclear team identity
- designs that only work with perfect photos
- overusing one color

---

## 4. Template 1: Match Result

Purpose:

Make the final score easy to share after every match.

Formats:

- 1080 x 1080 square
- 1080 x 1920 story

Required data:

- home team
- away team
- home score
- away score
- sport
- competition
- match date
- status: Full Time

Optional data:

- scorers
- venue
- player of the match
- sponsor

Layout:

- top: competition + Full Time badge
- middle: team names/crests + score
- lower: key scorers or top performers
- bottom: LeagueOS mark + optional sponsor

Caption starter:

```text
Full Time.

[Home Team] [Score] - [Score] [Away Team]

[Short match note]

Powered by LeagueOS.
```

---

## 5. Template 2: Player Card

Purpose:

Make athletes feel recognized and give them something worth sharing.

Formats:

- 1080 x 1920 story
- 1080 x 1080 square

Required data:

- player name
- team
- sport
- position
- jersey number
- player photo or placeholder

Optional data:

- goals/points/assists
- appearances
- rating
- awards
- season

Layout:

- hero player image or silhouette
- player name as the main text
- team color band
- stat strip
- LeagueOS mark

Variants:

- Football player card
- Basketball player card
- Volleyball player card
- New signing/roster reveal
- Player spotlight

Caption starter:

```text
Player Spotlight: [Player Name]

[Position] for [Team].

Follow fixtures, stats, and match updates on LeagueOS.
```

---

## 6. Template 3: Player of the Match

Purpose:

Create a weekly recognition loop.

Formats:

- 1080 x 1080 square
- 1080 x 1920 story

Required data:

- player name
- team
- match
- award title
- player photo or placeholder

Optional data:

- goals/points/key stats
- quote
- sponsor

Layout:

- large award title
- player hero
- match score reference
- key stat chips
- gold accent

Caption starter:

```text
Player of the Match: [Player Name]

[Key contribution].

[Team] vs [Opponent]
```

---

## 7. Template 4: Top Scorers/Leaders

Purpose:

Make rankings visible and competitive.

Formats:

- 1080 x 1080 square
- carousel for top 5 or top 10

Required data:

- competition
- sport
- ranking title
- player names
- teams
- stat values

Sport variants:

- Football: goals, assists
- Basketball: points, rebounds, assists, steals
- Volleyball: points, aces, blocks, kills

Layout:

- title and competition
- ranked list
- top player spotlight
- team markers
- LeagueOS mark

Caption starter:

```text
Current leaders.

[Competition] [Stat Name] rankings after the latest matches.

Who is finishing top?
```

---

## 8. Template 5: Fixture Announcement

Purpose:

Help teams promote upcoming matches.

Formats:

- 1080 x 1920 story
- 1080 x 1080 square

Required data:

- home team
- away team
- sport
- date/time
- venue
- competition

Optional data:

- matchday
- previous form
- rivalry label
- sponsor

Layout:

- top: "Next Match" or "Matchday"
- middle: team names/crests
- lower: date, time, venue
- bottom: LeagueOS mark

Caption starter:

```text
Next Match.

[Home Team] vs [Away Team]
[Date] at [Venue]

Follow the match on LeagueOS.
```

---

## 9. Template 6: League Table Update

Purpose:

Make standings easy to understand and share.

Formats:

- carousel
- square summary

Required data:

- competition
- sport
- table rows
- played
- points
- goal/point difference

Optional data:

- movement arrows
- last five form
- title race/relegation/playoff zone

Layout:

- top: competition + date
- table with strong alignment
- highlight top 3 or selected team
- bottom: LeagueOS mark

Caption starter:

```text
Table update.

Here is how things stand after the latest round of matches.
```

---

## 10. Template 7: Match Report

Purpose:

Turn a match into a written record.

Formats:

- web article
- Instagram caption
- LinkedIn post
- WhatsApp summary

Required data:

- match title
- final score
- date
- venue
- sport
- key events

Optional data:

- scorers
- top performers
- coach/player quotes
- standings impact
- next fixtures

Structure:

```text
Headline
One-sentence summary
Key moments
Top performers
What it means
Next match
```

Short caption starter:

```text
[Team] claimed a [score] win over [Opponent] in [competition].

Key moments:
- [Moment 1]
- [Moment 2]
- [Moment 3]

Follow more match coverage on LeagueOS.
```

---

## 11. Template Data Map

Current app data that can support templates:

| Template | Existing Source |
|---|---|
| Match Result | `matches`, `teams`, `match_events` |
| Player Card | `players`, `teams`, player profile stats |
| Player of the Match | current MVP/stat logic or manual selection |
| Top Scorers/Leaders | `src/app/leaders/page.tsx`, stats helpers |
| Fixture Announcement | `matches`, `teams`, `seasons` |
| League Table Update | standings utilities/pages |
| Match Report | `match_events`, match score, player/team data |

---

## 12. Figma Frames To Create

Create these first:

```text
MediaOS / Match Result / Square
MediaOS / Player Card / Story
MediaOS / Player of the Match / Square
MediaOS / Top Scorers / Square
MediaOS / Fixture Announcement / Story
MediaOS / League Table / Carousel Slide
```

Use placeholder data first, then replace with real Acity teams and players.

---

## 13. Automation Later

Later, MediaOS can generate templates automatically from match data.

Possible flow:

```text
Match finished
-> LeagueOS collects score/events/stats
-> User chooses media template
-> AI suggests caption/report
-> Admin edits
-> Export image or post copy
```

Do not automate before the templates feel right manually.

---

## 14. Next 7 Days

1. Pick the first 3 templates to design in Figma.
2. Choose placeholder teams/players.
3. Create one square match result graphic.
4. Create one player card.
5. Create one fixture announcement.
6. Test whether athletes would share the player card.
7. Add feedback to `LAUNCH_NOTES_LOG.md`.
