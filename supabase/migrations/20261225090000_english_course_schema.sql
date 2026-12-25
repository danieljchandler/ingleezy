-- The English course: one set of lessons for all three dialects.
--
-- The six stages seeded in February are Hikaya's Arabic course ("Read Arabic
-- script, produce Gulf sounds"). An empty one is removed. One that somebody has
-- put lessons in is kept, moved out of the way of the new stage numbers, because
-- deleting a stage deletes its lessons and every learner's progress in them.

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS source_key text,
  ADD COLUMN IF NOT EXISTS content jsonb,
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'unreviewed';

COMMENT ON COLUMN public.lessons.source_key IS 'Permanent key of a lesson authored in curriculum/english. Null for lessons made in the admin.';
COMMENT ON COLUMN public.lessons.content IS 'Dialogue, grammar, sound and speaking parts. Shape: src/lib/lessonContent.ts.';
COMMENT ON COLUMN public.lessons.review_status IS 'Whether a person has read the lesson''s Arabic and English: unreviewed or reviewed.';

ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS lessons_review_status_check;
ALTER TABLE public.lessons ADD CONSTRAINT lessons_review_status_check CHECK (review_status IN ('unreviewed', 'reviewed'));
CREATE UNIQUE INDEX IF NOT EXISTS lessons_source_key_key ON public.lessons (source_key);

-- `word_arabic` stays the meaning anyone can read; `glosses` holds what a
-- dialect says instead, keyed Gulf / Egyptian / Yemeni, only where it differs.
ALTER TABLE public.vocabulary_words
  ADD COLUMN IF NOT EXISTS glosses jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS example_english text,
  ADD COLUMN IF NOT EXISTS example_arabic text;

DELETE FROM public.curriculum_stages s
WHERE s.stage_number BETWEEN 1 AND 6
  AND NOT EXISTS (SELECT 1 FROM public.lessons l WHERE l.stage_id = s.id);

UPDATE public.curriculum_stages
SET stage_number = stage_number + 100, display_order = display_order + 100
WHERE stage_number BETWEEN 1 AND 6;
