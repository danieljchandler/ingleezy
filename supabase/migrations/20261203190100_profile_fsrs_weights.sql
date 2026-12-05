-- Per-learner FSRS-6 weights fitted from review_log (src/lib/fsrsFit.ts).

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS fsrs_weights jsonb,
  ADD COLUMN IF NOT EXISTS fsrs_weights_fitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS fsrs_weights_reviews integer;
