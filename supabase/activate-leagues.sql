-- VANGUARD — Activate ACFL and ACBL leagues
-- Run in Supabase SQL Editor to make these leagues visible in the app.
-- Safe to re-run (idempotent UPDATE).

-- Activate ACFL (Academic City Football League)
update seasons
set is_active = true
where name ilike '%ACFL%'
  and is_active = false;

-- Activate ACBL (Academic City Basketball League)
update seasons
set is_active = true
where name ilike '%ACBL%'
  and is_active = false;

-- Also activate any "Super Biz" competition if it exists
update seasons
set is_active = true
where name ilike '%super biz%'
  and is_active = false;

-- Verify: list all seasons and their active status
select id, name, is_active, sport_id
from seasons
order by is_active desc, name;
