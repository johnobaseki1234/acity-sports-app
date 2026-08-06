-- ============================================================
-- FENRIX: Phase BY — Card-accumulation suspensions + finished-match lock
-- Run in: Supabase Dashboard -> SQL Editor
-- Run AFTER supabase/_apply-all-pending.sql (this depends on can_score_match,
-- can_amend_match and admin_audit_log from phase-bn, and player_stats/
-- scoring conventions from phase-bw).
-- ============================================================
-- Two independent Critical audit findings, bundled because both are DDL:
--
--   C3 — no card-accumulation suspension system existed anywhere. Players
--   could collect unlimited yellow cards with zero enforcement.
--
--   C6 — once phase-bn's tightened can_score_match() lands, scorers
--   (including System_Admin) can no longer write match_events for a
--   FINISHED match — correct, but it leaves two gaps closed here:
--     1. deleteMatchCompletely() clears match_events with the caller's own
--        RLS-scoped client (not service-role), so deleting a FINISHED match
--        would start silently failing to clear its events. Fixed by OR-ing
--        the existing (and previously unwired) can_amend_match() into the
--        delete policy.
--     2. There was no sanctioned path to correct a mistake discovered after
--        a match ends. Fixed with a service-role, audit-logged "reopen
--        match" action (src/app/admin/matches/actions.ts) that flips status
--        back to live — the existing can_score_match()-gated scoring UI then
--        works unchanged, and the admin re-finishes the match when done.
-- ============================================================


-- ============================================================
-- PART 1 — Card-accumulation suspensions (C3)
-- ============================================================

-- Per-season thresholds, following the same "extra JSONB column on seasons"
-- convention as standings_config / squad_size — nullable, defaults applied
-- in code (and in the trigger below) when absent.
alter table public.seasons
  add column if not exists disciplinary_config jsonb;

comment on column public.seasons.disciplinary_config is
  'Optional per-season card-accumulation thresholds: {"yellow_card_threshold": 5, "yellow_card_ban_length": 1, "red_card_ban_length": 1}. Missing/null falls back to those defaults.';

create table if not exists public.player_suspensions (
  id                   uuid        primary key default gen_random_uuid(),
  player_id            uuid        not null references public.players(id) on delete cascade,
  season_id            uuid        not null references public.seasons(id) on delete cascade,
  reason               text        not null check (reason in ('accumulation', 'red_card')),
  matches_banned       int         not null default 1,
  matches_served       int         not null default 0,
  triggered_by_event_id uuid       references public.match_events(id) on delete set null,
  created_at           timestamptz not null default now(),
  cleared_at           timestamptz
);

create index if not exists idx_player_suspensions_player on public.player_suspensions (player_id);
create index if not exists idx_player_suspensions_active on public.player_suspensions (player_id) where cleared_at is null;

alter table public.player_suspensions enable row level security;

