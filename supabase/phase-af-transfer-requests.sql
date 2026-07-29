-- ============================================================
-- FENRIX: Phase AF — Transfer requests, free agency, window control
-- Run via: node scripts/run-sql.mjs supabase/phase-af-transfer-requests.sql
-- Idempotent.
-- ============================================================
-- Actors in this app: coaches are token-authenticated (team_coach_tokens +
-- SECURITY DEFINER RPCs, phase-w) and players have NO accounts. So the flow:
--   coach sends invite (RPC, token) → admin confirms with the player and
--   marks approved/rejected → admin COMPLETES: one atomic function moves the
--   player, clears free agency, and writes the existing transfers ledger.
-- Historical stats stay anchored to player_id — moving team_id never touches
-- match_events, so past box scores are untouched by design.

-- ── 1. Free agency + window flag ────────────────────────────
alter table public.players
  add column if not exists is_free_agent boolean not null default false;

alter table public.site_settings
  add column if not exists transfer_window_open boolean not null default true;

-- ── 2. transfer_requests ────────────────────────────────────
create table if not exists public.transfer_requests (
  id                  uuid primary key default gen_random_uuid(),
  player_id           uuid not null references public.players(id) on delete cascade,
  -- player's team when the request was made; null = they were a free agent
  source_team_id      uuid references public.teams(id) on delete set null,
  destination_team_id uuid not null references public.teams(id) on delete cascade,
  initiated_by        text not null default 'coach' check (initiated_by in ('coach', 'admin')),
  status              text not null default 'pending'
                      check (status in ('pending', 'approved_by_player', 'rejected', 'completed')),
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists transfer_requests_status_idx
  on public.transfer_requests (status, created_at desc);

alter table public.transfer_requests enable row level security;

-- Public read = a transparent "requests board"; writes are admin-only.
-- The coach path never writes directly — it goes through the RPC below.
drop policy if exists "public_read_transfer_requests" on public.transfer_requests;
create policy "public_read_transfer_requests" on public.transfer_requests
  for select using (true);

drop policy if exists "admin_write_transfer_requests" on public.transfer_requests;
create policy "admin_write_transfer_requests" on public.transfer_requests
  for all using (public.is_admin()) with check (public.is_admin());

grant select on public.transfer_requests to anon, authenticated;
grant insert, update, delete on public.transfer_requests to authenticated;

-- ── 3. Coach RPC: send an invite ────────────────────────────
create or replace function public.coach_send_transfer_request(p_token uuid, p_player_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_team_id uuid;
  v_player record;
  v_window_open boolean;
  v_request_id uuid;
begin
  select team_id into v_team_id from team_coach_tokens where token = p_token;
  if v_team_id is null then
    raise exception 'Invalid coach link.';
  end if;

  select coalesce(transfer_window_open, true) into v_window_open from site_settings where id = 1;
  if not v_window_open then
    raise exception 'The transfer window is currently closed.';
  end if;

  select id, team_id, is_free_agent, is_active into v_player
  from players where id = p_player_id;
  if v_player is null or v_player.is_active = false then
    raise exception 'Player not found.';
  end if;
  if v_player.team_id = v_team_id and not v_player.is_free_agent then
    raise exception 'This player is already on your roster.';
  end if;

  if exists (
    select 1 from transfer_requests
    where player_id = p_player_id
      and destination_team_id = v_team_id
      and status in ('pending', 'approved_by_player')
  ) then
    raise exception 'You already have an open request for this player.';
  end if;

  insert into transfer_requests (player_id, source_team_id, destination_team_id, initiated_by)
  values (
    p_player_id,
    case when v_player.is_free_agent then null else v_player.team_id end,
    v_team_id,
    'coach'
  )
  returning id into v_request_id;

  return v_request_id;
end;
$$;

-- ── 4. Coach RPC: track my outgoing requests ────────────────
create or replace function public.coach_list_transfer_requests(p_token uuid)
returns table (
  id uuid,
  player_id uuid,
  player_name text,
  jersey_number int,
  status text,
  created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select tr.id, tr.player_id, p.name, p.jersey_number, tr.status, tr.created_at
  from transfer_requests tr
  join team_coach_tokens tok on tok.team_id = tr.destination_team_id
  join players p on p.id = tr.player_id
  where tok.token = p_token
  order by tr.created_at desc;
$$;

-- ── 5. Admin RPC: atomic completion ─────────────────────────
-- One function = one transaction: roster move + free-agency clear + ledger
-- entry + request stamp all commit or roll back together.
create or replace function public.complete_transfer_request(p_request_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_req record;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  select * into v_req from transfer_requests where id = p_request_id for update;
  if v_req is null then
    raise exception 'Request not found.';
  end if;
  if v_req.status not in ('pending', 'approved_by_player') then
    raise exception 'Only pending or player-approved requests can be completed (this one is %).', v_req.status;
  end if;

  update players
  set team_id = v_req.destination_team_id,
      is_free_agent = false
  where id = v_req.player_id;

  insert into transfers (player_id, from_team_id, to_team_id, transfer_type, transfer_date, notes)
  values (
    v_req.player_id,
    v_req.source_team_id,
    v_req.destination_team_id,
    case when v_req.source_team_id is null then 'free' else 'permanent' end,
    current_date,
    'Completed via transfer request'
  );

  update transfer_requests
  set status = 'completed', updated_at = now()
  where id = p_request_id;
end;
$$;

grant execute on function public.coach_send_transfer_request(uuid, uuid) to anon, authenticated;
grant execute on function public.coach_list_transfer_requests(uuid) to anon, authenticated;
grant execute on function public.complete_transfer_request(uuid) to authenticated;

-- Verify
select
  (select count(*) from public.transfer_requests) as requests,
  (select transfer_window_open from public.site_settings where id = 1) as window_open,
  (select count(*) from public.players where is_free_agent) as free_agents;
