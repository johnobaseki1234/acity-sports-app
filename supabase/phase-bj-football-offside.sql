-- ============================================================
-- FENRIX: Phase BJ — Football offside events
--
-- RUN THIS IN THE SUPABASE SQL EDITOR (direct Postgres is unreachable from
-- this workstation, and the REST service role is read-only — see
-- [[project_db_access_blocked]]).
--
-- Adds a single new event type to football's live config. That is the WHOLE
-- backend change: `match_events` is a generic ledger keyed by `event_type`, so
-- an offside is stored exactly like every other event —
--   player_id      → the player flagged offside
--   team_id        → their team
--   match_minute   → the minute the flag went up
--   created_at     → the wall-clock timestamp
--   voided_at      → soft-void, so Undo works with no special casing
--
-- What is deliberately NOT done here, and why:
--
--   • NOT added to sports.scoring_rules.  The score trigger
--     (update_match_score) sums only event types present in scoring_rules, so
--     an offside cannot move home_score/away_score — and therefore cannot
--     touch standings, which are computed from final scores.
--
--   • NO new column on player_stats.  Offside is feed-only for now: it is not
--     a shot, not a shot on target, not a tackle, not an interception, and it
--     is absent from the match box score and from every season total.
--
--   • NO change to the match rating engine.  computeFootballRating() takes an
--     explicit field list; offside is not in it, so ratings are untouched.
--
-- `requires_player` is true, so the scorer console routes the tap through the
-- player picker and the event can never be logged anonymously.
--
-- Colour is `gray`, not `yellow`: an amber chip next to the Square card icon
-- would read as a booking at a glance. The distinct assistant-referee flag
-- icon (EventIcon: offside → FlagTriangleRight) carries the identity instead.
--
-- Idempotent: only appends the type if it isn't already configured.
-- ============================================================

UPDATE public.sports
SET event_types = event_types::jsonb || '[
  {"type": "offside", "color": "gray", "label": "Offside", "affects_score": false, "requires_player": true}
]'::jsonb
WHERE slug = 'football'
  AND NOT (event_types::jsonb @> '[{"type": "offside"}]'::jsonb);

-- Verify: offside present, and absent from scoring_rules.
SELECT
  slug,
  event_types::jsonb @> '[{"type": "offside"}]'::jsonb AS offside_configured,
  (scoring_rules::jsonb ? 'offside')                   AS offside_affects_score,
  jsonb_array_length(event_types::jsonb)               AS event_type_count
FROM public.sports
WHERE slug = 'football';
