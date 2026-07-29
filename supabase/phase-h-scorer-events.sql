-- ============================================================
-- FENRIX: Phase H — Basketball scorer event tweaks
-- Run in: Supabase Dashboard → SQL Editor  (safe to re-run, idempotent)
-- ============================================================
--
-- Changes:
--   • Neutral shot labels — "2 Points" / "3 Points" / "Free Throw" instead of
--     "…Made", so the two-stage Made/Miss flow doesn't contradict the button.
--   • Adds a "Turnover" event for deeper game analysis.
--   • Keeps Assist / Rebound / Steal / Block / Foul / Technical / Sub / Timeout.
--
-- The scorer console's Made/Miss flow is driven by the event *type*
-- (points_2 / points_3 / free_throw_made) — those are unchanged, only the
-- display labels change, so the flow you like is preserved.
-- ============================================================

update sports
set event_types = '[
  {"type":"points_2","label":"2 Points","affects_score":true,"score_value":2,"requires_player":true,"color":"green","icon":"🏀"},
  {"type":"points_3","label":"3 Points","affects_score":true,"score_value":3,"requires_player":true,"color":"green","icon":"🎯"},
  {"type":"free_throw_made","label":"Free Throw","affects_score":true,"score_value":1,"requires_player":true,"color":"green","icon":"🏀"},
  {"type":"free_throw_missed","label":"Free Throw (Missed)","affects_score":false,"requires_player":true,"color":"gray","icon":"❌"},
  {"type":"assist","label":"Assist","affects_score":false,"requires_player":true,"color":"blue","icon":"🅰️"},
  {"type":"rebound","label":"Rebound","affects_score":false,"requires_player":true,"color":"blue","icon":"↩️"},
  {"type":"steal","label":"Steal","affects_score":false,"requires_player":true,"color":"yellow","icon":"✋"},
  {"type":"block","label":"Block","affects_score":false,"requires_player":true,"color":"blue","icon":"🧱"},
  {"type":"turnover","label":"Turnover","affects_score":false,"requires_player":true,"color":"red","icon":"🔁"},
  {"type":"foul","label":"Foul","affects_score":false,"requires_player":true,"color":"yellow","icon":"🟨"},
  {"type":"technical_foul","label":"Technical Foul","affects_score":false,"requires_player":true,"color":"red","icon":"🟥"},
  {"type":"substitution","label":"Substitution","affects_score":false,"requires_player":true,"color":"blue","icon":"🔄"},
  {"type":"timeout","label":"Timeout","affects_score":false,"requires_player":false,"color":"gray","icon":"⏱️"},
  {"type":"quarter_start","label":"Quarter Start","affects_score":false,"requires_player":false,"color":"gray","icon":"▶️"},
  {"type":"quarter_end","label":"Quarter End","affects_score":false,"requires_player":false,"color":"gray","icon":"⏸️"},
  {"type":"match_end","label":"Game Over","affects_score":false,"requires_player":false,"color":"gray","icon":"⏹️"}
]'::jsonb
where slug = 'basketball';

-- Verify
select slug, jsonb_array_length(event_types) as event_count from sports where slug = 'basketball';
