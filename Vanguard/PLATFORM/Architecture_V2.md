# Vanguard Architecture V2

> Operational mirror of `docs/vanguard-architecture-v2.md`
> Effective: 2026-07-03

This is the multi-tenant system blueprint for scaling Vanguard across countries, universities, sports, leagues, tournaments, teams, players, scorers, ambassadors, media systems, and personalized feeds.

Core cascade:

```text
Country -> University -> Sport -> League/Tournament -> Teams -> Players -> Match Events
```

Default query posture:

```text
university_id -> sport_id -> competition_id
```

---

## 1. Schema Foundation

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

Denormalized IDs required for speed and RLS:

- `university_id` on teams, players, matches, events, media
- `sport_id` on competitions, teams, players, matches, events
- `competition_id` on matches and events

---

## 2. Multi-Tenancy

Primary tenant:

```text
universities
```

Each university scopes teams, players, competitions, matches, scorers, ambassadors, admins, and media.

Countries group universities.

Inter-university tournaments use `competition_universities`.

---

## 3. Auth and RBAC

Supabase Auth is the identity provider.

`profiles.id` maps to `auth.users.id`.

Roles:

- `user`
- `scorer`
- `campus_ambassador`
- `university_admin`
- `platform_admin`

Scoped permissions live in `user_roles`.

RLS must ensure:

- users manage only own preferences
- scorers write only assigned match events
- ambassadors upload only inside assigned university scope
- university admins manage only their university
- platform admins manage global data

---

## 4. ESPN-Style Onboarding

First sign-in prompts:

- My Favorite Schools
- My Favorite Sports
- My Favorite Tournaments
- optional Favorite Teams

Stored in `user_preferences`:

- `favorite_university_ids`
- `favorite_sport_ids`
- `favorite_competition_ids`
- `favorite_team_ids`
- `onboarding_completed`

Backend derives user identity from Supabase session and validates all referenced IDs.

---

## 5. Media Pipeline

Buckets:

- `player-photos`
- `team-media`
- `profile-cards`
- `match-media`
- `broadcast-assets`

Path:

```text
country/{country_id}/university/{university_id}/sport/{sport_id}/...
```

Pipeline:

```text
Upload original -> validate -> convert to WebP -> store optimized path -> update media_assets -> serve optimized_url
```

---

## 6. Realtime Scoring

Every `match_events` row includes:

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

---

## 7. Search and Feeds

Search entities:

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

## 8. Claude Phases

### Phase 1: Database Core and Storage Foundation

Build relational schema, foreign keys, storage buckets, RLS, and media optimization model.

### Phase 2: ESPN Auth and Preference Onboarding

Build Supabase Auth profile extension, RBAC, preferences table, and onboarding payload.

### Phase 3: High-Performance Scorers' Console and Realtime Event Stream

Finalize event schema, indexes, scorer state model, correction strategy, and realtime channels.

### Phase 4: Global Search, Filtering, and Personalized Feeds

Build lookup architecture, filter model, personalized feed aggregation, and query guardrails.

Engineered for scale. Driven by the Pack.
