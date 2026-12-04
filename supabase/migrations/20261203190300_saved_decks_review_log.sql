-- Saved decks' reviews (My Words and My Phrases) in review_log, with undo cleanup.

ALTER TABLE public.user_vocabulary
  ADD COLUMN IF NOT EXISTS last_result text,
  ADD COLUMN IF NOT EXISTS last_result_at timestamptz;

ALTER TABLE public.user_phrases
  ADD COLUMN IF NOT EXISTS last_result text,
  ADD COLUMN IF NOT EXISTS last_result_at timestamptz;

ALTER TABLE public.review_log
  ADD COLUMN IF NOT EXISTS repetitions_before integer;

ALTER TABLE public.review_log DROP CONSTRAINT IF EXISTS review_log_deck_check;
ALTER TABLE public.review_log
  ADD CONSTRAINT review_log_deck_check CHECK (deck IN ('word', 'set_phrase', 'saved_word', 'saved_phrase'));

CREATE OR REPLACE FUNCTION public.log_saved_word_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.last_reviewed_at IS NOT NULL
     AND (NEW.last_reviewed_at IS NULL OR NEW.last_reviewed_at < OLD.last_reviewed_at)
     AND NEW.last_result_at IS NULL THEN
    DELETE FROM public.review_log
    WHERE deck = 'saved_word' AND user_id = OLD.user_id AND card_id = OLD.id
      AND direction = 'recognition' AND reviewed_at = OLD.last_reviewed_at;
  ELSIF NEW.last_reviewed_at IS NOT NULL
        AND NEW.last_reviewed_at IS DISTINCT FROM OLD.last_reviewed_at THEN
    INSERT INTO public.review_log (
      user_id, deck, card_id, item_id, direction, rating,
      stability_before, stability_after, difficulty_before, difficulty_after,
      elapsed_days, scheduled_days, repetitions_after, reviewed_at, repetitions_before
    ) VALUES (
      NEW.user_id, 'saved_word', NEW.id, NEW.id, 'recognition',
      CASE WHEN NEW.last_result_at IS NOT DISTINCT FROM NEW.last_reviewed_at
                AND NEW.last_result IN ('again', 'hard', 'good', 'easy')
           THEN NEW.last_result END,
      CASE WHEN OLD.last_reviewed_at IS NULL AND OLD.repetitions = 0 THEN NULL ELSE OLD.ease_factor END,
      NEW.ease_factor,
      CASE WHEN OLD.last_reviewed_at IS NULL AND OLD.repetitions = 0 THEN NULL ELSE OLD.difficulty END,
      NEW.difficulty,
      CASE WHEN OLD.last_reviewed_at IS NOT NULL
           THEN EXTRACT(EPOCH FROM (NEW.last_reviewed_at - OLD.last_reviewed_at)) / 86400.0 END,
      CASE WHEN OLD.last_reviewed_at IS NOT NULL THEN OLD.interval_days END,
      NEW.repetitions,
      NEW.last_reviewed_at,
      OLD.repetitions
    );
  END IF;

  IF OLD.production_last_reviewed_at IS NOT NULL
     AND (NEW.production_last_reviewed_at IS NULL
          OR NEW.production_last_reviewed_at < OLD.production_last_reviewed_at)
     AND NEW.last_result_at IS NULL THEN
    DELETE FROM public.review_log
    WHERE deck = 'saved_word' AND user_id = OLD.user_id AND card_id = OLD.id
      AND direction = 'production' AND reviewed_at = OLD.production_last_reviewed_at;
  ELSIF NEW.production_last_reviewed_at IS NOT NULL
        AND NEW.production_last_reviewed_at IS DISTINCT FROM OLD.production_last_reviewed_at THEN
    INSERT INTO public.review_log (
      user_id, deck, card_id, item_id, direction, rating,
      stability_before, stability_after, difficulty_before, difficulty_after,
      elapsed_days, scheduled_days, repetitions_after, reviewed_at, repetitions_before
    ) VALUES (
      NEW.user_id, 'saved_word', NEW.id, NEW.id, 'production',
      CASE WHEN NEW.last_result_at IS NOT DISTINCT FROM NEW.production_last_reviewed_at
                AND NEW.last_result IN ('again', 'hard', 'good', 'easy')
           THEN NEW.last_result END,
      CASE WHEN OLD.production_last_reviewed_at IS NULL AND OLD.production_repetitions = 0
           THEN NULL ELSE OLD.production_ease_factor END,
      NEW.production_ease_factor,
      CASE WHEN OLD.production_last_reviewed_at IS NULL AND OLD.production_repetitions = 0
           THEN NULL ELSE OLD.production_difficulty END,
      NEW.production_difficulty,
      CASE WHEN OLD.production_last_reviewed_at IS NOT NULL
           THEN EXTRACT(EPOCH FROM (NEW.production_last_reviewed_at - OLD.production_last_reviewed_at)) / 86400.0 END,
      CASE WHEN OLD.production_last_reviewed_at IS NOT NULL THEN OLD.production_interval_days END,
      NEW.production_repetitions,
      NEW.production_last_reviewed_at,
      OLD.production_repetitions
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_saved_word_review() FROM public;

CREATE OR REPLACE FUNCTION public.log_saved_phrase_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.last_reviewed_at IS NOT NULL
     AND (NEW.last_reviewed_at IS NULL OR NEW.last_reviewed_at < OLD.last_reviewed_at)
     AND NEW.last_result_at IS NULL THEN
    DELETE FROM public.review_log
    WHERE deck = 'saved_phrase' AND user_id = OLD.user_id AND card_id = OLD.id
      AND direction = 'recognition' AND reviewed_at = OLD.last_reviewed_at;
  ELSIF NEW.last_reviewed_at IS NOT NULL
        AND NEW.last_reviewed_at IS DISTINCT FROM OLD.last_reviewed_at THEN
    INSERT INTO public.review_log (
      user_id, deck, card_id, item_id, direction, rating,
      stability_before, stability_after, difficulty_before, difficulty_after,
      elapsed_days, scheduled_days, repetitions_after, reviewed_at, repetitions_before
    ) VALUES (
      NEW.user_id, 'saved_phrase', NEW.id, NEW.id, 'recognition',
      CASE WHEN NEW.last_result_at IS NOT DISTINCT FROM NEW.last_reviewed_at
                AND NEW.last_result IN ('again', 'hard', 'good', 'easy')
           THEN NEW.last_result END,
      CASE WHEN OLD.last_reviewed_at IS NULL AND OLD.repetitions = 0 THEN NULL ELSE OLD.ease_factor END,
      NEW.ease_factor,
      CASE WHEN OLD.last_reviewed_at IS NULL AND OLD.repetitions = 0 THEN NULL ELSE OLD.difficulty END,
      NEW.difficulty,
      CASE WHEN OLD.last_reviewed_at IS NOT NULL
           THEN EXTRACT(EPOCH FROM (NEW.last_reviewed_at - OLD.last_reviewed_at)) / 86400.0 END,
      CASE WHEN OLD.last_reviewed_at IS NOT NULL THEN OLD.interval_days END,
      NEW.repetitions,
      NEW.last_reviewed_at,
      OLD.repetitions
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_saved_phrase_review() FROM public;

DROP TRIGGER IF EXISTS trg_log_saved_word_review ON public.user_vocabulary;
CREATE TRIGGER trg_log_saved_word_review
  AFTER UPDATE ON public.user_vocabulary
  FOR EACH ROW EXECUTE FUNCTION public.log_saved_word_review();

DROP TRIGGER IF EXISTS trg_log_saved_phrase_review ON public.user_phrases;
CREATE TRIGGER trg_log_saved_phrase_review
  AFTER UPDATE ON public.user_phrases
  FOR EACH ROW EXECUTE FUNCTION public.log_saved_phrase_review();
