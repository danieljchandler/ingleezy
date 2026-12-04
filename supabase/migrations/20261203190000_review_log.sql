-- Per-review event log for word_reviews and user_set_phrases.
--
-- word_reviews and user_set_phrases store only a card's current schedule.
-- This log records every rating with the memory state before and after it,
-- populated by AFTER INSERT/UPDATE triggers so the history is trustworthy
-- for per-learner FSRS-6 parameter fitting (src/lib/fsrsFit.ts) and quiz
-- ladder telemetry (src/lib/quizLadderReport.ts).
--
-- Authenticated callers hold SELECT only; no client INSERT/UPDATE/DELETE.

ALTER TABLE public.word_reviews
  ADD COLUMN IF NOT EXISTS last_result text,
  ADD COLUMN IF NOT EXISTS last_quiz_format text,
  ADD COLUMN IF NOT EXISTS last_quiz_step smallint,
  ADD COLUMN IF NOT EXISTS last_quiz_at timestamptz;

CREATE TABLE public.review_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  deck text NOT NULL CHECK (deck IN ('word', 'set_phrase')),
  card_id uuid NOT NULL,
  item_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('recognition', 'production')),
  rating text CHECK (rating IN ('again', 'hard', 'good', 'easy')),
  stability_before numeric,
  stability_after numeric,
  difficulty_before numeric,
  difficulty_after numeric,
  elapsed_days numeric,
  scheduled_days integer,
  repetitions_before integer,
  repetitions_after integer,
  reviewed_at timestamptz NOT NULL,
  quiz_format text,
  quiz_step smallint,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_review_log_user_time
  ON public.review_log (user_id, reviewed_at);
CREATE INDEX idx_review_log_card
  ON public.review_log (deck, card_id, reviewed_at);

GRANT SELECT ON public.review_log TO authenticated;
GRANT ALL ON public.review_log TO service_role;

