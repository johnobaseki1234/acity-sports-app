-- Phase CB — forfeit / walkover mechanism (audit H4)
--
-- A cancelled match (no-show, withdrawal) was simply excluded from standings
-- with no way to award the points to the opponent — an admin had to fake a
-- normal finished match to do it. This adds the two columns needed to record
-- a forfeit as what it actually is, distinct from a played result, so the
-- match card/detail can badge it honestly instead of showing a fabricated
-- scoreline as if it were played.
--
-- Apply via the Supabase SQL Editor (direct Postgres access is blocked).

alter table matches add column if not exists is_forfeit boolean not null default false;
alter table matches add column if not exists forfeit_reason text;

comment on column matches.is_forfeit is 'True when this finished match''s result was awarded by forfeit/walkover rather than played (audit H4).';
comment on column matches.forfeit_reason is 'Admin-entered reason for the forfeit (e.g. "no-show", "withdrew from competition").';
