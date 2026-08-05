-- ============================================================
-- FENRIX: Phase BU — Volleyball score-cascade (Medium audit M11)
-- Run in: Supabase Dashboard -> SQL Editor
-- ============================================================
-- update_match_score() (phase-i) short-circuits for volleyball — the ledger
-- is authoritative for football/basketball (voiding a goal recomputes the
-- score automatically) but volleyball's home_score/away_score/home_sets/
-- away_sets have only ever been written directly by the client in
-- VolleyballScorerConsole's endSet(). resetTeam voiding a volleyball team's
-- events therefore leaves stale set/match scores behind — the one sport
-- whose ledger doesn't self-heal.
--
-- This extends the same trigger to volleyball using the exact rules in
-- src/lib/volleyball/scoring.ts: a set only counts once it has a non-voided
-- set_end event for that period; its final score is the tally of non-voided
-- details->>'point_to' events in that period; sets won (home_score/
-- away_score) is the count of completed sets each side actually won.
--
-- Deliberately NOT touched: status, current_period, clock_running,
-- period_start_time. Whether a set/match has "ended" is a scorer workflow
-- decision (the console prompts to confirm ending a set short of 25/15), not
-- something derivable purely from the point tally — so those fields stay
-- client-owned, same as before. Only the score/sets columns become
-- ledger-derived, matching football/basketball's contract.
-- ============================================================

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
  v_home_sets int[];
  v_away_sets int[];
  v_home_sets_won int := 0;
  v_away_sets_won int := 0;
begin
  select m.home_team_id, m.away_team_id, s.scoring_rules, s.slug
    into home_id, away_id, sport_rules, sport_slug
    from matches m
    join seasons se on se.id = m.season_id
    join sports s on s.id = se.sport_id
    where m.id = m_id;

  if sport_slug = 'volleyball' then
    -- One row per period that has reached a non-voided set_end, with that
    -- set's final home/away point tally — mirrors computeSetScore() exactly.
    select
      coalesce(array_agg(set_home order by period), '{}'),
      coalesce(array_agg(set_away order by period), '{}'),
      coalesce(count(*) filter (where set_home > set_away), 0),
      coalesce(count(*) filter (where set_away > set_home), 0)
    into v_home_sets, v_away_sets, v_home_sets_won, v_away_sets_won
    from (
      select
        me.period,
        count(*) filter (
          where me.voided_at is null and (me.details->>'point_to') = 'home'
        ) as set_home,
        count(*) filter (
          where me.voided_at is null and (me.details->>'point_to') = 'away'
        ) as set_away
      from match_events me
      where me.match_id = m_id
      group by me.period
      -- only periods that have actually been closed out
      having exists (
        select 1 from match_events se
        where se.match_id = m_id
          and se.period = me.period
          and se.event_type = 'set_end'
          and se.voided_at is null
      )
    ) completed_sets;

    update matches
      set home_score = v_home_sets_won,
          away_score = v_away_sets_won,
          home_sets  = v_home_sets,
          away_sets  = v_away_sets
      where id = m_id;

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

-- Trigger definition itself is unchanged (still fires after insert/update/
-- delete on match_events) — only the function body above changed, so no
-- drop/recreate of the trigger is needed. Re-stated here for completeness /
-- idempotency in case this file is ever run standalone.
drop trigger if exists trg_update_match_score on match_events;
create trigger trg_update_match_score
  after insert or delete or update on match_events
  for each row execute function update_match_score();
