-- ============================================================
-- FENRIX: Phase M — Football micro-event tracking targets
-- Run via: node scripts/run-sql.mjs supabase/phase-m-football-micro-events.sql
-- ============================================================
-- Adds rapid-fire, no-player-attribution micro-events to the football
-- scorer console HUD: Corner Kicks, Free Kicks, Penalties Awarded.
-- Idempotent: only appends types that aren't already configured.
-- ============================================================

UPDATE public.sports
SET event_types = event_types::jsonb || '[
  {"type": "corner",          "color": "blue",   "label": "Corner",      "affects_score": false, "requires_player": false},
  {"type": "free_kick",       "color": "gray",   "label": "Free Kick",   "affects_score": false, "requires_player": false},
  {"type": "penalty_awarded", "color": "yellow", "label": "Penalty Won", "affects_score": false, "requires_player": false}
]'::jsonb
WHERE slug = 'football'
  AND NOT (event_types::jsonb @> '[{"type": "corner"}]'::jsonb);

SELECT slug, jsonb_array_length(event_types::jsonb) AS event_type_count
FROM public.sports WHERE slug = 'football';
