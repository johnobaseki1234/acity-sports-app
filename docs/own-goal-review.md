# Own-goal scoring review

The Home scorer chooses the Home player responsible. The event stays with Home so the player's identity and team are accurate. Away receives one goal and the player's name appears under Away with an OG marker. Undo voids the event. It must never award another goal.

The earlier [own-goal function](../supabase/phase-p-own-goal-fix.sql) reverses the scoring side. The later [shootout function](../supabase/phase-bw-penalty-shootout.sql#L109) sums by the player's team for every event. That would reverse the correct local result when the stored score arrives. The deployed function has not been verified.

## Proposed change for review only

Inspect the active trigger and function definition first. If the affected logic is present, change only the two team comparisons in the regulation and extra-time aggregate. Retain all live function safeguards, void filters, shootout exclusions and non-football paths. The following is a fragment, not a migration.

```sql
coalesce(sum(case when me.team_id = (case
  when sport_slug = 'football' and me.event_type = 'own_goal' then away_id
  else home_id end)
  then (sport_rules->>me.event_type)::int else 0 end), 0),
coalesce(sum(case when me.team_id = (case
  when sport_slug = 'football' and me.event_type = 'own_goal' then home_id
  else away_id end)
  then (sport_rules->>me.event_type)::int else 0 end), 0)
```

Confirm the football scoring rules assign one point to an own goal. In an isolated database verify a Home own goal, void, restore and regular Home goal produce 0–1, 0–0, 0–1 and 1–1 respectively. Repeat for Away and check the shootout tally remains separate. Compare the scorer, both public views, final result and standings. Historical results need separate approval and official match records before any correction.