-- Public read (squad pages / lineup builders need to know who's out), but no
-- direct write grant at all — every write is either the SECURITY DEFINER
-- trigger below or the audit-logged admin clear action.
drop policy if exists "public_read_suspensions" on public.player_suspensions;
create policy "public_read_suspensions" on public.player_suspensions
  for select using (true);

grant select on public.player_suspensions to anon, authenticated;


-- ── 1a. Card ledger -> suspension ────────────────────────────
-- Fires after any yellow_card/red_card insert (or a voided one being
-- restored). A straight red is an immediate ban; yellows accumulate and bite
-- every Nth booking. Voiding a card that already triggered a suspension does
-- NOT auto-retract it — a wrongly-issued card is an admin decision to
-- reverse (via the clear action below), not something safe to infer purely
-- from a void.
create or replace function public.evaluate_card_suspension()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_season_id     uuid;
  v_config        jsonb;
  v_yellow_thresh int;
  v_yellow_ban    int;
  v_red_ban       int;
  v_yellow_count  int;
begin
  if new.player_id is null or new.event_type not in ('yellow_card', 'red_card') then
    return new;
  end if;

  if TG_OP = 'UPDATE' then
    -- Only re-evaluate on a restore (voided_at: not null -> null). A fresh
    -- void, or any other field-only update, does not re-trigger.
    if not (old.voided_at is not null and new.voided_at is null) then
      return new;
    end if;
  elsif new.voided_at is not null then
    return new;
  end if;

  select m.season_id into v_season_id from public.matches m where m.id = new.match_id;
  if v_season_id is null then
    return new;
  end if;

  select se.disciplinary_config into v_config from public.seasons se where se.id = v_season_id;
  v_yellow_thresh := coalesce((v_config->>'yellow_card_threshold')::int, 5);
  v_yellow_ban    := coalesce((v_config->>'yellow_card_ban_length')::int, 1);
  v_red_ban       := coalesce((v_config->>'red_card_ban_length')::int, 1);

  if new.event_type = 'red_card' then
    if not exists (select 1 from public.player_suspensions where triggered_by_event_id = new.id) then
      insert into public.player_suspensions (player_id, season_id, reason, matches_banned, triggered_by_event_id)
      values (new.player_id, v_season_id, 'red_card', greatest(v_red_ban, 1), new.id);
    end if;
    return new;
  end if;

  -- yellow_card: count every non-voided yellow this player has picked up in
  -- this season (across matches), then ban when the count lands exactly on
  -- a threshold multiple.
  select count(*) into v_yellow_count
  from public.match_events me
  join public.matches m on m.id = me.match_id
  where me.player_id = new.player_id
    and me.event_type = 'yellow_card'
    and me.voided_at is null
    and m.season_id = v_season_id;

  if v_yellow_thresh > 0 and v_yellow_count > 0 and v_yellow_count % v_yellow_thresh = 0 then
    if not exists (select 1 from public.player_suspensions where triggered_by_event_id = new.id) then
      insert into public.player_suspensions (player_id, season_id, reason, matches_banned, triggered_by_event_id)
      values (new.player_id, v_season_id, 'accumulation', greatest(v_yellow_ban, 1), new.id);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_evaluate_card_suspension on public.match_events;
create trigger trg_evaluate_card_suspension
  after insert or update on public.match_events
  for each row execute function public.evaluate_card_suspension();


-- ── 1b. Serving the ban ──────────────────────────────────────
-- A suspension is "served" by the player's team playing (and finishing) a
-- non-friendly match while the ban is active — the player doesn't have to
-- have been in the squad; missing the fixture entirely is the point.
create or replace function public.consume_suspensions_on_finish()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'finished'
     and (old.status is distinct from 'finished')
     and coalesce(new.match_type, 'league') <> 'friendly' then
    update public.player_suspensions ps
      set matches_served = ps.matches_served + 1,
          cleared_at = case when ps.matches_served + 1 >= ps.matches_banned then now() else null end
    from public.players p
    where ps.player_id = p.id
      and (p.team_id = new.home_team_id or p.team_id = new.away_team_id)
      and ps.season_id = new.season_id
      and ps.cleared_at is null
      and ps.matches_served < ps.matches_banned;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_consume_suspensions_on_finish on public.matches;
create trigger trg_consume_suspensions_on_finish
  after update of status on public.matches
  for each row execute function public.consume_suspensions_on_finish();


-- ── 1c. Enforcement — block a suspended player from ANY lineup ──
-- Fires for both write paths into match_lineups: the admin's direct client
-- insert (LineupBuilder.tsx) and the coach's SECURITY DEFINER RPC
-- (coach_save_lineup) — a table trigger is the one place that covers both,
-- since triggers still fire inside a SECURITY DEFINER function body.
create or replace function public.check_player_not_suspended()
returns trigger language plpgsql set search_path = public as $$
begin
  if exists (
    select 1 from public.player_suspensions ps
    where ps.player_id = new.player_id
      and ps.cleared_at is null
      and ps.matches_served < ps.matches_banned
  ) then
    raise exception 'Player is serving a card-accumulation suspension and cannot be named in a lineup';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_player_not_suspended on public.match_lineups;
create trigger trg_check_player_not_suspended
  before insert or update on public.match_lineups
  for each row execute function public.check_player_not_suspended();


-- ============================================================
-- PART 2 — Finished-match write-lock follow-through (C6)
-- ============================================================

-- deleteMatchCompletely() runs with the CALLER's RLS-scoped client, not
-- service-role, and is the standard way to remove a finished/duplicate/test
-- match. Once phase-bn's can_score_match() excludes 'finished', this policy
-- alone would silently block admins from clearing that match's events. OR
-- in can_amend_match() (System_Admin only, already defined by phase-bn but
-- previously wired nowhere) so the admin-only override door actually opens.
drop policy if exists "scorer_delete_events" on public.match_events;
create policy "scorer_delete_events" on public.match_events
  for delete using (public.can_score_match(match_id) or public.can_amend_match(match_id));

select 'phase-by applied' as status;

-- ============================================================
-- VERIFY
-- ============================================================
select
  (select count(*) from information_schema.tables where table_name = 'player_suspensions') as suspensions_table_exists,
  (select count(*) from information_schema.columns where table_name = 'seasons' and column_name = 'disciplinary_config') as disciplinary_config_exists,
  (select count(*) from pg_trigger where tgname = 'trg_evaluate_card_suspension') as card_trigger_exists,
  (select count(*) from pg_trigger where tgname = 'trg_consume_suspensions_on_finish') as consume_trigger_exists,
  (select count(*) from pg_trigger where tgname = 'trg_check_player_not_suspended') as lineup_guard_exists;
