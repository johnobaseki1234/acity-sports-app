-- ============================================================
-- FENRIX: Phase AE — "Bring Fenrix to your school" lead capture
-- Run via: node scripts/run-sql.mjs supabase/phase-ae-demo-requests.sql
-- Idempotent.
-- ============================================================
-- Public write (the nav drawer's demo-request form, no auth required),
-- admin-only read — a real inbox, not a form that goes nowhere.

create table if not exists public.demo_requests (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  school_email text not null,
  role         text not null check (role in ('coach', 'director', 'student', 'other')),
  message      text,
  created_at   timestamptz not null default now()
);

alter table public.demo_requests enable row level security;

drop policy if exists "public_insert_demo_requests" on public.demo_requests;
create policy "public_insert_demo_requests" on public.demo_requests
  for insert with check (true);

drop policy if exists "admin_read_demo_requests" on public.demo_requests;
create policy "admin_read_demo_requests" on public.demo_requests
  for select using (public.is_admin());

grant insert on public.demo_requests to anon, authenticated;
grant select on public.demo_requests to authenticated;

select count(*) as existing_requests from public.demo_requests;
