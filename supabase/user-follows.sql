-- Follow/star system: players and teams a visitor cares about, backed by
-- Supabase instead of localStorage-only, so it can drive personalised push
-- notifications and a future "my follows" profile page.
--
-- There is no fan-facing login system yet (only Scorer/Admin auth, and
-- anonymous Supabase auth is disabled at the project level — confirmed via
-- /auth/v1/signup returning "anonymous_provider_disabled"). Rather than
-- build a full sign-up flow, `user_id` holds a random UUID minted once per
-- browser (src/lib/utils/visitorId.ts) and persisted in localStorage — or a
-- real auth.users id, if a Scorer/Admin follows something while logged in.
-- It is NOT a foreign key to auth.users because anonymous visitor ids don't
-- exist there.
--
-- Security note: RLS below can't cryptographically verify a caller owns a
-- given user_id (no auth session backs anonymous visitor ids). Follow data
-- is low-sensitivity (a public-ish preference list, not private messages),
-- and visitor ids are unguessable random UUIDs, so this is an accepted
-- trade-off — tighten once real fan accounts exist.

create table if not exists public.user_follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  entity_type text not null check (entity_type in ('player', 'team')),
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, entity_type, entity_id)
);

create index if not exists user_follows_user_id_idx on public.user_follows (user_id);
create index if not exists user_follows_entity_idx on public.user_follows (entity_type, entity_id);

alter table public.user_follows enable row level security;

drop policy if exists "user_follows_select" on public.user_follows;
create policy "user_follows_select" on public.user_follows
  for select
  using (true);

drop policy if exists "user_follows_insert" on public.user_follows;
create policy "user_follows_insert" on public.user_follows
  for insert
  with check (true);

drop policy if exists "user_follows_delete" on public.user_follows;
create policy "user_follows_delete" on public.user_follows
  for delete
  using (true);

grant select, insert, delete on public.user_follows to anon, authenticated;
