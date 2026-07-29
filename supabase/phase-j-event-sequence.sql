-- ============================================================
-- FENRIX: Phase J — Monotonic per-match event sequence
-- Run in Supabase SQL Editor (or scripts/run-sql.mjs). Idempotent.
-- ============================================================
-- Gives every match_events row a gap-free, monotonic `sequence` scoped to its
-- match. This is the top ordering authority in reconciliation.ts, making the
-- chronological ledger deterministic across devices with drifting clocks and
-- out-of-order realtime/offline delivery.
--
-- Race-safety: a naive max(sequence)+1 collides under concurrent inserts from
-- the 3-device split. Instead an atomic per-match counter row is upserted, so
-- concurrent inserts serialize on that single row and never share a number.
-- ============================================================

alter table match_events add column if not exists sequence bigint;

create table if not exists match_event_sequences (
  match_id uuid primary key references matches(id) on delete cascade,
  last_seq bigint not null default 0
);

-- Assign the next per-match sequence on insert (SECURITY DEFINER so the
-- counter table needs no direct grants to authenticated/scorer roles).
create or replace function assign_match_event_sequence()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.sequence is null then
    insert into match_event_sequences (match_id, last_seq)
    values (new.match_id, 1)
    on conflict (match_id)
      do update set last_seq = match_event_sequences.last_seq + 1
    returning last_seq into new.sequence;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_match_event_sequence on match_events;
create trigger trg_assign_match_event_sequence
  before insert on match_events
  for each row execute function assign_match_event_sequence();

-- ── Backfill existing rows (order within each match by commit time) ──
with ordered as (
  select id, row_number() over (partition by match_id order by created_at, id) as rn
  from match_events
)
update match_events me
set sequence = o.rn
from ordered o
where o.id = me.id and me.sequence is null;

-- Seed the counters so future inserts continue from the backfilled max.
insert into match_event_sequences (match_id, last_seq)
select match_id, max(sequence) from match_events group by match_id
on conflict (match_id) do update set last_seq = excluded.last_seq;

create index if not exists idx_match_events_seq on match_events (match_id, sequence);

-- ── Verify: no NULLs, no per-match duplicates ──────────────
select
  (select count(*) from match_events where sequence is null) as null_sequences,
  (select count(*) from (
     select match_id, sequence, count(*) c
     from match_events group by match_id, sequence having count(*) > 1
   ) dups) as duplicate_sequences;
