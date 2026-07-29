# Vanguard Commercial Architecture

> Status: Institutional B2B monetization blueprint
> Effective: 2026-07-04
> Scope: Enterprise tenant model, licensing status, annual billing posture, future commercial modules, and Claude execution priorities

Vanguard is an Enterprise B2B SaaS platform for university sports infrastructure.

This document defines the commercial architecture guide-rails for the system. It must remain separate from direct product functionality. The commercial model informs schema design, tenant state, access control, roadmap sequencing, and future revenue expansion, but it does not introduce consumer-facing monetization flows into the active product.

---

## 1. Commercial Thesis

Vanguard does not operate as a consumer freemium product.

The platform rejects:

- per-student pricing
- consumer subscriptions
- student paywalls
- fan-facing freemium tiers
- self-serve payment-first architecture in the pilot phase

Vanguard sells institutional sports infrastructure to universities, leagues, and partner organizations.

The customer is the institution.

The users are:

- students
- athletes
- scorers
- campus ambassadors
- sports administrators
- media teams
- fans
- future scouts and sponsors

The platform must stay free and frictionless for normal student usage while monetization happens through enterprise licensing, invoiced services, media/broadcast packages, intelligence products, and sponsorship infrastructure.

---

## 2. Tenant Monetization Schema

Vanguard's commercial model should be represented in the backend through tenant-level status, not through consumer payments.

### 2.1 Required Tenant Tables

The V2 architecture should introduce or reserve schema space for:

- `tenants`
- `university_profiles`

### 2.2 `tenants`

Purpose:

Represent the institutional customer/account boundary.

Recommended fields:

- `id`
- `name`
- `tenant_type`
- `primary_university_id`
- `licensing_status`
- `partner_tier`
- `billing_cycle`
- `license_start_date`
- `license_end_date`
- `invoice_reference`
- `manual_admin_notes`
- `created_at`
- `updated_at`

Recommended `tenant_type` values:

- `single_university`
- `multi_campus_group`
- `league_operator`
- `sponsor_partner`
- `scouting_partner`

### 2.3 `university_profiles`

Purpose:

Extend the core `universities` table with commercial and operational status without polluting the university identity record.

Recommended fields:

- `id`
- `university_id`
- `tenant_id`
- `partner_status`
- `licensing_status`
- `allowed_sports`
- `allowed_competitions`
- `branding_mode`
- `ai_tier`
- `broadcast_tier`
- `support_tier`
- `pilot_notes`
- `created_at`
- `updated_at`

### 2.4 Partner Status Tiers

The platform must support these tiers:

#### `Pilot_Partner`

Free evaluation mode.

Scope:

- single season
- single sport by default
- limited institutional evaluation
- manual onboarding
- limited customization
- used for Founding Partner #001

Purpose:

Prove product value, collect matchday data, validate scorer workflows, generate a case study, and build institutional trust.

#### `Professional_Partner`

Paid annual license.

Scope:

- multi-sport
- unlimited matches
- unlimited students
- core admin tools
- standard media templates
- standard match centres
- official university-level deployment

Purpose:

Primary scalable SaaS package for universities.

#### `Enterprise_Partner`

Multi-campus and advanced institutional tier.

Scope:

- multi-campus support
- custom branding
- advanced AI tiering
- expanded media and broadcast support
- custom reporting
- priority support
- optional scouting and sponsorship modules

Purpose:

High-value institutional expansion for larger universities, university groups, leagues, or multi-campus sports ecosystems.

---

## 3. Licensing Status and Billing Cycle

### 3.1 Annual Billing Cycle

All core SaaS revenue is processed on an annual billing cycle.

This aligns Vanguard with university academic budget calendars, procurement rhythms, sports department planning cycles, and annual competition schedules.

Recommended billing model:

```text
Annual institutional invoice
-> invoice cleared
-> admin updates licensing_status
-> tenant access remains active for license period
```

### 3.2 No Self-Serve Payments in Phase 1

The software engineering stack must exclude self-serve payment gateway integrations in Phase 1.

Do not prioritize:

- Stripe integration
- Paystack integration
- in-app checkout
- student payments
- automated plan upgrades

Instead, account standing is verified via a backend flag:

```text
licensing_status
```

This flag is toggled manually by a platform admin after invoice clearance.

### 3.3 Licensing Status Values

Recommended values:

- `pilot_active`
- `active`
- `grace_period`
- `past_due`
- `suspended`
- `archived`

Phase 1 should hardcode Academic City University as:

```text
Founding Partner #001
partner_status: Pilot_Partner
licensing_status: pilot_active
```

---

## 4. RBAC and Commercial Access

Commercial status must be enforced by backend authorization and tenant configuration.

Role examples:

- `System_Admin`
- `University_Admin`
- `School_Scorer`
- `Campus_Ambassador`
- `Student_User`
- `Sponsor_Viewer`
- `Scout_Viewer`

Commercial flags should control:

- which sports a tenant can activate
- which competitions can be created
- whether custom branding is enabled
- whether advanced AI features are enabled
- whether broadcast service modules are visible
- whether sponsor slots can be configured
- whether scouting portals can be exposed