ALTER TABLE public.review_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own review log"
  ON public.review_log
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- word_reviews -> review_log
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_word_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.last_reviewed_at IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.last_reviewed_at IS DISTINCT FROM OLD.last_reviewed_at) THEN
    INSERT INTO public.review_log (
      user_id, deck, card_id, item_id, direction, rating,
      stability_before, stability_after, difficulty_before, difficulty_after,
      elapsed_days, scheduled_days, repetitions_after, reviewed_at,
      quiz_format, quiz_step, repetitions_before
    ) VALUES (
      NEW.user_id, 'word', NEW.id, NEW.word_id, 'recognition',
      CASE WHEN NEW.last_result IN ('again', 'hard', 'good', 'easy') THEN NEW.last_result END,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.ease_factor END,
      NEW.ease_factor,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.difficulty END,
      NEW.difficulty,
      CASE WHEN TG_OP = 'UPDATE' AND OLD.last_reviewed_at IS NOT NULL
           THEN EXTRACT(EPOCH FROM (NEW.last_reviewed_at - OLD.last_reviewed_at)) / 86400.0 END,
      CASE WHEN TG_OP = 'UPDATE' AND OLD.last_reviewed_at IS NOT NULL THEN OLD.interval_days END,
      NEW.repetitions,
      NEW.last_reviewed_at,
      CASE WHEN NEW.last_quiz_at IS NOT DISTINCT FROM NEW.last_reviewed_at
                AND NEW.last_quiz_format ~ '^[a-z]+(-[a-z]+)*$' AND length(NEW.last_quiz_format) <= 32
           THEN NEW.last_quiz_format END,
      CASE WHEN NEW.last_quiz_at IS NOT DISTINCT FROM NEW.last_reviewed_at
                AND NEW.last_quiz_step BETWEEN 1 AND 10
           THEN NEW.last_quiz_step END,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.repetitions END
    );
  END IF;

  IF NEW.production_last_reviewed_at IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.production_last_reviewed_at IS DISTINCT FROM OLD.production_last_reviewed_at) THEN
    INSERT INTO public.review_log (
      user_id, deck, card_id, item_id, direction, rating,
      stability_before, stability_after, difficulty_before, difficulty_after,
      elapsed_days, scheduled_days, repetitions_after, reviewed_at,
      quiz_format, quiz_step, repetitions_before
    ) VALUES (
      NEW.user_id, 'word', NEW.id, NEW.word_id, 'production',
      CASE WHEN NEW.last_result IN ('again', 'hard', 'good', 'easy') THEN NEW.last_result END,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.production_ease_factor END,
      NEW.production_ease_factor,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.production_difficulty END,
      NEW.production_difficulty,
      CASE WHEN TG_OP = 'UPDATE' AND OLD.production_last_reviewed_at IS NOT NULL
           THEN EXTRACT(EPOCH FROM (NEW.production_last_reviewed_at - OLD.production_last_reviewed_at)) / 86400.0 END,
      CASE WHEN TG_OP = 'UPDATE' AND OLD.production_last_reviewed_at IS NOT NULL THEN OLD.production_interval_days END,
      NEW.production_repetitions,
      NEW.production_last_reviewed_at,
      CASE WHEN NEW.last_quiz_at IS NOT DISTINCT FROM NEW.production_last_reviewed_at
                AND NEW.last_quiz_format ~ '^[a-z]+(-[a-z]+)*$' AND length(NEW.last_quiz_format) <= 32
           THEN NEW.last_quiz_format END,
      CASE WHEN NEW.last_quiz_at IS NOT DISTINCT FROM NEW.production_last_reviewed_at
                AND NEW.last_quiz_step BETWEEN 1 AND 10
           THEN NEW.last_quiz_step END,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.production_repetitions END
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_word_review() FROM public;

DROP TRIGGER IF EXISTS trg_log_word_review ON public.word_reviews;
CREATE TRIGGER trg_log_word_review
  AFTER INSERT OR UPDATE ON public.word_reviews
  FOR EACH ROW EXECUTE FUNCTION public.log_word_review();

-- ---------------------------------------------------------------------------
-- user_set_phrases -> review_log
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.phrase_quality_to_rating(quality integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN quality IS NULL THEN NULL
    WHEN quality >= 5 THEN 'easy'
    WHEN quality >= 4 THEN 'good'
    WHEN quality >= 3 THEN 'hard'
    ELSE 'again'
  END;
$$;

CREATE OR REPLACE FUNCTION public.log_set_phrase_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.last_reviewed_at IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.last_reviewed_at IS DISTINCT FROM OLD.last_reviewed_at) THEN
    INSERT INTO public.review_log (
      user_id, deck, card_id, item_id, direction, rating,
      stability_before, stability_after, difficulty_before, difficulty_after,
      elapsed_days, scheduled_days, repetitions_before, repetitions_after, reviewed_at
    ) VALUES (
      NEW.user_id, 'set_phrase', NEW.id, NEW.phrase_id, 'recognition',
      public.phrase_quality_to_rating(NEW.last_quality),
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.ease_factor END,
      NEW.ease_factor,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.difficulty END,
      NEW.difficulty,
      CASE WHEN TG_OP = 'UPDATE' AND OLD.last_reviewed_at IS NOT NULL
           THEN EXTRACT(EPOCH FROM (NEW.last_reviewed_at - OLD.last_reviewed_at)) / 86400.0 END,
      CASE WHEN TG_OP = 'UPDATE' AND OLD.last_reviewed_at IS NOT NULL THEN OLD.interval_days END,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.repetitions END,
      NEW.repetitions,
      NEW.last_reviewed_at
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_set_phrase_review() FROM public;

DROP TRIGGER IF EXISTS trg_log_set_phrase_review ON public.user_set_phrases;
CREATE TRIGGER trg_log_set_phrase_review
  AFTER INSERT OR UPDATE ON public.user_set_phrases
  FOR EACH ROW EXECUTE FUNCTION public.log_set_phrase_review();
