-- Phase P: Own-goal scoring fix
--
-- The score-cascade trigger (phase-i) summed every scoring event by its own
-- team_id — correct for goals, but an own_goal is logged against the team
-- whose player put it in their own net, and that team must NOT get the point.
-- The opponent does. This recomputes home/away totals with own_goal flipped
-- to the opposite side; every other event type is unaffected.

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
    coalesce(sum(case
      when me.event_type = 'own_goal' and me.team_id = away_id then (sport_rules->>me.event_type)::int
      when me.event_type <> 'own_goal' and me.team_id = home_id then (sport_rules->>me.event_type)::int
      else 0
    end), 0),
    coalesce(sum(case
      when me.event_type = 'own_goal' and me.team_id = home_id then (sport_rules->>me.event_type)::int
      when me.event_type <> 'own_goal' and me.team_id = away_id then (sport_rules->>me.event_type)::int
      else 0
    end), 0)
  into new_home, new_away
  from match_events me
  where me.match_id = m_id
    and me.voided_at is null
    and (sport_rules->>me.event_type) is not null;

  update matches set home_score = new_home, away_score = new_away
  where id = m_id;

  return coalesce(new, old);
end;
$$;

-- Trigger definition is unchanged (still fires on insert/delete/update),
-- but re-run it here so this file is a complete, standalone re-apply of the
-- scoring path if the function body above is ever revisited.
drop trigger if exists trg_update_match_score on match_events;
create trigger trg_update_match_score
  after insert or delete or update on match_events
  for each row execute function update_match_score();

-- Backfill: recompute every football match's score directly (set-based, one
-- pass) now that own goals flip sides — any match with a logged own_goal
-- before this fix has the wrong score baked into matches.home/away_score.
with totals as (
  select
    m.id as match_id,
    coalesce(sum(case
      when me.event_type = 'own_goal' and me.team_id = m.away_team_id then (s.scoring_rules->>me.event_type)::int
      when me.event_type <> 'own_goal' and me.team_id = m.home_team_id then (s.scoring_rules->>me.event_type)::int
      else 0
    end), 0) as new_home,
    coalesce(sum(case
      when me.event_type = 'own_goal' and me.team_id = m.home_team_id then (s.scoring_rules->>me.event_type)::int
      when me.event_type <> 'own_goal' and me.team_id = m.away_team_id then (s.scoring_rules->>me.event_type)::int
      else 0
    end), 0) as new_away
  from matches m
  join seasons se on se.id = m.season_id
  join sports s on s.id = se.sport_id
  left join match_events me
    on me.match_id = m.id
    and me.voided_at is null
    and (s.scoring_rules->>me.event_type) is not null
  where s.slug = 'football'
  group by m.id
)
update matches m
set home_score = totals.new_home, away_score = totals.new_away
from totals
where totals.match_id = m.id
  and (m.home_score is distinct from totals.new_home or m.away_score is distinct from totals.new_away);
