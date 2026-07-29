-- Phase Q: Academic City onboarding
--
-- The allegiance picker (/onboarding) groups by school. We're launching with a
-- single institution — Academic City — and its two leagues (ACBL basketball,
-- ACFL football). Central University and Ashesi University are retired from the
-- network so they no longer appear as pickable groups.
--
-- Nothing here pre-selects anything for the fan: onboarding selection lives in
-- localStorage and starts empty, so ACBL/ACFL are shown but never default-on.

-- 1. Academic City school. logo_url points at a static asset in /public; the
--    onboarding badge falls back to the short-name chip if the file is absent.
insert into schools (name, short_name, slug, primary_color, logo_url)
values ('Academic City', 'ACITY', 'academic-city', '#E50914', '/academic-city.png')
on conflict (slug) do update
  set name = excluded.name,
      short_name = excluded.short_name,
      primary_color = excluded.primary_color,
      logo_url = excluded.logo_url;

-- 2. Attach ACBL + ACFL to Academic City so they render under its group.
update seasons
set school_id = (select id from schools where slug = 'academic-city')
where name in ('ACBL Season 8', 'ACFL Season 1');

-- 3. Detach CENLIG1 from Central University before the university is deleted
--    (seasons.school_id FK is ON DELETE NO ACTION, so the delete would be
--    blocked otherwise). Data for CENLIG1 is preserved — it simply no longer
--    belongs to a school and therefore drops out of the onboarding groups.
update seasons
set school_id = null
where school_id in (
  select id from schools where slug in ('central-university', 'ashesi-university')
);

-- 4. Retire the two universities from the network.
delete from schools where slug in ('central-university', 'ashesi-university');
