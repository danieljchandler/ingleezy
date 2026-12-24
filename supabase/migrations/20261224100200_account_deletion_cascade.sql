-- Deleting an account deletes the learner's rows with it: every per-user table
-- gets one foreign key to auth.users with the right delete action, so the
-- delete-account function only has to remove the user and their files.
-- Hikaya's 20261221120000, with Ingleezy's own table names.

DO $$
DECLARE
  r record;
  existing record;
  wanted "char";
  has_wanted boolean;
  fk_name text;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('anki_import_batches', 'user_id', 'CASCADE'),
      ('beta_feedback', 'user_id', 'CASCADE'),
      ('challenges', 'challenger_id', 'CASCADE'),
      ('challenges', 'challenged_id', 'CASCADE'),
      ('challenges', 'winner_id', 'SET NULL'),
      ('client_errors', 'user_id', 'CASCADE'),
      ('content_import_logs', 'user_id', 'CASCADE'),
      ('content_requests', 'user_id', 'CASCADE'),
      ('daily_challenge_completions', 'user_id', 'CASCADE'),
      ('daily_new_card_counts', 'user_id', 'CASCADE'),
      ('daily_vocab_stories', 'user_id', 'CASCADE'),
      ('human_review_requests', 'user_id', 'CASCADE'),
      ('invite_redemptions', 'user_id', 'CASCADE'),
      ('learner_errors', 'user_id', 'CASCADE'),
      ('learner_recaps', 'user_id', 'CASCADE'),
      ('lesson_progress', 'user_id', 'CASCADE'),
      ('listen_episode_plays', 'user_id', 'CASCADE'),
      ('listen_episodes', 'creator_id', 'CASCADE'),
      ('native_feedback_credits', 'user_id', 'CASCADE'),
      ('native_feedback_requests', 'user_id', 'CASCADE'),
      ('placement_history', 'user_id', 'CASCADE'),
      ('profiles', 'user_id', 'CASCADE'),
      ('push_subscriptions', 'user_id', 'CASCADE'),
      ('referral_codes', 'user_id', 'CASCADE'),
      ('referral_redemptions', 'referrer_id', 'CASCADE'),
      ('referral_redemptions', 'referred_user_id', 'CASCADE'),
      ('review_log', 'user_id', 'CASCADE'),
      ('review_streaks', 'user_id', 'CASCADE'),
      ('saved_chat_conversations', 'user_id', 'CASCADE'),
      ('saved_text_translations', 'user_id', 'CASCADE'),
      ('saved_transcriptions', 'user_id', 'CASCADE'),
      ('set_phrase_quiz_attempts', 'user_id', 'CASCADE'),
      ('story_progress', 'user_id', 'CASCADE'),
      ('subscribers', 'user_id', 'CASCADE'),
      ('tutor_upload_candidates', 'user_id', 'CASCADE'),
      ('user_achievements', 'user_id', 'CASCADE'),
      ('user_checkpoint_progress', 'user_id', 'CASCADE'),
      ('user_concept_mastery', 'user_id', 'CASCADE'),
      ('user_difficulty', 'user_id', 'CASCADE'),
      ('user_follows', 'follower_id', 'CASCADE'),
      ('user_follows', 'following_id', 'CASCADE'),
      ('user_sound_progress', 'user_id', 'CASCADE'),
      ('user_phrases', 'user_id', 'CASCADE'),
      ('user_picture_scene_progress', 'user_id', 'CASCADE'),
      ('user_roles', 'user_id', 'CASCADE'),
      ('user_set_phrases', 'user_id', 'CASCADE'),
      ('user_vocabulary', 'user_id', 'CASCADE'),
      ('user_xp', 'user_id', 'CASCADE'),
      ('video_likes', 'user_id', 'CASCADE'),
      ('video_ratings', 'user_id', 'CASCADE'),
      ('video_views', 'user_id', 'CASCADE'),
      ('video_word_lookups', 'user_id', 'CASCADE'),
      ('vocab_battles', 'challenger_id', 'CASCADE'),
      ('vocab_battles', 'opponent_id', 'CASCADE'),
      ('vocab_battles', 'winner_id', 'SET NULL'),
      ('voice_usage', 'user_id', 'CASCADE'),
      ('weekly_goals', 'user_id', 'CASCADE'),
      ('weekly_recommendations', 'user_id', 'CASCADE'),
      ('word_reviews', 'user_id', 'CASCADE')
    ) AS t(tbl, col, action)
  LOOP
    IF to_regclass(format('public.%I', r.tbl)) IS NULL THEN
      RAISE NOTICE 'account deletion: no table public.%, skipped', r.tbl;
      CONTINUE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = r.tbl AND column_name = r.col AND data_type = 'uuid'
    ) THEN
      RAISE NOTICE 'account deletion: no uuid column public.%.%, skipped', r.tbl, r.col;
      CONTINUE;
    END IF;

    wanted := CASE r.action WHEN 'CASCADE' THEN 'c' ELSE 'n' END;
    has_wanted := false;

    -- Every single-column foreign key from this column to auth.users.
    FOR existing IN
      SELECT c.conname, c.confdeltype
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f'
        AND c.conrelid = format('public.%I', r.tbl)::regclass
        AND c.confrelid = 'auth.users'::regclass
        AND array_length(c.conkey, 1) = 1
        AND a.attname = r.col
    LOOP
      IF existing.confdeltype = wanted AND NOT has_wanted THEN
        has_wanted := true;
      ELSE
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', r.tbl, existing.conname);
        RAISE NOTICE 'account deletion: replaced %.% (was confdeltype %)', r.tbl, existing.conname, existing.confdeltype;
      END IF;
    END LOOP;

    IF NOT has_wanted THEN
      fk_name := left(r.tbl || '_' || r.col || '_auth_users_fkey', 63);
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES auth.users(id) ON DELETE %s NOT VALID',
        r.tbl, fk_name, r.col, r.action
      );
    END IF;
  END LOOP;
END
$$;
