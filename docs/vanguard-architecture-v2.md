# Vanguard Architecture V2

> Status: Canonical multi-tenant system blueprint
> Effective: 2026-07-03

This document defines the V2 architecture for scaling Vanguard across multiple universities, sports, leagues, tournaments, teams, players, scorers, ambassadors, media systems, and personalized user feeds.

System stamp: **Engineered for scale. Driven by the Pack.**

---

## 1. Core Cascade

All data must resolve through this hierarchy:

```text
Country -> University -> Sport -> League/Tournament -> Teams -> Players -> Match Events
```

Default query posture:

```text
university_id -> sport_id -> competition_id
```

Users must be able to filter and sort instantly by:

- university
- sport
- active league/tournament

Global aggregation is allowed only when intentional.

---

## 2. Core Schema

Target tables:

- `countries`
- `universities`
- `sports`
- `competitions`
- `competition_universities`
- `teams`
- `competition_teams`
- `players`
- `matches`
- `match_events`
- `profiles`
- `user_roles`
- `user_preferences`
- `media_assets`

Required denormalized filter fields:

- `university_id` on teams, players, matches, events, media
- `sport_id` on competitions, teams, players, matches, events
- `competition_id` on matches and events

This makes filtering, RLS, and personalized feed aggregation fast and explicit.

---

## 3. Multi-Tenancy

The primary tenant is `universities`.

Each university scopes:

- teams
- players
- competitions
- matches
- scorers
- campus ambassadors
- local admins
- media assets

Countries group universities. Inter-university competitions are represented by `competition_universities`.

---

## 4. Auth, RBAC, and Security

Authentication uses Supabase Auth.

`profiles.id` maps to `auth.users.id`.

Roles:

- `user`
- `scorer`
- `campus_ambassador`
- `university_admin`
- `platform_admin`

Scoped permissions live in `user_roles`.

RLS must enforce:

- users manage only their preferences
- scorers write only assigned match events
- ambassadors upload only within assigned university scope
- university admins manage only their university
- platform admins manage global records

Recommended helper policy concepts:

- `has_university_role`
- `has_competition_role`
- `can_score_match`

---

## 5. ESPN-Style Onboarding

On first sign-in, users choose:

- My Favorite Schools
- My Favorite Sports
- My Favorite Tournaments
- optional Favorite Teams

Preferences are stored in `user_preferences`:

- `favorite_university_ids`
- `favorite_sport_ids`
- `favorite_competition_ids`
- `favorite_team_ids`
- `onboarding_completed`

Frontend sends one onboarding handshake. Backend derives user identity from the Supabase session and validates all referenced IDs.

Personalized feed priority:

1. live matches matching preferences
2. upcoming fixtures
3. recent results
4. media updates
5. standings changes
6. suggested competitions

---

## 6. Media Pipeline

Storage buckets:

- `player-photos`
- `team-media`
- `profile-cards`
- `match-media`
- `broadcast-assets`

Path convention:

```text
country/{country_id}/university/{university_id}/sport/{sport_id}/...
```

Compression rule:

```text
Upload original -> validate -> convert to WebP -> store optimized path -> update media_assets -> serve optimized_url
```

RLS:

- public users read approved assets
- ambassadors upload to review paths
- university admins approve/replace university assets
- platform admins manage all assets

---

## 7. Scoring and Realtime

`match_events` is the canonical event stream.

Every event must include:

- timestamp
- match ID
- player ID
- team ID
- competition ID
- university ID
- sport ID

Indexes:

- `match_id`
- `player_id`
- `team_id`
- `event_timestamp`
- `(match_id, sequence_number)`
- `(university_id, sport_id, competition_id)`

Realtime channels:

```text
match:{match_id}:events
match:{match_id}:score
university:{university_id}:live
competition:{competition_id}:live
```

Basketball scoring must prioritize high-tempo entry. Football supports richer event queues. Volleyball set logic remains compatible.

---

## 8. Search and Feeds

Global search covers:

- universities
- sports
- competitions
- teams
- players
- matches

Filters:

- country
- university
- sport
- competition
- match status
- date

Feed sections:

- Live Now
- Upcoming For You
- Latest Results
- Media From Your Schools
- Tournaments You Follow
- Suggested Competitions

---

## 9. Claude Execution Phases

### Phase 1: Database Core and Storage Foundation

Build relational schema, foreign keys, storage buckets, RLS, and media optimization model.

### Phase 2: ESPN Auth and Preference Onboarding

Build Supabase Auth profile extension, RBAC, preferences table, and onboarding payload.

### Phase 3: High-Performance Scorers' Console and Realtime Event Stream

Finalize event schema, indexes, scorer state model, correction strategy, and realtime channels.

### Phase 4: Global Search, Filtering, and Personalized Feeds

Build lookup architecture, filter model, personalized feed aggregation, and query guardrails.

---

## 10. Closing Stamp

Engineered for scale. Driven by the Pack.
