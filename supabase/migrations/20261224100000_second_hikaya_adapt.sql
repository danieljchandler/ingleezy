-- Tables and columns behind the second round of Hikaya's features
-- (plans/2026-12-24-hikaya-second-adapt.md).

-- ── What Ask AI remembers about a learner ────────────────────────────────────
-- Written only by the assistant (service role). The learner may read it and
-- delete it, which is what Settings shows.
CREATE TABLE IF NOT EXISTS public.learner_ai_memory (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dialect text NOT NULL CHECK (dialect IN ('Gulf', 'Egyptian', 'Yemeni')),
  summary text NOT NULL DEFAULT '',
  open_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Turns folded into the summary, and turns seen in all: a rewrite is due once
  -- the second runs far enough past the first.
  turns_seen integer NOT NULL DEFAULT 0,
  turns_total integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dialect)
);
ALTER TABLE public.learner_ai_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Learners read their own AI memory"
  ON public.learner_ai_memory FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Learners delete their own AI memory"
  ON public.learner_ai_memory FOR DELETE TO authenticated USING (auth.uid() = user_id);
GRANT SELECT, DELETE ON public.learner_ai_memory TO authenticated;
GRANT ALL ON public.learner_ai_memory TO service_role;

-- ── Monologue: talk for a stretch, watch fluency move ────────────────────────
CREATE TABLE IF NOT EXISTS public.monologue_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dialect text NOT NULL DEFAULT 'Gulf',
  prompt_text text,
  duration_ms integer NOT NULL,
  transcript text NOT NULL DEFAULT '',
  word_count integer NOT NULL DEFAULT 0,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  asr_provider text NOT NULL DEFAULT 'deepgram',
  timings_available boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_monologue_attempts_user_recent
  ON public.monologue_attempts (user_id, created_at DESC);
ALTER TABLE public.monologue_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view their own monologue attempts"
  ON public.monologue_attempts FOR SELECT TO authenticated USING (auth.uid() = user_id);
GRANT SELECT ON public.monologue_attempts TO authenticated;
GRANT ALL ON public.monologue_attempts TO service_role;

-- ── Sound pairs: hear the difference between ship and sheep ──────────────────
-- The contrasts are English ones, the same for every learner, so unlike
-- Hikaya's table this one has no dialect.
CREATE TABLE IF NOT EXISTS public.user_perception_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contrast_id text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  correct integer NOT NULL DEFAULT 0,
  seconds integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  resurfaced_at timestamptz,
  resurface_attempts integer NOT NULL DEFAULT 0,
  resurface_correct integer NOT NULL DEFAULT 0,
  last_practiced_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, contrast_id)
);
ALTER TABLE public.user_perception_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own perception progress" ON public.user_perception_progress
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own perception progress" ON public.user_perception_progress
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own perception progress" ON public.user_perception_progress
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own perception progress" ON public.user_perception_progress
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_perception_progress TO authenticated;
GRANT ALL ON public.user_perception_progress TO service_role;
CREATE TRIGGER update_user_perception_progress_updated_at
  BEFORE UPDATE ON public.user_perception_progress
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── C-test: a second, quicker read on level ──────────────────────────────────
-- placement_history keeps the placement quiz's levels. A C-test gives a score
-- rather than a level, so it has a table of its own.
CREATE TABLE IF NOT EXISTS public.c_test_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  score numeric NOT NULL CHECK (score >= 0 AND score <= 100),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  taken_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_c_test_results_user
  ON public.c_test_results (user_id, taken_at DESC);
ALTER TABLE public.c_test_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own c-test results" ON public.c_test_results
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own c-test results" ON public.c_test_results
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
GRANT SELECT, INSERT ON public.c_test_results TO authenticated;
GRANT ALL ON public.c_test_results TO service_role;

-- ── Mistakes now also come from monologues, drills, chunk coaching and calls ─
ALTER TABLE public.learner_errors DROP CONSTRAINT IF EXISTS learner_errors_source_check;
ALTER TABLE public.learner_errors ADD CONSTRAINT learner_errors_source_check
  CHECK (source IN (
    'pronunciation', 'shadow', 'sentence_coach', 'set_phrase_voice', 'quiz', 'writing',
    'monologue', 'mistake_drill', 'chunk_coach', 'conversation', 'voice'
  ));

-- ── Saved words keep their moment, and may carry a mnemonic picture ──────────
-- moment_video_id has no foreign key on purpose: the moment's title and link
-- must survive the clip being deleted.
ALTER TABLE public.user_vocabulary
  ADD COLUMN IF NOT EXISTS moment_video_id uuid,
  ADD COLUMN IF NOT EXISTS moment_start_ms integer,
  ADD COLUMN IF NOT EXISTS moment_end_ms integer,
  ADD COLUMN IF NOT EXISTS moment_title text,
  ADD COLUMN IF NOT EXISTS mnemonic_image_url text;
ALTER TABLE public.user_phrases
  ADD COLUMN IF NOT EXISTS moment_video_id uuid,
  ADD COLUMN IF NOT EXISTS moment_start_ms integer,
  ADD COLUMN IF NOT EXISTS moment_end_ms integer,
  ADD COLUMN IF NOT EXISTS moment_title text,
  ADD COLUMN IF NOT EXISTS mnemonic_image_url text;
ALTER TABLE public.word_reviews
  ADD COLUMN IF NOT EXISTS mnemonic_image_url text;
ALTER TABLE public.user_vocabulary ADD CONSTRAINT user_vocabulary_moment_span_check CHECK (
  moment_start_ms IS NULL OR moment_end_ms IS NULL
  OR (moment_start_ms >= 0 AND moment_end_ms > moment_start_ms));
ALTER TABLE public.user_phrases ADD CONSTRAINT user_phrases_moment_span_check CHECK (
  moment_start_ms IS NULL OR moment_end_ms IS NULL
  OR (moment_start_ms >= 0 AND moment_end_ms > moment_start_ms));
