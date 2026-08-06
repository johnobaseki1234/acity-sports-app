-- ============================================================
-- Phase BX — configurable football half/period length
-- ============================================================
-- Lets an official set how many minutes a regulation period runs for a given
-- match (30-minute women's halves, 40-minute schools games, …). The live clock
-- and every auto-stamped match minute read from this; NULL means the 45' norm.
--
-- Apply in the Supabase SQL Editor (direct DB access is blocked for this
-- project). Safe to re-run: guarded with IF NOT EXISTS + CREATE OR REPLACE.

alter table matches
  add column if not exists period_length_minutes int;

-- Allow the scorer-link "official" role to set the period length, and apply it
-- in the fixed UPDATE (the function whitelists columns explicitly).
create or replace function public.scorer_token_update_match(p_token uuid, p_patch jsonb)
returns public.matches
language plpgsql security definer
as $$
declare
  v_match_id uuid;
  v_role text;
  v_key text;
  v_allowed text[] := array['status', 'current_period', 'started_at', 'period_start_time',
                             'clock_running', 'finished_at', 'home_score', 'away_score',
                             'home_sets', 'away_sets', 'home_timeouts_left', 'away_timeouts_left',
                             'period_length_minutes'];
  v_merged jsonb;
  v_new public.matches;
  v_row public.matches;
begin
  select r.match_id, r.role into v_match_id, v_role from public.scorer_token_resolve(p_token) r;
  if v_match_id is null then
    raise exception 'Invalid or expired scorer link';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any(v_allowed)) then
      raise exception 'Field % cannot be set through a scorer link', v_key;
    end if;
    if v_role <> 'official'
       and not (
         (v_role = 'home' and v_key = 'home_timeouts_left') or
         (v_role = 'away' and v_key = 'away_timeouts_left')
       ) then
      raise exception 'This link cannot change %', v_key;
    end if;
  end loop;

  select to_jsonb(m) || p_patch into v_merged from public.matches m where m.id = v_match_id;
  select * into v_new from jsonb_populate_record(null::public.matches, v_merged);

  update public.matches set
    status                = v_new.status,
    current_period        = v_new.current_period,
    started_at            = v_new.started_at,
    period_start_time     = v_new.period_start_time,
    clock_running         = v_new.clock_running,
    finished_at           = v_new.finished_at,
    home_score            = v_new.home_score,
    away_score            = v_new.away_score,
    home_sets             = v_new.home_sets,
    away_sets             = v_new.away_sets,
    home_timeouts_left    = v_new.home_timeouts_left,
    away_timeouts_left    = v_new.away_timeouts_left,
    period_length_minutes = v_new.period_length_minutes
  where id = v_match_id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.scorer_token_update_match(uuid, jsonb) to anon, authenticated;
