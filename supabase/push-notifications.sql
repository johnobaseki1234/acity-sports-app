-- Push subscription storage for Web Push (VAPID). Keyed by the same visitor
-- id used for user_follows (src/lib/utils/visitorId.ts) — no fan login
-- system, so subscriptions are matched to follows via that id at send time.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Same low-sensitivity trade-off as user_follows: no auth session backs the
-- visitor id, so RLS can't verify ownership cryptographically. A push
-- endpoint URL is itself an unguessable capability token, so this is an
-- acceptable posture for a college sports app.
drop policy if exists "push_subscriptions_select" on public.push_subscriptions;
create policy "push_subscriptions_select" on public.push_subscriptions
  for select
  using (true);

drop policy if exists "push_subscriptions_insert" on public.push_subscriptions;
create policy "push_subscriptions_insert" on public.push_subscriptions
  for insert
  with check (true);

drop policy if exists "push_subscriptions_update" on public.push_subscriptions;
create policy "push_subscriptions_update" on public.push_subscriptions
  for update
  using (true);

drop policy if exists "push_subscriptions_delete" on public.push_subscriptions;
create policy "push_subscriptions_delete" on public.push_subscriptions
  for delete
  using (true);

grant select, insert, update, delete on public.push_subscriptions to anon, authenticated;

-- service_role needs explicit grants too (bypasses RLS but not GRANTs) — the
-- notification-sending API routes read this table with the service key.
grant select, delete on public.push_subscriptions to service_role;
