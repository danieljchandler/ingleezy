-- Security audit 2026-11 database hardening (ported from Hikaya
-- 20261107120000_security_audit_hardening.sql).
--
-- Adds no columns (typesDrift stays untouched). Every block checks for the
-- target relation before altering it and is idempotent.

-- ── D1: leaderboard_profiles read-only + institution masking + security_barrier ─
-- security_invoker = false so callers can read opted-in learners' rows while
-- profiles RLS stays closed; security_barrier prevents filter pushdown leaks;
-- institution_id / custom_institution are masked when show_institution is false;
-- write privileges are revoked from PUBLIC, anon, and authenticated.
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL THEN
    RAISE NOTICE 'public.profiles does not exist here; leaderboard_profiles left alone';
    RETURN;
  END IF;

  EXECUTE $v$
    CREATE OR REPLACE VIEW public.leaderboard_profiles
      WITH (security_invoker = false, security_barrier = true) AS
      SELECT user_id,
             display_name,
             avatar_url,
             CASE WHEN show_institution THEN institution_id END AS institution_id,
             CASE WHEN show_institution THEN custom_institution END AS custom_institution,
             show_institution
        FROM public.profiles
       WHERE show_on_leaderboard = true
  $v$;
  EXECUTE 'ALTER VIEW public.leaderboard_profiles SET (security_invoker = false, security_barrier = true)';

  REVOKE ALL ON public.leaderboard_profiles FROM PUBLIC, anon, authenticated;
  GRANT SELECT ON public.leaderboard_profiles TO anon, authenticated;
END;
$$;

-- ── D2: split lahja_public_read so user buckets list only the owner's folder ─
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage.objects does not exist here; storage policies left alone';
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "lahja_public_read" ON storage.objects;
  DROP POLICY IF EXISTS "lahja_public_read_system_buckets" ON storage.objects;
  DROP POLICY IF EXISTS "lahja_owner_read_user_buckets" ON storage.objects;

  CREATE POLICY "lahja_public_read_system_buckets"
    ON storage.objects FOR SELECT
    TO anon, authenticated
    USING (bucket_id IN ('flashcard-images','flashcard-audio','audio'));

  CREATE POLICY "lahja_owner_read_user_buckets"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
      bucket_id IN ('avatars','meme-uploads','tutor-audio-clips')
      AND (storage.foldername(name))[1] = auth.uid()::text
    );
END;
$$;

-- ── D3 / B1: close client INSERT/UPDATE on listen_episodes ───────────────────
-- Edge functions write via service_role and increment_listen_play_count runs
-- as SECURITY DEFINER; clients only read and delete their own episodes.
DO $$
BEGIN
  IF to_regclass('public.listen_episodes') IS NULL THEN
    RAISE NOTICE 'public.listen_episodes does not exist here; nothing to restrict';
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "Authenticated users can create episodes" ON public.listen_episodes;
  DROP POLICY IF EXISTS "Creator or admin can update episodes" ON public.listen_episodes;

  REVOKE INSERT, UPDATE ON public.listen_episodes FROM PUBLIC, anon, authenticated;
  GRANT SELECT, DELETE ON public.listen_episodes TO authenticated;
END;
$$;

-- ── D4: close client INSERT/UPDATE on review_streaks ─────────────────────────
-- record_review_day() is SECURITY DEFINER; clients only read/delete.
DO $$
BEGIN
  IF to_regclass('public.review_streaks') IS NULL THEN
    RAISE NOTICE 'public.review_streaks does not exist here; nothing to restrict';
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "Users can insert their own streaks" ON public.review_streaks;
  DROP POLICY IF EXISTS "Users can update their own streaks" ON public.review_streaks;

  REVOKE INSERT, UPDATE ON public.review_streaks FROM PUBLIC, anon, authenticated;
  GRANT SELECT, DELETE ON public.review_streaks TO authenticated;
END;
$$;

