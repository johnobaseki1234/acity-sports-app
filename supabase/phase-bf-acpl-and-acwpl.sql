-- ============================================================
-- FENRIX: Phase BF — ACPL rename, staff/captaincy, ACWPL, cleanup
--
-- RUN THIS IN THE SUPABASE SQL EDITOR (Dashboard → SQL Editor → New query).
--
-- Why not scripts/run-sql.mjs? The direct Postgres host
-- (db.<ref>.supabase.co) now resolves to IPv6 ONLY, and this workstation has
-- no working IPv6 route, so psql/node-pg cannot reach it. The REST API is
-- IPv4 but the service_role key is granted SELECT only, so it cannot write
-- either. Section 0 below fixes the REST grants so future data changes can be
-- automated; the DDL still has to be run here once.
--
-- Idempotent — safe to run more than once.
-- ============================================================

-- ── 0. Let the service role write via the REST API ──────────
-- (Optional but recommended: unblocks automated data changes.)
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;

-- ── 1. ACFL → ACPL (ACity Premier League) ───────────────────
-- Display names only. Season IDs are untouched, so every match, standing,
-- bracket and lineage relationship is preserved.
update public.seasons set name = 'ACPL Season 1'
  where id = '4463a995-0600-46cd-a9c6-2ffb6421ac13';
update public.seasons set name = 'Agha Cup · ACPL Season 1'
  where id = '9c1b7736-a206-43cb-b9eb-9df7b242e84f';
update public.seasons set name = 'Super Cup · ACPL Season 1'
  where id = '2fa0fb97-07da-4e32-9629-81547a357cf6';

-- Catch-all for any other season still carrying the old label.
update public.seasons set name = replace(name, 'ACFL', 'ACPL') where name like '%ACFL%';

-- ── 2. Coaching staff (head coach / assistants) ─────────────
-- Staff are NOT players: they live in their own table so they never leak into
-- rosters, lineups, statistics or transfer logic.
create table if not exists public.team_staff (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  name       text not null,
  role       text not null check (role in ('head_coach', 'assistant_coach', 'manager', 'physio')),
  photo_url  text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_team_staff_team on public.team_staff (team_id);

alter table public.team_staff enable row level security;
drop policy if exists "public_read_team_staff" on public.team_staff;
create policy "public_read_team_staff" on public.team_staff for select using (true);
drop policy if exists "admin_write_team_staff" on public.team_staff;
create policy "admin_write_team_staff" on public.team_staff
  for all using (public.is_admin()) with check (public.is_admin());
grant select on public.team_staff to anon;
grant select, insert, update, delete on public.team_staff to authenticated;

-- ── 3. Captaincy ────────────────────────────────────────────
-- Permanent squad roles live on the player; the per-match captain (and any
-- captaincy handover after a substitution) is recorded on the lineup row so
-- match history stays accurate even when the armband changes hands.
alter table public.players
  add column if not exists squad_role text
  check (squad_role in ('captain', 'vice_captain'));

-- At most one captain and one vice-captain per team.
create unique index if not exists uniq_team_squad_role
  on public.players (team_id, squad_role)
  where squad_role is not null and coalesce(is_active, true);

alter table public.match_lineups
  add column if not exists is_match_captain boolean not null default false;

-- ── 4. ACWPL — ACity Women's Premier League (football) ──────
-- Two teams, decided by a best-of-5 SERIES. This deliberately reuses the
-- existing playoff_series engine (phase-bb): that engine is sport-agnostic —
-- it counts finished games and stops at required_wins — while the SPORT stays
-- football, so football events, football rosters and the football scorer
-- console all apply. No basketball statistics are involved.
do $$
declare
  fb_sport  uuid;
  acity     uuid;
  wpl       uuid;
  orion     uuid;
  fire      uuid;
  node      uuid;
begin
  select id into fb_sport from public.sports where slug = 'football';
  select id into acity from public.schools where slug = 'academic-city';
  if fb_sport is null then raise notice 'No football sport row — skipping ACWPL.'; return; end if;

  -- Season
  select id into wpl from public.seasons where name = 'ACWPL Season 1';
  if wpl is null then
    insert into public.seasons (name, sport_id, school_id, start_date, end_date,
                                is_active, is_tournament, competition_kind,
                                standings_config, playoff_format)
    values ('ACWPL Season 1', fb_sport, acity, current_date, current_date + interval '1 year',
            true, false, 'league',
            '{"points_win":3,"points_draw":1,"points_loss":0}'::jsonb, 'best_of_5')
    returning id into wpl;
  end if;

  -- Teams (created only if absent; edit crests/colours in the admin console)
  select id into orion from public.teams where lower(name) = 'orion';
  if orion is null then
    insert into public.teams (name, short_name, slug, primary_color, secondary_color, is_active)
    values ('Orion', 'ORI', 'orion', '#7C3AED', '#FFFFFF', true) returning id into orion;
  end if;

  select id into fire from public.teams where lower(name) = 'firestorm';
  if fire is null then
    insert into public.teams (name, short_name, slug, primary_color, secondary_color, is_active)
    values ('Firestorm', 'FIR', 'firestorm', '#EA580C', '#FFFFFF', true) returning id into fire;
  end if;

  insert into public.season_teams (season_id, team_id)
  values (wpl, orion), (wpl, fire)
  on conflict (season_id, team_id) do nothing;

  -- One bracket node holding the championship series.
  select id into node from public.tournament_nodes where season_id = wpl and round_number = 1 and "position" = 0;
  if node is null then
    insert into public.tournament_nodes (season_id, round_number, "position", team_a_id, team_b_id, seed_a, seed_b)
    values (wpl, 1, 0, orion, fire, 1, 2) returning id into node;
  end if;

  -- Best-of-5: first to 3 wins is champion; the engine refuses to schedule
  -- any further game once the series is mathematically decided, so no dead
  -- fixture is ever created that could pollute statistics.
  if not exists (select 1 from public.playoff_series where node_id = node) then
    insert into public.playoff_series (season_id, node_id, round_number, "position", best_of,
                                       team_a_id, team_b_id, seed_a, seed_b, status)
    values (wpl, node, 1, 0, 5, orion, fire, 1, 2, 'in_progress');
  end if;
end $$;

-- ── 5. Remove the leftover volleyball console test season ───
-- Volleyball keeps its own sport/config; only this throwaway test season goes.
delete from public.match_events where match_id in (
  select id from public.matches where season_id = '11111111-1111-1111-1111-111111111111');
delete from public.matches where season_id = '11111111-1111-1111-1111-111111111111';
delete from public.season_teams where season_id = '11111111-1111-1111-1111-111111111111';
delete from public.seasons where id = '11111111-1111-1111-1111-111111111111';

-- ── Verify ──────────────────────────────────────────────────
select 'seasons' as check, name from public.seasons where name ilike '%ACPL%' or name ilike '%ACWPL%'
union all
select 'series', best_of::text from public.playoff_series ps
  join public.seasons s on s.id = ps.season_id where s.name = 'ACWPL Season 1';
