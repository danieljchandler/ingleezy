-- The leaderboard showed a learner nobody but themselves.
--
-- user_xp's public rule asks "does this learner's profile say
-- show_on_leaderboard?" with a subquery on profiles, and a policy's subquery
-- runs under the reader's own row security. Since 20260529150401 profiles is
-- readable by its owner and admins only, so the subquery finds nothing for
-- anyone else and every other learner's XP is hidden. leaderboard_profiles
-- still lists their names, so the board and friend search looked half alive.
--
-- Ask the question in a function that may read profiles and answers only
-- yes or no. Same rule as before, now working: opted-in learners only.
-- Streaks follow the XP beside them; until now a friend's streak always read 0.
CREATE OR REPLACE FUNCTION public.is_public_profile(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.user_id = _user_id
      AND profiles.show_on_leaderboard = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_profile(uuid) FROM PUBLIC;
-- The policies below call it as the reader, signed in or not.
GRANT EXECUTE ON FUNCTION public.is_public_profile(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can view public XP for leaderboard" ON public.user_xp;
CREATE POLICY "Anyone can view public XP for leaderboard" ON public.user_xp
  FOR SELECT USING (public.is_public_profile(user_id) OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Anyone can view public streaks for leaderboard" ON public.review_streaks;
CREATE POLICY "Anyone can view public streaks for leaderboard" ON public.review_streaks
  FOR SELECT TO authenticated USING (public.is_public_profile(user_id));