-- ── D4: guard_vocab_battle_update trigger on vocab_battles ───────────────────
-- Confines each player to their own columns, freezes immutable fields and
-- completed battles, and computes winner_id server-side on completion.
CREATE OR REPLACE FUNCTION public.guard_vocab_battle_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _ch_score integer;
  _ch_time integer;
  _op_score integer;
  _op_time integer;
BEGIN
  IF _uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.challenger_id IS DISTINCT FROM OLD.challenger_id
     OR NEW.opponent_id IS DISTINCT FROM OLD.opponent_id
     OR NEW.questions IS DISTINCT FROM OLD.questions
     OR NEW.question_count IS DISTINCT FROM OLD.question_count
     OR NEW.time_limit_seconds IS DISTINCT FROM OLD.time_limit_seconds
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'A battle''s players, questions and dates cannot be changed'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status = 'completed'
     AND (NEW.challenger_score IS DISTINCT FROM OLD.challenger_score
          OR NEW.challenger_time_ms IS DISTINCT FROM OLD.challenger_time_ms
          OR NEW.challenger_played_at IS DISTINCT FROM OLD.challenger_played_at
          OR NEW.opponent_score IS DISTINCT FROM OLD.opponent_score
          OR NEW.opponent_time_ms IS DISTINCT FROM OLD.opponent_time_ms
          OR NEW.opponent_played_at IS DISTINCT FROM OLD.opponent_played_at
          OR NEW.status IS DISTINCT FROM OLD.status
          OR NEW.winner_id IS DISTINCT FROM OLD.winner_id
          OR NEW.completed_at IS DISTINCT FROM OLD.completed_at) THEN
    RAISE EXCEPTION 'A completed battle cannot be changed' USING ERRCODE = '42501';
  END IF;

  IF _uid = OLD.challenger_id THEN
    IF NEW.opponent_score IS DISTINCT FROM OLD.opponent_score
       OR NEW.opponent_time_ms IS DISTINCT FROM OLD.opponent_time_ms
       OR NEW.opponent_played_at IS DISTINCT FROM OLD.opponent_played_at
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.winner_id IS DISTINCT FROM OLD.winner_id
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      RAISE EXCEPTION 'The challenger can only record their own result' USING ERRCODE = '42501';
    END IF;
    IF OLD.challenger_played_at IS NOT NULL
       AND (NEW.challenger_score IS DISTINCT FROM OLD.challenger_score
            OR NEW.challenger_time_ms IS DISTINCT FROM OLD.challenger_time_ms
            OR NEW.challenger_played_at IS DISTINCT FROM OLD.challenger_played_at) THEN
      RAISE EXCEPTION 'The challenger has already played this battle' USING ERRCODE = '42501';
    END IF;
    IF NEW.challenger_score IS DISTINCT FROM OLD.challenger_score
       OR NEW.challenger_time_ms IS DISTINCT FROM OLD.challenger_time_ms THEN
      NEW.challenger_played_at := COALESCE(NEW.challenger_played_at, now());
    END IF;
    RETURN NEW;
  END IF;

  IF _uid = OLD.opponent_id THEN
    IF NEW.challenger_score IS DISTINCT FROM OLD.challenger_score
       OR NEW.challenger_time_ms IS DISTINCT FROM OLD.challenger_time_ms
       OR NEW.challenger_played_at IS DISTINCT FROM OLD.challenger_played_at THEN
      RAISE EXCEPTION 'The opponent cannot change the challenger''s result' USING ERRCODE = '42501';
    END IF;
    IF OLD.opponent_played_at IS NOT NULL
       AND (NEW.opponent_score IS DISTINCT FROM OLD.opponent_score
            OR NEW.opponent_time_ms IS DISTINCT FROM OLD.opponent_time_ms
            OR NEW.opponent_played_at IS DISTINCT FROM OLD.opponent_played_at) THEN
      RAISE EXCEPTION 'The opponent has already played this battle' USING ERRCODE = '42501';
    END IF;

    IF NEW.status = 'completed' THEN
      IF OLD.challenger_played_at IS NULL THEN
        RAISE EXCEPTION 'Cannot complete battle before challenger has played' USING ERRCODE = '42501';
      END IF;
      _ch_score := COALESCE(OLD.challenger_score, 0);
      _ch_time := OLD.challenger_time_ms;
      _op_score := COALESCE(NEW.opponent_score, 0);
      _op_time := NEW.opponent_time_ms;

      IF _op_score > _ch_score THEN
        NEW.winner_id := OLD.opponent_id;
      ELSIF _op_score < _ch_score THEN
        NEW.winner_id := OLD.challenger_id;
      ELSIF _ch_time IS NULL AND _op_time IS NULL THEN
        NEW.winner_id := NULL;
      ELSIF _ch_time IS NULL THEN
        NEW.winner_id := OLD.opponent_id;
      ELSIF _op_time IS NULL THEN
        NEW.winner_id := OLD.challenger_id;
      ELSIF _op_time < _ch_time THEN
        NEW.winner_id := OLD.opponent_id;
      ELSIF _op_time > _ch_time THEN
        NEW.winner_id := OLD.challenger_id;
      ELSE
        NEW.winner_id := NULL;
      END IF;
      NEW.completed_at := COALESCE(NEW.completed_at, now());
    ELSE
      NEW.winner_id := OLD.winner_id;
      NEW.completed_at := OLD.completed_at;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only a player can update a battle' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_vocab_battle_update() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regclass('public.vocab_battles') IS NULL THEN
    RAISE NOTICE 'public.vocab_battles does not exist here; trigger not attached';
    RETURN;
  END IF;

  DROP TRIGGER IF EXISTS trg_vocab_battles_guard_update ON public.vocab_battles;
  CREATE TRIGGER trg_vocab_battles_guard_update
    BEFORE UPDATE ON public.vocab_battles
    FOR EACH ROW EXECUTE FUNCTION public.guard_vocab_battle_update();
