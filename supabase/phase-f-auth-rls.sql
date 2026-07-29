-- ============================================================
-- VANGUARD: Phase F — Auth + RLS Migration
-- Run in: Supabase Dashboard → SQL Editor
-- ============================================================
--
-- BEFORE YOU DEPLOY THE CODE, run this SQL, then grant yourself
-- the System_Admin role:
--
--   1. Find your user UUID:
--      SELECT id FROM auth.users WHERE email = 'your@email.com';
--
--   2. Insert your admin role:
--      INSERT INTO user_roles (user_id, role)
--      VALUES ('<paste-your-uuid>', 'System_Admin');
--
--   To add a School Scorer (linked to a specific school):
--      INSERT INTO user_roles (user_id, role, school_id)
--      SELECT '<scorer-uuid>', 'School_Scorer', id
--      FROM schools WHERE slug = 'your-school-slug';
--
-- ============================================================


-- ============================================================
-- 1. CREATE user_roles TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS public.user_roles (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role       text        NOT NULL CHECK (role IN ('System_Admin', 'School_Scorer', 'Student_User')),
  school_id  uuid        REFERENCES public.schools(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);


-- ============================================================
-- 2. HELPER FUNCTIONS  (SECURITY DEFINER bypasses RLS internally)
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'System_Admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_scorer()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role IN ('System_Admin', 'School_Scorer')
  );
$$;

