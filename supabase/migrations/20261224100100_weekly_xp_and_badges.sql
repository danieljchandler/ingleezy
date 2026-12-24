-- Weekly XP that starts again each week, and badges that count saved decks.
--
-- award_xp only ever added to xp_this_week, so the weekly leaderboard was an
-- all-time one. grant_achievement counted curriculum cards alone, so a learner
-- who reviews saved words and phrases never earned a review or word badge, and
-- it paid the XP even when a second call had already recorded the badge.
-- Both fixes are Hikaya's (its 20261011120000 and 20261221130000).

CREATE OR REPLACE FUNCTION public.award_xp(_amount integer, _reason text DEFAULT 'unknown')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _amt integer;
  _new_total integer;
  _new_level integer;
  _new_xp_today integer;
  _week_start date := (date_trunc('week', (now() AT TIME ZONE 'utc')))::date;
  _today date := (now() AT TIME ZONE 'utc')::date;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  _amt := GREATEST(0, LEAST(_amount, 500));
  IF _amt = 0 THEN
    RETURN jsonb_build_object('awarded', 0);
  END IF;

  INSERT INTO public.user_xp (user_id, total_xp, xp_this_week, week_start_date, level, xp_today, xp_today_date)
  VALUES (_user_id, _amt, _amt, _week_start, (_amt / 500) + 1, _amt, _today)
  ON CONFLICT (user_id)
  DO UPDATE SET
    total_xp = public.user_xp.total_xp + _amt,
    xp_this_week = CASE WHEN public.user_xp.week_start_date = _week_start
                        THEN public.user_xp.xp_this_week + _amt
                        ELSE _amt END,
    week_start_date = _week_start,
    level = ((public.user_xp.total_xp + _amt) / 500) + 1,
    xp_today = CASE WHEN public.user_xp.xp_today_date = _today
                     THEN public.user_xp.xp_today + _amt
                     ELSE _amt END,
    xp_today_date = _today,
    updated_at = now()
  RETURNING total_xp, level, xp_today INTO _new_total, _new_level, _new_xp_today;

  INSERT INTO public.weekly_goals (user_id, week_start_date, earned_xp)
  VALUES (_user_id, _week_start, _amt)
  ON CONFLICT (user_id, week_start_date)
  DO UPDATE SET earned_xp = public.weekly_goals.earned_xp + _amt;

  RETURN jsonb_build_object('total_xp', _new_total, 'level', _new_level, 'xp_today', _new_xp_today, 'awarded', _amt);
END;
$$;

REVOKE ALL ON FUNCTION public.award_xp(integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.award_xp(integer, text) TO authenticated;

-- Every row whose week is behind: this week's XP from weekly_goals, or 0.
-- Returns how many rows it moved.
CREATE OR REPLACE FUNCTION public.reset_weekly_xp()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _week_start date := (date_trunc('week', (now() AT TIME ZONE 'utc')))::date;
  _moved integer;
BEGIN
  UPDATE public.user_xp ux
  SET xp_this_week = COALESCE(
        (SELECT wg.earned_xp FROM public.weekly_goals wg
          WHERE wg.user_id = ux.user_id AND wg.week_start_date = _week_start),
        0),
      week_start_date = _week_start
  WHERE ux.week_start_date IS DISTINCT FROM _week_start;
  GET DIAGNOSTICS _moved = ROW_COUNT;
  RETURN _moved;
END;
$$;

-- Not a client call: the cron job and the owner run it.
REVOKE ALL ON FUNCTION public.reset_weekly_xp() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reset_weekly_xp() FROM anon, authenticated;

-- The backfill. A row made this week has only this week's XP already, so it
-- is left as it is; every other row takes this week's figure.
SELECT public.reset_weekly_xp();

-- At the start of each UTC week (Monday 00:05), for learners who earn nothing.
DO $$
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron unavailable - reset_weekly_xp not scheduled';
    RETURN;
  END;

  BEGIN
    PERFORM cron.unschedule('reset-weekly-xp');
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  PERFORM cron.schedule(
    'reset-weekly-xp',
    '5 0 * * 1',
    'SELECT public.reset_weekly_xp();'
  );
END;
$$;
CREATE OR REPLACE FUNCTION public.grant_achievement(_achievement_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _ach record;
  _met boolean := false;
  _count bigint;
  _streak integer;
  _inserted integer;
  _paid jsonb;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT id, requirement_type, requirement_value, xp_reward
    INTO _ach FROM public.achievements WHERE id = _achievement_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Achievement not found'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_achievements
    WHERE user_id = _user_id AND achievement_id = _achievement_id
  ) THEN
    RETURN jsonb_build_object('already_earned', true);
  END IF;

  CASE _ach.requirement_type
    WHEN 'reviews_completed' THEN
      SELECT
        (SELECT count(*) FROM public.word_reviews WHERE user_id = _user_id)
        + (SELECT count(*) FROM public.user_vocabulary uv
            WHERE uv.user_id = _user_id
              AND EXISTS (SELECT 1 FROM public.review_log rl
                           WHERE rl.deck = 'saved_word' AND rl.card_id = uv.id
                             AND rl.user_id = _user_id))
        + (SELECT count(*) FROM public.user_phrases up
            WHERE up.user_id = _user_id
              AND EXISTS (SELECT 1 FROM public.review_log rl
                           WHERE rl.deck = 'saved_phrase' AND rl.card_id = up.id
                             AND rl.user_id = _user_id))
        INTO _count;
      _met := _count >= COALESCE(_ach.requirement_value, 0);
    WHEN 'words_learned' THEN
      SELECT
        (SELECT count(*) FROM public.word_reviews
          WHERE user_id = _user_id AND repetitions >= 1)
        + (SELECT count(*) FROM public.user_vocabulary uv
            WHERE uv.user_id = _user_id AND uv.repetitions >= 1
              AND EXISTS (SELECT 1 FROM public.review_log rl
                           WHERE rl.deck = 'saved_word' AND rl.card_id = uv.id
                             AND rl.user_id = _user_id))
        INTO _count;
      _met := _count >= COALESCE(_ach.requirement_value, 0);
    WHEN 'streak_days' THEN
      SELECT COALESCE(current_streak, 0) INTO _streak
        FROM public.review_streaks WHERE user_id = _user_id;
      _met := COALESCE(_streak, 0) >= COALESCE(_ach.requirement_value, 0);
    ELSE
      _met := false;
  END CASE;

  IF NOT _met THEN
    RAISE EXCEPTION 'Achievement requirement not met';
  END IF;

  INSERT INTO public.user_achievements (user_id, achievement_id)
  VALUES (_user_id, _achievement_id)
  ON CONFLICT (user_id, achievement_id) DO NOTHING;
  GET DIAGNOSTICS _inserted = ROW_COUNT;
  IF _inserted = 0 THEN
    -- A call that overlapped this one earned the badge first, and paid for it.
    RETURN jsonb_build_object('already_earned', true);
  END IF;

  _paid := public.award_xp(_ach.xp_reward, 'achievement');

  RETURN jsonb_build_object(
    'granted', true,
    'xp_reward', _ach.xp_reward,
    'xp_awarded', COALESCE((_paid ->> 'awarded')::integer, 0),
    'xp_capped', COALESCE((_paid ->> 'capped')::boolean, false));
END;
$$;

REVOKE ALL ON FUNCTION public.grant_achievement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.grant_achievement(uuid) TO authenticated;
