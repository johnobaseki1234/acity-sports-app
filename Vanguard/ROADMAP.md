# VANGUARD Roadmap

> Strategic transition note
> Commercial posture: Enterprise B2B SaaS

This roadmap documents the current active architecture, the enterprise scaling strategy, and the locked future rebranding blueprint for the Vanguard product suite.

---

## 1. Current Active Architecture

The system currently runs on the functional modular structure established during the LeagueOS phase.

These module names remain active:

- OrganizationOS
- PartnershipOS
- MediaOS
- BroadcastOS
- CampusAmbassadorOS
- AIOS
- VisionOS

These names are intentionally retained for the present phase because they describe working operating domains clearly and map to existing documentation, workflows, and planning structures.

The current priority is disciplined continuity.

Do not rename active modules prematurely.

---

## 2. Current Platform Layer

LeagueOS remains the current flagship platform product under the Vanguard parent organization.

LeagueOS is responsible for:

- sports competition management
- live match operations
- team and player profiles
- fixtures and standings
- scorer workflows
- media templates
- campus operations
- partnership tracking
- AI-assisted sports workflows

Vanguard is the company and institutional identity.

LeagueOS is the active platform product.

---

## 3. Commercial Operating Model

Vanguard is an institutional B2B sports infrastructure company.

The platform rejects consumer-facing freemium, student subscriptions, and per-student pricing.

The core customer is the university or institutional partner.

The core SaaS revenue model is:

```text
Annual institutional license
```

This aligns with university academic budget calendars, procurement rhythms, and annual sports planning cycles.

Phase 1 excludes self-serve payment gateways. Do not prioritize Stripe, Paystack, in-app checkout, or consumer upgrade flows during the lab phase.

Account standing is represented by backend licensing flags, manually managed by a platform admin after invoice clearance.

Canonical commercial architecture:

```text
docs/vanguard-commercial.md
```

Founding pilot configuration:

```text
Academic City University
Founding Partner #001
partner_status: Pilot_Partner
licensing_status: pilot_active
```

Partner tiers:

- `Pilot_Partner`: free, single-season, single-sport evaluation mode
- `Professional_Partner`: paid annual license, multi-sport, unlimited matches/students
- `Enterprise_Partner`: multi-campus, custom branding, advanced AI tiering

---

## 4. Revised Claude Build Phases

Claude Code must prioritize foundational stability over monetization technology.

### Phase 1: Relational Database and Local-First Scoring

Label:

```text
The Lab Phase
```

Goal:

Build the absolute core relational schemas and stabilize live game logging.

Required work:

- build Supabase relational schema from universities down to player stats
- add `tenants` and `university_profiles` status foundations
- hardcode Academic City University as Founding Partner #001
- set Academic City to `Pilot_Partner`
- implement local-first scorer caching with IndexedDB
- ensure scorer console survives stadium Wi-Fi drops
- sync queued events when the connection returns
- log sync status and failures

### Phase 2: Role-Based Access and User Interfaces

Goal:

Deploy secure authentication and personalized user views.

Required roles:

- `System_Admin`
- `School_Scorer`
- `Student_User`

Required work:

- deploy Supabase Auth
- configure strict permission levels
- protect scorer writes with RLS
- build ESPN-style favorite school/sport/tournament onboarding
- aggregate landing views based on selected preferences

### Phase 3: Metric Logging and Portfolio Engine

Goal:

Turn real match data into player histories and institutional proof.

Required work:

- build historical archive tables
- create player career dashboard views
- log system performance
- log data accuracy
- log offline sync success rates
- collect evidence for the Academic City pilot case study

### Phase 4: Commercial Expansion

Goal:

Prepare infrastructure for monetization and multi-school network deployment.

Required work:

- activate manual tenant controls for partner tiers
- support transitions from `Pilot_Partner` to `Professional_Partner` or `Enterprise_Partner`
- reserve sponsorship slots in live match centers
- prepare Vanguard Alliance onboarding for Founding Partners #002 and #003
- keep payment gateways out unless explicitly requested later

---

## 5. Future Revenue Modules

The schema should preserve expansion paths for high-revenue lines without forcing database rewrites.

### Vanguard Studios / Broadcast Services

Invoice-driven transactional fees for:

- live-production support
- specialized overlay graphics
- elite streaming infrastructure
- finals coverage
- sponsor-ready media packages

### Vanguard Intelligence / Scouting Platform

Dedicated external access portals for professional clubs and scouts searching anonymized, performance-indexed student-athlete data.

Example future filter path:

```text
Sport -> Position -> Top Performance Metrics -> University -> Competition Level
```

### Sponsorship Engine

Structural brand visibility slots across:

- live match centers
- player cards
- result graphics
- leaderboards
- broadcast overlays
- weekly recaps

These future modules should not distract from Phase 1 stability.

---

## 6. Future Rebranding Blueprint

This architectural note is locked.

Upon the Founder's direct command:

> "forget those names"

the platform will transition from the current OS module naming system to the unified Vanguard product suite.

The transition map is:

| Current Module | Future Vanguard Suite Name |
|---|---|
| OrganizationOS | Vanguard Core |
| PartnershipOS | Vanguard Alliance |
| MediaOS | Vanguard Studios |
| BroadcastOS | Vanguard Studios |
| CampusAmbassadorOS | Vanguard Network |
| AIOS | Vanguard Intelligence |
| VisionOS | Vanguard Intelligence |

---

## 7. Transition Rules

Until the Founder gives the direct command, agents must:

- keep current module file names unchanged
- keep current documentation module names intact
- avoid partial renaming
- preserve backwards compatibility
- continue using Vanguard as the parent organization
- continue using LeagueOS as the active flagship platform product

After the Founder gives the direct command, agents must:

- create a migration plan before renaming files or schemas
- update documentation first
- update user-facing naming second
- update code identifiers only with compatibility protections
- preserve existing data and routes unless explicitly migrated

---

## 8. Roadmap Guardrails

- Business logs remain separate from code functionality.
- Commercial architecture guides schema and access planning, but does not force premature billing implementation.
- Do not build consumer payments.
- Do not block students behind payment tiers.
- Do not rename active OS modules until the Founder gives the direct command.
- Do not prioritize sponsorship or scouting modules before core match operations, auth, preferences, and local-first scoring are stable.

Engineered for scale. Driven by the Pack.