-- Returns true for System_Admin (all matches) or School_Scorer whose school_id
-- matches the match's season school_id (or the season has no school restriction).
CREATE OR REPLACE FUNCTION public.can_score_match(p_match_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM   public.user_roles ur
    JOIN   public.matches    m  ON m.id = p_match_id
    LEFT JOIN public.seasons s  ON s.id = m.season_id
    WHERE  ur.user_id = auth.uid()
    AND (
      ur.role = 'System_Admin'
      OR (
        ur.role = 'School_Scorer'
        AND (s.school_id IS NULL OR ur.school_id = s.school_id)
      )
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin()              TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_scorer()             TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_score_match(uuid)   TO anon, authenticated;


-- ============================================================
-- 3. user_roles — RLS
-- ============================================================
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_roles_self_read"  ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_admin_all"  ON public.user_roles;

-- Any logged-in user can read their own role
CREATE POLICY "user_roles_self_read" ON public.user_roles
  FOR SELECT USING (user_id = auth.uid());

-- Only System_Admin can manage all roles
CREATE POLICY "user_roles_admin_all" ON public.user_roles
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
-- service_role bypasses RLS but still needs the standard table grant — this is
-- what admin scripts (e.g. scripts/seed-demo-users.mjs) use to assign roles.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO service_role;


-- ============================================================
-- 4. SPORTS — public read, admin write
-- ============================================================
ALTER TABLE public.sports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read sports"  ON public.sports;
DROP POLICY IF EXISTS "Dev write sports"    ON public.sports;
DROP POLICY IF EXISTS "admin_write_sports"  ON public.sports;

CREATE POLICY "public_read_sports"  ON public.sports FOR SELECT USING (true);
CREATE POLICY "admin_write_sports"  ON public.sports
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());


-- ============================================================
-- 5. SCHOOLS — public read, admin write
-- ============================================================
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read schools" ON public.schools;
DROP POLICY IF EXISTS "Dev write schools"   ON public.schools;
DROP POLICY IF EXISTS "admin_write_schools" ON public.schools;

CREATE POLICY "public_read_schools" ON public.schools FOR SELECT USING (true);
CREATE POLICY "admin_write_schools" ON public.schools
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.schools TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schools TO authenticated;


-- ============================================================
-- 6. TEAMS — public read, admin write
-- ============================================================
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read teams" ON public.teams;
DROP POLICY IF EXISTS "Dev write teams"   ON public.teams;
DROP POLICY IF EXISTS "admin_write_teams" ON public.teams;

CREATE POLICY "public_read_teams" ON public.teams FOR SELECT USING (true);
CREATE POLICY "admin_write_teams" ON public.teams
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.teams TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teams TO authenticated;


-- ============================================================
-- 7. PLAYERS — public read, admin write
-- ============================================================
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read players" ON public.players;
DROP POLICY IF EXISTS "Dev write players"   ON public.players;
DROP POLICY IF EXISTS "admin_write_players" ON public.players;

CREATE POLICY "public_read_players" ON public.players FOR SELECT USING (true);
CREATE POLICY "admin_write_players" ON public.players
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.players TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.players TO authenticated;


-- ============================================================
-- 8. SEASONS — public read, admin write
-- ============================================================
ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read seasons" ON public.seasons;
DROP POLICY IF EXISTS "Dev write seasons"   ON public.seasons;
DROP POLICY IF EXISTS "admin_write_seasons" ON public.seasons;

CREATE POLICY "public_read_seasons" ON public.seasons FOR SELECT USING (true);
CREATE POLICY "admin_write_seasons" ON public.seasons
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.seasons TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.seasons TO authenticated;


-- ============================================================
-- 9. SEASON_TEAMS — public read, admin write
-- ============================================================
ALTER TABLE public.season_teams ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read season_teams" ON public.season_teams;
DROP POLICY IF EXISTS "Dev write season_teams"   ON public.season_teams;
DROP POLICY IF EXISTS "admin_write_season_teams" ON public.season_teams;

CREATE POLICY "public_read_season_teams" ON public.season_teams FOR SELECT USING (true);
CREATE POLICY "admin_write_season_teams" ON public.season_teams
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.season_teams TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.season_teams TO authenticated;


-- ============================================================
-- 10. MATCHES — public read; admin INSERT/DELETE; admin+scorer UPDATE
-- ============================================================
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read matches"        ON public.matches;
DROP POLICY IF EXISTS "Dev write matches"          ON public.matches;
DROP POLICY IF EXISTS "scorer_write_matches"       ON public.matches;
DROP POLICY IF EXISTS "admin_insert_matches"       ON public.matches;
DROP POLICY IF EXISTS "admin_insert_delete_matches" ON public.matches;
DROP POLICY IF EXISTS "scorer_update_matches"      ON public.matches;
DROP POLICY IF EXISTS "admin_delete_matches"       ON public.matches;

CREATE POLICY "public_read_matches" ON public.matches FOR SELECT USING (true);

-- Only admin can schedule (INSERT) or cancel/delete matches
CREATE POLICY "admin_insert_matches" ON public.matches
  FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "admin_delete_matches" ON public.matches
  FOR DELETE USING (public.is_admin());

-- Admin or scorer (for their school) can update live match state & scores
CREATE POLICY "scorer_update_matches" ON public.matches
  FOR UPDATE
  USING  (public.is_admin() OR public.can_score_match(id))
  WITH CHECK (public.is_admin() OR public.can_score_match(id));

GRANT SELECT ON public.matches TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.matches TO authenticated;


-- ============================================================
-- 11. MATCH_EVENTS — public read; scorer INSERT/DELETE
-- ============================================================
ALTER TABLE public.match_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read match_events"   ON public.match_events;
DROP POLICY IF EXISTS "Dev write match_events"     ON public.match_events;
DROP POLICY IF EXISTS "scorer_insert_events"       ON public.match_events;
DROP POLICY IF EXISTS "scorer_delete_events"       ON public.match_events;
DROP POLICY IF EXISTS "scorer_write_match_events"  ON public.match_events;

CREATE POLICY "public_read_events" ON public.match_events FOR SELECT USING (true);

CREATE POLICY "scorer_insert_events" ON public.match_events
  FOR INSERT WITH CHECK (public.can_score_match(match_id));

-- Undo last event
CREATE POLICY "scorer_delete_events" ON public.match_events
  FOR DELETE USING (public.can_score_match(match_id));

GRANT SELECT ON public.match_events TO anon;
GRANT SELECT, INSERT, DELETE ON public.match_events TO authenticated;


-- ============================================================
-- 12. USER_PREFERENCES — each user manages their own row
-- ============================================================
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Dev write user_preferences"  ON public.user_preferences;
DROP POLICY IF EXISTS "user_prefs_self"              ON public.user_preferences;

CREATE POLICY "user_prefs_self" ON public.user_preferences
  FOR ALL
  USING    (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.user_preferences TO authenticated;


-- ============================================================
-- DONE.  Next steps:
--   1. Grant yourself System_Admin (see instructions at top)
--   2. Deploy Phase F code (middleware, layout auth checks)
--   3. Test: unauthenticated /admin → redirects to /login
--            wrong role → redirects to /
--            System_Admin → full access
--            School_Scorer → scorer console only
-- ============================================================
