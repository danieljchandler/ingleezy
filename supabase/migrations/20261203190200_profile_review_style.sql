-- Learner's preferred review style: 'flashcards' (flip and self-rate, default)
-- or 'quiz' (graded ladder questions).

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS review_style text
  CHECK (review_style IS NULL OR review_style IN ('flashcards', 'quiz'));