Commercial flags should not block normal students from following their school, reading live scores, or viewing public match pages.

---

## 5. Future Expansion Modules

The schema must support future high-revenue lines without foundational rewrites.

### 5.1 Vanguard Studios / Broadcast Services

Revenue type:

Invoice-driven transactional fees.

Services:

- live-production support
- specialized overlay graphics
- elite streaming infrastructure
- sponsor-ready broadcast packages
- finals/event coverage
- media day packages

Schema implications:

- `broadcast_tier` on `university_profiles`
- `media_assets` linked to matches, competitions, and sponsors
- future `broadcast_packages`
- future `service_invoices`
- future `production_requests`

### 5.2 Vanguard Intelligence / Scouting Platform

Revenue type:

External access licensing for professional clubs, scouts, agencies, and performance partners.

Concept:

Dedicated access portals for authenticated external organizations searching anonymized, performance-indexed student-athlete data arrays.

Example scouting filters:

```text
Sport -> Position -> Age/Class Year -> Top Performance Metrics -> University -> Competition Level
```

Rules:

- student-athlete privacy must be protected
- personally identifying data must be controlled
- anonymized discovery can precede approved contact
- university and athlete consent models must be designed before launch

Schema implications:

- future `scouting_accounts`
- future `scouting_access_grants`
- future `athlete_visibility_settings`
- future `performance_index_snapshots`
- future `consent_records`

### 5.3 Sponsorship Engine

Revenue type:

Corporate visibility partnerships and campaign packages.

Concept:

Structural allocation slots across high-traffic surfaces:

- live match centres
- fixture graphics
- result graphics
- player of the match cards
- leaderboards
- broadcast overlays
- weekly recaps
- finals pages

Schema implications:

- future `sponsors`
- future `sponsorship_campaigns`
- future `sponsor_slots`
- future `slot_allocations`
- future impression and engagement reporting

Initial design rule:

Reserve UI and data concepts for sponsor slots, but do not build complex sponsorship automation before core match operations and media workflows are stable.

---

## 6. Revised Claude Build Phases

Claude Code must prioritize foundational stability over monetization technology.

### Phase 1: Relational Database and Local-First Scoring

Label:

```text
The Lab Phase
```

Goal:

Build the absolute core relational schemas and stabilize live game logging.

Scope:

- Supabase relational schema from universities down to player stats
- tenant and university profile flags
- Academic City University as Founding Partner #001
- `Pilot_Partner` status
- local-first scorer caching
- IndexedDB queue for match events

Required work:

- build or stabilize university, sport, competition, team, player, match, event, and stat relationships
- add tenant/commercial status fields without building payment gateways
- implement local-first IndexedDB scoring cache
- ensure scorer console survives dropped Wi-Fi
- sync queued events when connection returns
- log sync status and failures

Explicit configuration:

```text
Academic City University
Founding Partner #001
partner_status: Pilot_Partner
licensing_status: pilot_active
```

### Phase 2: Role-Based Access and User Interfaces

Goal:

Deploy secure authentication and personalized user views.

Scope:

- Supabase Auth
- strict permission levels
- ESPN-style landing views
- favorite school/sport filters

Required roles:

- `System_Admin`
- `School_Scorer`
- `Student_User`

Required work:

- secure registration and login
- profile creation
- RLS for scorer writes
- preference onboarding
- personalized home feed aggregation
- filtered dashboards based on selected school and sport

### Phase 3: Metric Logging and Portfolio Engine

Goal:

Turn real match data into player histories and institutional proof.

Scope:

- historical archive tables
- player career dashboard views
- data accuracy logging
- stability metrics
- pilot case study analytics

Required work:

- aggregate player career stats
- archive completed seasons
- log scorer event accuracy indicators
- log offline sync success rates
- track system uptime/stability during live games
- generate raw evidence for the Academic City case study

### Phase 4: Commercial Expansion

Goal:

Prepare the infrastructure for paid institutional scaling.

Scope:

- manual tenant status controls
- professional/enterprise partner flags
- sponsorship slots
- next partner onboarding

Required work:

- admin controls for `Pilot_Partner`, `Professional_Partner`, and `Enterprise_Partner`
- `licensing_status` override
- sponsor slot data structures
- multi-school onboarding workflow
- Founding Partners #002 and #003 readiness

Do not implement self-serve payments unless explicitly requested later.

---

## 7. Commercial Guardrails

Commercial docs are architectural guide-rails.

They must remain separate from direct code functionality until a phase explicitly calls for implementation.

Rules:

- do not add consumer pricing logic
- do not build payment gateways in Phase 1
- do not block student access behind payments
- do not overbuild enterprise dashboards before the pilot proves value
- do not rename working product modules for commercial polish
- do preserve schema space for future revenue lines

---

## 8. Closing Standard

Vanguard's commercial architecture is institutional, annual, and enterprise-first.

The immediate job is not to monetize students.

The immediate job is to prove that one university's sports operations, scoring, media, and athlete records can become reliable enough to justify an institutional license.

Engineered for scale. Driven by the Pack.
