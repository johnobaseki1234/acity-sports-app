-- Phase BS: admin-pinned homepage marquee match.
-- Lets an admin override which match leads Home's banner when more than one
-- game is live/scheduled today, instead of always auto-picking by kickoff time.
-- Run this in the Supabase SQL Editor.

alter table site_settings
  add column if not exists featured_match_id uuid references matches(id) on delete set null;
