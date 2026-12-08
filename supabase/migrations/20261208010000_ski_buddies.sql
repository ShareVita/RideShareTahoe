-- Ski buddies: an optional ski style on profiles, and a list of members ranked
-- by what they share with the member asking. Adds columns and a function; no
-- existing rows change.

ALTER TABLE public.profiles
  ADD COLUMN ski_sport text CHECK (ski_sport IN ('ski', 'snowboard', 'both')),
  ADD COLUMN ski_level text CHECK (ski_level IN ('beginner', 'intermediate', 'advanced', 'expert')),
  ADD COLUMN ski_mountains text[] CHECK (ski_mountains <@ ARRAY['Palisades Tahoe', 'Northstar',
    'Sugar Bowl', 'Mt. Rose', 'Heavenly', 'Kirkwood', 'Sierra-at-Tahoe']),
  ADD COLUMN ski_pass text CHECK (ski_pass IN ('epic', 'ikon', 'other', 'none')),
  ADD COLUMN ski_days text CHECK (ski_days IN ('weekends', 'weekdays', 'flexible')),
  ADD COLUMN ski_ride_role text CHECK (ski_ride_role IN ('drive', 'ride', 'either')),
  ADD COLUMN show_in_buddies boolean NOT NULL DEFAULT true;

-- Deleting an account clears the profile; clear the ski style with it.
DO $$
DECLARE definition text;
BEGIN
  definition := pg_get_functiondef('public.retain_deleted_account_history'::regproc);
  IF position('preferences = NULL,' IN definition) = 0 THEN
    RAISE EXCEPTION 'Expected the profile scrub in retain_deleted_account_history';
  END IF;
  EXECUTE replace(definition, 'preferences = NULL,',
    'preferences = NULL, ski_sport = NULL, ski_level = NULL, ski_mountains = NULL,
    ski_pass = NULL, ski_days = NULL, ski_ride_role = NULL,');
END $$;

-- Members who share the most with the caller come first: each shared mountain
-- counts 2, and a shared sport, ski days, Epic or Ikon pass, or living within
-- 25 miles counts 1. Members with a ski style come before those without.
-- SECURITY INVOKER, so profile RLS hides blocked members as it does elsewhere.
CREATE FUNCTION public.find_ski_buddies(
  p_mountain text DEFAULT NULL,
  p_near boolean DEFAULT false,
  p_weekends boolean DEFAULT false,
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 12
)
RETURNS TABLE (
  id uuid, first_name text, last_name text, profile_photo_url text, city text, state text,
  bio text, ski_sport text, ski_level text, ski_mountains text[], ski_pass text,
  ski_days text, ski_ride_role text, shared_mountains text[], shared_sport text,
  shared_days text, shared_pass text, nearby boolean, total_count bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH me AS (
    SELECT m.ski_sport, m.ski_mountains, m.ski_pass, m.ski_days, m.display_lat, m.display_lng
    FROM public.profiles m WHERE m.id = (SELECT auth.uid())
  ), scored AS (
    SELECT p.*,
      ARRAY(SELECT x FROM unnest(p.ski_mountains) AS x WHERE x = ANY (me.ski_mountains)) AS shared_m,
      CASE WHEN p.ski_sport = me.ski_sport THEN p.ski_sport
        WHEN p.ski_sport = 'both' THEN me.ski_sport
        WHEN me.ski_sport = 'both' THEN p.ski_sport END AS shared_s,
      CASE WHEN p.ski_days = me.ski_days AND p.ski_days <> 'flexible' THEN p.ski_days END AS shared_d,
      CASE WHEN p.ski_pass = me.ski_pass AND p.ski_pass IN ('epic', 'ikon') THEN p.ski_pass END AS shared_p,
      COALESCE(69.0 * sqrt(power((p.display_lat - me.display_lat)::float8, 2) +
        power((p.display_lng - me.display_lng)::float8 * cos(radians(me.display_lat::float8)), 2))
        <= 25, false) AS near_me
    FROM public.profiles p LEFT JOIN me ON true
    WHERE p.id <> (SELECT auth.uid()) AND p.deleted_at IS NULL AND NOT p.is_banned
      AND p.show_in_buddies AND nullif(trim(p.first_name), '') IS NOT NULL
      AND nullif(trim(p.last_name), '') IS NOT NULL AND nullif(trim(p.city), '') IS NOT NULL
  )
  SELECT s.id, s.first_name, s.last_name, s.profile_photo_url, s.city, s.state, s.bio,
    s.ski_sport, s.ski_level, s.ski_mountains, s.ski_pass, s.ski_days, s.ski_ride_role,
    s.shared_m, s.shared_s, s.shared_d, s.shared_p, s.near_me, count(*) OVER ()
  FROM scored s
  WHERE (p_mountain IS NULL OR p_mountain = ANY (s.ski_mountains))
    AND (NOT p_near OR s.near_me)
    AND (NOT p_weekends OR s.ski_days IN ('weekends', 'flexible'))
  ORDER BY 2 * cardinality(s.shared_m) + (s.shared_s IS NOT NULL)::int
      + (s.shared_d IS NOT NULL)::int + (s.shared_p IS NOT NULL)::int + s.near_me::int DESC,
    (s.ski_sport IS NOT NULL OR s.ski_level IS NOT NULL OR coalesce(cardinality(s.ski_mountains), 0) > 0
      OR s.ski_pass IS NOT NULL OR s.ski_days IS NOT NULL OR s.ski_ride_role IS NOT NULL) DESC,
    (s.profile_photo_url IS NOT NULL) DESC, s.created_at DESC, s.id
  OFFSET greatest(p_offset, 0) LIMIT least(greatest(p_limit, 1), 50);
$$;
REVOKE ALL ON FUNCTION public.find_ski_buddies(text, boolean, boolean, integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_ski_buddies(text, boolean, boolean, integer, integer)
  TO authenticated;