END;
$$;

-- ── B5: push_subscriptions endpoint must be a known push service ─────────────
DO $$
BEGIN
  IF to_regclass('public.push_subscriptions') IS NULL THEN
    RAISE NOTICE 'public.push_subscriptions does not exist here; no constraint added';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.push_subscriptions'::regclass
       AND conname = 'push_subscriptions_endpoint_known_service'
  ) THEN
    ALTER TABLE public.push_subscriptions
      ADD CONSTRAINT push_subscriptions_endpoint_known_service
      CHECK (endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.apple\.com)/')
      NOT VALID;
  END IF;
END;
$$;

-- ── F1: discover_videos.embed_url must be https on a known embed host ────────
DO $$
BEGIN
  IF to_regclass('public.discover_videos') IS NULL THEN
    RAISE NOTICE 'public.discover_videos does not exist here; no constraint added';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.discover_videos'::regclass
       AND conname = 'discover_videos_embed_url_https_known_host'
  ) THEN
    ALTER TABLE public.discover_videos
      ADD CONSTRAINT discover_videos_embed_url_https_known_host
      CHECK (embed_url IS NULL OR embed_url ~* '^https://([a-z0-9-]+\.)*(youtube\.com|youtube-nocookie\.com|youtu\.be|tiktok\.com|instagram\.com)(:[0-9]+)?([/?#]|$)')
      NOT VALID;
  END IF;
END;
$$;

-- ── F2: beta_feedback.route must be a same-origin path ───────────────────────
DO $$
BEGIN
  IF to_regclass('public.beta_feedback') IS NULL THEN
    RAISE NOTICE 'public.beta_feedback does not exist here; no constraint added';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.beta_feedback'::regclass
       AND conname = 'beta_feedback_route_same_origin_path'
  ) THEN
    ALTER TABLE public.beta_feedback
      ADD CONSTRAINT beta_feedback_route_same_origin_path
      CHECK (route IS NULL OR (route ~ '^/([^/\\]|$)' AND route !~ '[[:cntrl:]]'))
      NOT VALID;
  END IF;
END;
$$;
