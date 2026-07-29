-- ============================================================
-- FENRIX: Phase AC — Homepage promo settings (countdown + featured flyer)
-- Run via: node scripts/run-sql.mjs supabase/phase-ac-site-settings.sql
-- Idempotent.
-- ============================================================
-- Single-row config table driving the homepage promo surfaces:
--   * Countdown banner — is_countdown_active + countdown_target_time + label
--   * Featured tournament flyer — deep-links to /tournaments/[id]
-- One row enforced via a check-constrained primary key (id = 1).

create table if not exists public.site_settings (
  id                     smallint primary key default 1 check (id = 1),
  is_countdown_active    boolean not null default false,
  countdown_target_time  timestamptz,
  countdown_label        text not null default 'Tournament kickoff in',
  -- The tournament (season) the homepage flyer deep-links to; null = no flyer.
  featured_tournament_id uuid references public.seasons(id) on delete set null,
  flyer_image_url        text,
  flyer_title            text,
  updated_at             timestamptz not null default now()
);

-- Seed the singleton row so admin updates are always an UPDATE, never a race.
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

alter table public.site_settings enable row level security;

drop policy if exists "public_read_site_settings" on public.site_settings;
create policy "public_read_site_settings" on public.site_settings
  for select using (true);

drop policy if exists "admin_write_site_settings" on public.site_settings;
create policy "admin_write_site_settings" on public.site_settings
  for all using (public.is_admin()) with check (public.is_admin());

grant select on public.site_settings to anon;
grant select, insert, update on public.site_settings to authenticated;

-- Verify
select id, is_countdown_active, countdown_label from public.site_settings;
