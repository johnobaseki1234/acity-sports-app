-- ============================================================
-- FENRIX: Phase AA — Tournament bracket nodes + winner progression
-- Run via: node scripts/run-sql.mjs supabase/phase-aa-tournament-brackets.sql
-- Idempotent.
-- ============================================================
-- Single-elimination bracket structure. A "tournament" is a season (this app
-- has no separate leagues table — season = league/tournament), so nodes hang
-- off season_id. Nodes are the bracket TREE; real playable fixtures stay in
-- the matches table and are linked via match_id once both slots are known,
-- so the existing scorer console / public match pages work unchanged.

create table if not exists public.tournament_nodes (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null references public.seasons(id) on delete cascade,
  -- 1 = first round (QF in an 8-bracket), higher = later; max round = final.
  round_number   int  not null check (round_number >= 1),
  -- vertical slot within the round (0-based, top to bottom on the tree UI)
  "position"     int  not null check ("position" >= 0),
  -- null until the feeding matches resolve
  team_a_id      uuid references public.teams(id) on delete set null,
  team_b_id      uuid references public.teams(id) on delete set null,
  -- starting seeds, kept for display (null on later-round placeholder slots)
  seed_a         int,
  seed_b         int,
  -- the next-round node the winner advances into (null for the final)
  parent_node_id uuid references public.tournament_nodes(id) on delete cascade,
  -- the real fixture for this matchup, created once both teams are known
  match_id       uuid references public.matches(id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (season_id, round_number, "position")
);

create index if not exists idx_tournament_nodes_season on public.tournament_nodes (season_id);
create index if not exists idx_tournament_nodes_match  on public.tournament_nodes (match_id) where match_id is not null;

-- ── RLS: public read, admin write (house pattern) ───────────
alter table public.tournament_nodes enable row level security;

drop policy if exists "public_read_tournament_nodes" on public.tournament_nodes;
create policy "public_read_tournament_nodes" on public.tournament_nodes
  for select using (true);

drop policy if exists "admin_write_tournament_nodes" on public.tournament_nodes;
create policy "admin_write_tournament_nodes" on public.tournament_nodes
  for all using (public.is_admin()) with check (public.is_admin());

grant select on public.tournament_nodes to anon;
grant select, insert, update, delete on public.tournament_nodes to authenticated;

-- ── Winner progression ──────────────────────────────────────
-- When a bracket-linked match finishes, write the winner into the parent
-- node's open slot. Child position decides the slot: even positions feed
-- team_a, odd positions feed team_b. SECURITY DEFINER so the scorer who
-- finishes the match can advance the bracket despite admin-only node RLS.
-- Draws advance nobody (knockout games shouldn't end level — the admin
-- resolves those by correcting the score and re-finishing).
create or replace function public.advance_bracket_winner()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  node record;
  winner uuid;
  winner_seed int;
begin
  if new.status <> 'finished' then
    return new;
  end if;

  select * into node from tournament_nodes where match_id = new.id;
  if node is null or node.parent_node_id is null then
    return new;
  end if;

  if coalesce(new.home_score, 0) > coalesce(new.away_score, 0) then
    winner := new.home_team_id;
  elsif coalesce(new.away_score, 0) > coalesce(new.home_score, 0) then
    winner := new.away_team_id;
  else
    return new; -- draw: no automatic progression
  end if;

  winner_seed := case when winner = node.team_a_id then node.seed_a else node.seed_b end;

  -- Re-finishing after a score correction overwrites the slot (idempotent).
  if node."position" % 2 = 0 then
    update tournament_nodes
      set team_a_id = winner, seed_a = winner_seed
      where id = node.parent_node_id;
  else
    update tournament_nodes
      set team_b_id = winner, seed_b = winner_seed
      where id = node.parent_node_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_advance_bracket_winner on public.matches;
create trigger trg_advance_bracket_winner
  after update of status on public.matches
  for each row execute function public.advance_bracket_winner();

-- Verify
select count(*) as node_count from public.tournament_nodes;
