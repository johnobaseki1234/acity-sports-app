-- ============================================================
-- FENRIX: Phase BB — Basketball best-of-N playoff SERIES
-- Run via: node scripts/run-sql.mjs supabase/phase-bb-basketball-playoff-series.sql
-- Idempotent.
-- ============================================================
-- A basketball playoff matchup is a SERIES (best of 1/3/5/7), not a single
-- game. Each game is a real `matches` row linked via matches.playoff_series_id,
-- so the existing scorer console / public match page work unchanged. Exactly
-- one series per bracket node (tournament_nodes) — the node tree still provides
-- structure + parent pointers; the series carries the running record.
--
-- Series wins / status / winner are ALWAYS recomputed from the finished games
-- by trigger — never hardcoded — so a corrected, reversed, or deleted game
-- recalculates the record, the series winner, and bracket advancement.
--
-- Basketball only. Football / volleyball / standalone brackets keep the legacy
-- single-match model (advance_bracket_winner on tournament_nodes.match_id),
-- which is untouched: series games leave tournament_nodes.match_id NULL, so
-- that trigger never sees them.

-- ── Series table ────────────────────────────────────────────
create table if not exists public.playoff_series (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null references public.seasons(id) on delete cascade,
  node_id        uuid not null references public.tournament_nodes(id) on delete cascade,
  round_number   int  not null check (round_number >= 1),
  "position"     int  not null check ("position" >= 0),
  best_of        int  not null check (best_of in (1, 3, 5, 7)),
  -- ceil(best_of / 2): 1→1, 3→2, 5→3, 7→4
  required_wins  int  generated always as (best_of / 2 + 1) stored,
  team_a_id      uuid references public.teams(id) on delete set null,
  team_b_id      uuid references public.teams(id) on delete set null,
  seed_a         int,
  seed_b         int,
  team_a_wins    int  not null default 0,
  team_b_wins    int  not null default 0,
  winner_team_id uuid references public.teams(id) on delete set null,
  status         text not null default 'pending' check (status in ('pending', 'in_progress', 'complete')),
  created_at     timestamptz not null default now(),
  unique (node_id)
);

create index if not exists idx_playoff_series_season on public.playoff_series (season_id);
create index if not exists idx_playoff_series_node   on public.playoff_series (node_id);

-- Now (re)add the FK column on matches, once the table certainly exists.
alter table public.matches
  add column if not exists playoff_series_id uuid references public.playoff_series(id) on delete set null;
alter table public.matches
  add column if not exists series_game_number int;

create index if not exists idx_matches_playoff_series
  on public.matches (playoff_series_id) where playoff_series_id is not null;

-- ── RLS: public read, admin write (house pattern) ───────────
alter table public.playoff_series enable row level security;

drop policy if exists "public_read_playoff_series" on public.playoff_series;
create policy "public_read_playoff_series" on public.playoff_series
  for select using (true);

drop policy if exists "admin_write_playoff_series" on public.playoff_series;
create policy "admin_write_playoff_series" on public.playoff_series
  for all using (public.is_admin()) with check (public.is_admin());

grant select on public.playoff_series to anon;
grant select, insert, update, delete on public.playoff_series to authenticated;

-- ── Recompute one series from its finished games ────────────
-- Tallies wins from finished games (home/away can alternate across games, so
-- attribution compares each game's actual home/away to the series' team_a/b),
-- sets the winner once a side reaches required_wins, and propagates that winner
-- (or NULL on a reversal) into the parent series' feeding slot. SECURITY
-- DEFINER so a non-admin scorer finishing a game can drive the recompute.
create or replace function public.recompute_playoff_series(p_series_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s          record;
  a_wins     int;
  b_wins     int;
  win_team   uuid;
  win_seed   int;
  new_status text;
  node       record;
  parent_id  uuid;
begin
  select * into s from playoff_series where id = p_series_id;
  if s is null then return; end if;

  select
    count(*) filter (where
      (m.home_team_id = s.team_a_id and coalesce(m.home_score,0) > coalesce(m.away_score,0)) or
      (m.away_team_id = s.team_a_id and coalesce(m.away_score,0) > coalesce(m.home_score,0))),
    count(*) filter (where
      (m.home_team_id = s.team_b_id and coalesce(m.home_score,0) > coalesce(m.away_score,0)) or
      (m.away_team_id = s.team_b_id and coalesce(m.away_score,0) > coalesce(m.home_score,0)))
  into a_wins, b_wins
  from matches m
  where m.playoff_series_id = p_series_id and m.status = 'finished';

  if s.team_a_id is not null and a_wins >= s.required_wins then
    win_team := s.team_a_id;
  elsif s.team_b_id is not null and b_wins >= s.required_wins then
    win_team := s.team_b_id;
  else
    win_team := null;
  end if;

  if win_team is not null then
    new_status := 'complete';
  elsif s.team_a_id is not null and s.team_b_id is not null then
    new_status := 'in_progress';
  else
    new_status := 'pending';
  end if;

  update playoff_series
    set team_a_wins = a_wins,
        team_b_wins = b_wins,
        winner_team_id = win_team,
        status = new_status
    where id = p_series_id;

  -- Feed the winner (or NULL) into the parent series slot.
  select * into node from tournament_nodes where id = s.node_id;
  if node is null or node.parent_node_id is null then return; end if;

  select ps.id into parent_id from playoff_series ps where ps.node_id = node.parent_node_id;
  if parent_id is null then return; end if;

  win_seed := case when win_team = s.team_a_id then s.seed_a
                   when win_team = s.team_b_id then s.seed_b
                   else null end;

  -- Even child position feeds the parent's slot A, odd feeds slot B.
  if s."position" % 2 = 0 then
    update playoff_series set team_a_id = win_team, seed_a = win_seed where id = parent_id;
  else
    update playoff_series set team_b_id = win_team, seed_b = win_seed where id = parent_id;
  end if;
end;
$$;

-- Recompute a series and every ancestor up the tree, so a completed series (or
-- a reversal that un-completes one) refreshes the whole advancement path.
create or replace function public.recompute_series_and_ancestors(p_series_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  cur   uuid := p_series_id;
  nxt   uuid;
  guard int := 0;
begin
  while cur is not null and guard < 20 loop
    perform public.recompute_playoff_series(cur);
    select ps2.id into nxt
    from playoff_series ps1
    join tournament_nodes tn on tn.id = ps1.node_id
    join playoff_series ps2 on ps2.node_id = tn.parent_node_id
    where ps1.id = cur;
    cur := nxt;
    nxt := null;
    guard := guard + 1;
  end loop;
end;
$$;

-- ── Trigger: any change to a series game recomputes the series ──
-- Fires on insert/delete and on status/score/link changes — including the
-- score rewrites that the match_events ledger trigger performs on a finished
-- game (correction / void), which the legacy status-only bracket trigger
-- misses. So series records stay correct through corrections and reversals.
create or replace function public.on_series_game_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
begin
  sid := coalesce(new.playoff_series_id, old.playoff_series_id);
  if sid is not null then
    perform public.recompute_series_and_ancestors(sid);
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_series_game_change on public.matches;
create trigger trg_series_game_change
  after insert or delete or update of status, home_score, away_score, playoff_series_id
  on public.matches
  for each row execute function public.on_series_game_change();

-- Verify
select count(*) as series_count from public.playoff_series;
