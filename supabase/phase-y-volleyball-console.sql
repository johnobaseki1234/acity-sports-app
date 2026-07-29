-- ============================================================
-- FENRIX: Phase Y — Volleyball scoring console event types
-- Run via: node scripts/run-sql.mjs supabase/phase-y-volleyball-console.sql
-- Idempotent — only appends types that aren't already configured.
-- ============================================================
-- The dedicated volleyball console derives set scores from a self-describing
-- `details.point_to` ("home"|"away") stamped on every rally event, so these
-- new types set affects_score=false (the console owns scoring, not the trigger
-- or scoring_rules). They exist here purely so the quick-event buttons have
-- labels / colours / icons. Scoring/error classification lives in
-- src/lib/volleyball/scoring.ts.
-- ============================================================

UPDATE public.sports
SET event_types = event_types::jsonb || '[
  {"type":"attack_error",       "color":"red",  "label":"Attack Error",        "affects_score":false, "requires_player":true,  "icon":"❌"},
  {"type":"block_assist",       "color":"blue", "label":"Block Assist",        "affects_score":false, "requires_player":true,  "icon":"🤝"},
  {"type":"reception_error",    "color":"red",  "label":"Reception Error",     "affects_score":false, "requires_player":true,  "icon":"❌"},
  {"type":"dig",                "color":"blue", "label":"Dig",                 "affects_score":false, "requires_player":true,  "icon":"🤿"},
  {"type":"assist",             "color":"blue", "label":"Assist",              "affects_score":false, "requires_player":true,  "icon":"🅰️"},
  {"type":"free_ball",          "color":"gray", "label":"Free Ball",           "affects_score":false, "requires_player":false, "icon":"🏐"},
  {"type":"ball_handling_error","color":"red",  "label":"Ball Handling Error", "affects_score":false, "requires_player":true,  "icon":"✋"},
  {"type":"net_fault",          "color":"red",  "label":"Net Fault",           "affects_score":false, "requires_player":true,  "icon":"🚫"},
  {"type":"foot_fault",         "color":"red",  "label":"Foot Fault",          "affects_score":false, "requires_player":true,  "icon":"👟"},
  {"type":"rotation_fault",     "color":"red",  "label":"Rotation Fault",      "affects_score":false, "requires_player":false, "icon":"🔃"},
  {"type":"double_contact",     "color":"red",  "label":"Double Contact",      "affects_score":false, "requires_player":true,  "icon":"✌️"},
  {"type":"challenge",          "color":"gray", "label":"Challenge",           "affects_score":false, "requires_player":false, "icon":"📺"}
]'::jsonb
WHERE slug = 'volleyball'
  AND NOT (event_types::jsonb @> '[{"type":"attack_error"}]'::jsonb);

SELECT slug, jsonb_array_length(event_types::jsonb) AS event_type_count
FROM public.sports WHERE slug = 'volleyball';
