-- ============================================================
-- FENRIX: Phase I — Auditable event-sourced ledger
-- Run in Supabase SQL Editor (or scripts/run-sql.mjs). Idempotent.
-- ============================================================
-- Makes match_events an append-mostly ledger:
--   • Events are VOIDED (soft-deleted), never destroyed — full audit trail.
--   • Score trigger now also fires on UPDATE and ignores voided rows, so
--     edits/voids cascade to home_score/away_score automatically.
--   • player_stats view rewritten to fix the box-score ↔ profile mismatch.
--   • Scorers get an UPDATE RLS policy so they can void / re-attribute events.
-- ============================================================

-- ── 1. Ledger columns ───────────────────────────────────────
alter table match_events add column if not exists voided_at  timestamptz;
alter table match_events add column if not exists voided_by  uuid references auth.users(id) on delete set null;
alter table match_events add column if not exists updated_at  timestamptz not null default now();

create index if not exists idx_match_events_active
  on match_events (match_id) where voided_at is null;

-- Bump updated_at on every row change (audit).
create or replace function set_match_event_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_match_event_updated_at on match_events;
create trigger trg_match_event_updated_at
  before update on match_events
  for each row execute function set_match_event_updated_at();

-- ── 2. Score trigger: fire on UPDATE too, ignore voided ─────
create or replace function update_match_score()
returns trigger language plpgsql security definer as $$
declare
  sport_rules jsonb;
  sport_slug text;
  home_id uuid;
  away_id uuid;
  new_home int := 0;
  new_away int := 0;
  m_id uuid := coalesce(new.match_id, old.match_id);
begin
  select m.home_team_id, m.away_team_id, s.scoring_rules, s.slug
    into home_id, away_id, sport_rules, sport_slug
    from matches m
    join seasons se on se.id = m.season_id
    join sports s on s.id = se.sport_id
    where m.id = m_id;

  if sport_slug = 'volleyball' then
    return coalesce(new, old);
  end if;

  select
    coalesce(sum(case when me.team_id = home_id then (sport_rules->>(me.event_type))::int else 0 end), 0),
    coalesce(sum(case when me.team_id = away_id then (sport_rules->>(me.event_type))::int else 0 end), 0)
  into new_home, new_away
  from match_events me
  where me.match_id = m_id
    and me.voided_at is null
    and (sport_rules->>(me.event_type)) is not null;

  update matches set home_score = new_home, away_score = new_away
  where id = m_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_update_match_score on match_events;
create trigger trg_update_match_score
  after insert or delete or update on match_events
  for each row execute function update_match_score();

-- ── 3. RLS: scorers can UPDATE (void / re-attribute) events ─
drop policy if exists "scorer_update_events" on match_events;
create policy "scorer_update_events" on match_events
  for update
  using (public.can_score_match(match_id))
  with check (public.can_score_match(match_id));

grant update on match_events to authenticated;

-- ── 4. player_game_counts: exclude voided ──────────────────
create or replace view player_game_counts as
select
  me.player_id,
  count(distinct me.match_id) as games_played
from match_events me
join matches m on m.id = me.match_id
where me.player_id is not null
  and me.voided_at is null
  and m.status = 'finished'
group by me.player_id;

grant select on player_game_counts to anon, authenticated;

-- ── 5. player_stats: fix fan-out, finished filter, rebounds ─
-- Old view multiplied counts via season_teams join, ignored match status,
-- and dropped rebound_offensive/rebound_defensive. Rebuild with per-player
-- aggregation over finished, non-voided events.
create or replace view player_stats as
with ev as (
  select
    me.player_id as pid,
    count(*) filter (where me.event_type in ('goal','penalty_scored'))                       as goals,
    count(*) filter (where me.event_type = 'yellow_card')                                    as yellow_cards,
    count(*) filter (where me.event_type = 'red_card')                                       as red_cards,
    count(*) filter (where me.event_type = 'own_goal')                                       as own_goals,
    count(*) filter (where me.event_type = 'save')                                           as saves,
    count(*) filter (where me.event_type = 'points_2')                                       as two_pointers_made,
    count(*) filter (where me.event_type in ('points_2','missed_2pt'))                        as two_pointers_attempted,
    count(*) filter (where me.event_type = 'points_3')                                       as three_pointers_made,
    count(*) filter (where me.event_type in ('points_3','missed_3pt'))                        as three_pointers_attempted,
    count(*) filter (where me.event_type = 'free_throw_made')                                 as free_throws_made,
    count(*) filter (where me.event_type in ('free_throw_made','free_throw_missed'))          as free_throws_attempted,
    count(*) filter (where me.event_type in ('rebound','rebound_offensive','rebound_defensive')) as rebounds,
    count(*) filter (where me.event_type = 'steal')                                          as steals,
    count(*) filter (where me.event_type = 'block')                                          as blocks
  from match_events me
  join matches m on m.id = me.match_id
  where me.player_id is not null
    and me.voided_at is null
    and m.status = 'finished'
  group by me.player_id
),
ast as (
  select me.assist_player_id as pid, count(*) as assists
  from match_events me
  join matches m on m.id = me.match_id
  where me.assist_player_id is not null
    and me.voided_at is null
    and m.status = 'finished'
  group by me.assist_player_id
),
team_sport as (
  -- one sport per team (most recent season wins) — avoids row fan-out
  select distinct on (t.id) t.id as team_id, s.slug as sport_slug
  from teams t
  left join season_teams st on st.team_id = t.id
  left join seasons se on se.id = st.season_id
  left join sports s on s.id = se.sport_id
  order by t.id, se.start_date desc nulls last
)
select
  p.id                          as player_id,
  p.name                        as player_name,
  p.jersey_number,
  p."position",
  p.team_id,
  t.name                        as team_name,
  t.short_name                  as team_short_name,
  ts.sport_slug,
  coalesce(ev.goals, 0)                     as goals,
  coalesce(ast.assists, 0)                  as assists,
  coalesce(ev.yellow_cards, 0)              as yellow_cards,
  coalesce(ev.red_cards, 0)                 as red_cards,
  coalesce(ev.own_goals, 0)                 as own_goals,
  coalesce(ev.saves, 0)                     as saves,
  coalesce(ev.two_pointers_made, 0)         as two_pointers_made,
  coalesce(ev.two_pointers_attempted, 0)    as two_pointers_attempted,
  coalesce(ev.three_pointers_made, 0)       as three_pointers_made,
  coalesce(ev.three_pointers_attempted, 0)  as three_pointers_attempted,
  coalesce(ev.free_throws_made, 0)          as free_throws_made,
  coalesce(ev.free_throws_attempted, 0)     as free_throws_attempted,
  coalesce(ev.rebounds, 0)                  as rebounds,
  coalesce(ev.steals, 0)                    as steals,
  coalesce(ev.blocks, 0)                    as blocks
from players p
left join teams t       on t.id = p.team_id
left join team_sport ts on ts.team_id = p.team_id
left join ev            on ev.pid = p.id
left join ast           on ast.pid = p.id;

grant select on player_stats to anon, authenticated;
