-- ============================================================
-- FENRIX — P0 follow-up: football event_types is missing score_value
--
-- The first pass (p0-db-fixes.sql, section 4) assumed prod's
-- sports.event_types matched the old seed file, where every scoring event
-- had a score_value field and own_goal's was wrongly -1. Prod has actually
-- drifted from that seed: football's `goal`, `own_goal` and
-- `penalty_scored` entries carry NO score_value field at all (confirmed
-- live via REST). Only basketball's points_2/points_3/free_throw_made still
-- have one.
--
-- Consequence: src/lib/scorer/useScorerEngine.ts computes
--   affectsScore = Boolean(eventType.affects_score && eventType.score_value)
-- for football, eventType.score_value is undefined for all three scoring
-- types, so affectsScore is always false — the scorer console's optimistic
-- score bump never fires for ANY football goal (not just own goals). The
-- board only catches up once realtime/a refresh pulls the DB-side score,
-- which update_match_score() (phase-p) already computes correctly from
-- scoring_rules. This adds the missing score_value, sourced from
-- scoring_rules so the two configs can't disagree again.
-- ============================================================

update public.sports
set event_types = (
  select jsonb_agg(
    case
      when elem->>'type' in ('goal', 'own_goal', 'penalty_scored')
        then jsonb_set(elem, '{score_value}', to_jsonb((scoring_rules->>(elem->>'type'))::int))
      else elem
    end
  )
  from jsonb_array_elements(event_types) as elem
)
where slug = 'football';

-- Verify: goal, own_goal, penalty_scored should each now show score_value: 1.
select slug, elem->>'type' as type, elem->>'score_value' as score_value
from public.sports, jsonb_array_elements(event_types) as elem
where slug = 'football' and elem->>'type' in ('goal', 'own_goal', 'penalty_scored');

select 'p0-db-fixes-2 applied' as status;
