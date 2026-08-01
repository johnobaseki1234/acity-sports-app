-- ============================================================
-- !! SUPERSEDED — DO NOT RUN AGAINST PRODUCTION !!
--
-- This file creates a `Dev write schools` policy with `using (true)` and
-- grants schools writes to `anon`. That makes the schools table publicly
-- writable by any visitor. It was a dev-mode unblock, never a production fix.
--
-- The production policy for schools lives in supabase/phase-f-auth-rls.sql
-- (public read, admin write); supabase/phase-bm-production-hardening.sql
-- revokes what this file grants.
-- ============================================================

-- VANGUARD — Fix schools table grants + RLS for dev mode
-- Run in Supabase SQL Editor if adding universities from admin is blocked.
-- Safe to re-run (idempotent).

-- Ensure the schools table exists (in case network-provisioning-setup.sql wasn't run)
create table if not exists schools (
  id            uuid primary key default uuid_generate_v4(),
  name          text not null,
  short_name    text not null,
  slug          text unique not null,
  primary_color text not null default '#CCFF00',
  created_at    timestamptz default now()
);

-- Enable RLS
alter table schools enable row level security;

-- Re-apply policies
drop policy if exists "Public read schools" on schools;
create policy "Public read schools" on schools for select using (true);

drop policy if exists "Dev write schools" on schools;
create policy "Dev write schools" on schools for all using (true) with check (true);

-- Re-apply grants
grant select, insert, update, delete on schools to anon, authenticated, service_role;

-- Ensure default seasons column exists
alter table seasons add column if not exists school_id uuid references schools(id) on delete set null;
grant select, insert, update, delete on seasons to anon, authenticated;

-- Verify: list schools
select id, name, short_name, slug, primary_color from schools order by name;
